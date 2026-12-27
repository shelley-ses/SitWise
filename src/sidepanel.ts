// Side panel UI. Tracking runs in the offscreen engine (offscreen.ts), so it keeps going when this panel closes.

import type { DriftReading, Status } from "./core/drift.ts";
import { LIVE_PORT, type BgMessage, type Broadcast, type DemoPoseMessage, type FrameMessage, type StartResult } from "./core/messages.ts";
import { FEATURES, features, train } from "./core/learn.ts";
import { averagePose, LM, measureHeadOnly, relative, relativeHeadOnly, type Baseline, type Landmark, type RawPose } from "./core/metrics.ts";
import { openCamera } from "./core/camera.ts";
import { applyPatch, defaultState, PLANT_IDS, type AppState, type StatePatch } from "./core/state.ts";
import { DEMO_ASPECT, type DemoPose } from "./core/demo.ts";
import { PLANTS, type GameAction, type GameEvent } from "./core/economy.ts";
import { chime } from "./ui/chime.ts";
import { drawDemoFigure } from "./ui/demo-figure.ts";
import { mountDeskReset } from "./ui/desk-reset.ts";
import { mountGardenTab } from "./ui/garden-tab.ts";
import { mountGuide } from "./ui/guide.ts";
import { faceHtml, gameLine, Hugo, LINES, replay } from "./ui/hugo.ts";
import { hydrateIcons, icon } from "./ui/icons.ts";
import { mountPlantCard } from "./ui/plant-card.ts";
import { mountQuestsCard } from "./ui/quests-card.ts";
import { mountSprintCard } from "./ui/sprint-card.ts";
import { mountStreakCard } from "./ui/streak-card.ts";
import { mountYouTab } from "./ui/you-tab.ts";

hydrateIcons();

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const els = {
  drops: $("#drops"),
  acorns: $("#acorns"),
  gardenDot: $("#garden-dot"),
  camCard: $("#cam-card"),
  camMore: $<HTMLButtonElement>("#cam-more"),
  camStop: $<HTMLButtonElement>("#cam-stop"),
  camDetails: $("#cam-details"),
  stripTitle: $("#strip-title"),
  stripSub: $("#strip-sub"),
  stage: $("#stage"),
  video: $<HTMLVideoElement>("#video"),
  canvas: $<HTMLCanvasElement>("#overlay"),
  phTitle: $("#ph-title"),
  phSub: $("#ph-sub"),
  ovPermission: $("#ov-permission"),
  ovUpright: $("#ov-upright"),
  ovScan: $("#ov-scan"),
  ovTeach: $("#ov-teach"),
  scanTitle: $("#scan-title"),
  scanCount: $("#scan-count"),
  camToggle: $<HTMLButtonElement>("#cam-toggle"),
  calibrate: $<HTMLButtonElement>("#calibrate"),
  stDetail: $("#st-detail"),
  notice: $("#cam-notice"),
  graceBar: $("#grace-bar"),
  graceFill: $("#grace-fill"),
  graceLabel: $("#grace-label"),
  tabs: $("#tabs"),
  toggleText: $("#cam-toggle-text"),
  demoBar: $("#demo-bar"),
  demoTry: $<HTMLButtonElement>("#demo-try"),
  demoPoses: $("#demo-poses"),
  demoMode: $<HTMLInputElement>("#demo-mode"),
  chimes: $<HTMLInputElement>("#chimes"),
  toast: $("#toast"),
  toastText: $("#toast-text"),
  grace: $<HTMLInputElement>("#grace"),
  graceVal: $("#grace-val"),
  mirror: $<HTMLInputElement>("#mirror"),
  landmarks: $<HTMLInputElement>("#landmarks"),
  pageNudges: $<HTMLInputElement>("#page-nudges"),
  osNudges: $<HTMLInputElement>("#os-nudges"),
  nudgeSum: $("#nudge-sum"),
  camSum: $("#cam-sum"),
};

let state: AppState = defaultState();
const hugo = new Hugo($("#hugo-face"), $("#hugo-msg"));

/** True while the engine is tracking (whether or not this panel was open when it started). */
let live = false;
let starting = false;
let port: chrome.runtime.Port | null = null;
let preview: MediaStream | null = null;

// Calibration: a 2 s upright scan, then (optionally) a 3 s "teach me your slouch" recording.
let scan:
  | { kind: "upright"; until: number; samples: RawPose[] }
  | { kind: "slouch"; until: number; base: Baseline; feats: number[][] }
  | null = null;
/** The upright frames from the last scan, kept in memory for training against the slouch recording. */
let uprightFrames: RawPose[] = [];
let lastStatus: Status = "no-pose";

function send<T = unknown>(msg: BgMessage): Promise<T> {
  return chrome.runtime.sendMessage(msg);
}

/** Apply a change locally right away (so the UI feels instant), and send it to the single writer. */
function patchState(patch: StatePatch) {
  state = applyPatch(state, patch);
  void send({ to: "bg", type: "state:patch", patch });
}

/** Player actions go to the service worker, which applies the rules and broadcasts the result. */
const act = (action: GameAction) => void send({ to: "bg", type: "game", action });
const plantCard = mountPlantCard(act, () => selectTab("garden"));
const sprintCard = mountSprintCard(act, () => void send({ to: "bg", type: "state:get" })); // any message settles a due sprint
const streakCard = mountStreakCard(act);
const questsCard = mountQuestsCard();
const gardenTab = mountGardenTab(act);
const youTab = mountYouTab(act);
const deskReset = mountDeskReset(act);
let tab = "home";

/** First run: Hugo needs a baseline before anything else, so the garden stays closed until there is one.
 *  Demo Mode comes with its own baseline. */
const needsCalibration = () => !state.baseline && !state.settings.demoMode;

const guide = mountGuide({
  finalLabel: () => (live || !needsCalibration() ? "Got it" : "Start and calibrate"),
  onClose(finished) {
    if (!state.guideSeen) patchState({ guideSeen: true });
    if (finished && !live && needsCalibration()) {
      selectTab("home");
      void startCamera();
    }
  },
});

/** Hugo's bubble lives on Today. On the other tabs, his reactions to what you just did pop up at the bottom. */
let toastTimer: ReturnType<typeof setTimeout> | undefined;
function showToast(text: string) {
  els.toastText.textContent = text;
  els.toast.hidden = false;
  replay(els.toast, "pop");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (els.toast.hidden = true), 5000);
}

function floatOn(counter: HTMLElement, text: string) {
  const f = document.createElement("span");
  f.className = "float";
  f.textContent = text;
  counter.parentElement!.append(f);
  setTimeout(() => f.remove(), 1200);
}

const CHIME_ON = new Set<GameEvent["type"]>(["sprint-done", "plant-grown", "level-up", "badge", "desk-reset", "checked-in", "flow-bonus", "quest-done", "decor-bought", "sky-bought"]);

function onGameEvents(events: GameEvent[]) {
  let acornGain = 0;
  let dropGain = 0;
  for (const e of events) {
    if (e.type === "drops-earned") dropGain += e.n;
    else if (e.type === "watered") plantCard.watered();
    else if (e.type === "misted") {
      acornGain += e.acorns;
      gardenTab.mist();
    } else if (e.type === "plant-grown") {
      acornGain += e.acorns;
      plantCard.celebrate("bloom");
    } else if (e.type === "level-up") {
      acornGain += e.acorns;
      plantCard.celebrate("bloom");
    } else if (e.type === "flow-bonus") {
      dropGain += e.drops;
      acornGain += e.acorns;
      plantCard.celebrate("flow");
    } else if (e.type === "quest-done") {
      dropGain += e.drops;
      acornGain += e.acorns;
      questsCard.celebrate();
    } else if (e.type === "sprint-done") {
      dropGain += e.result.drops;
      acornGain += e.result.acorns;
      sprintCard.done();
    } else if (e.type === "checked-in") {
      acornGain += e.acorns;
      streakCard.lit();
    } else if (e.type === "desk-reset") {
      dropGain += e.drops;
      acornGain += e.acorns;
    } else if (e.type === "badge") {
      acornGain += e.acorns;
    }
  }
  if (dropGain > 0) floatOn(els.drops, `+${dropGain}`);
  if (acornGain > 0) floatOn(els.acorns, `+${acornGain}`);
  if (state.settings.chimes && events.some((e) => CHIME_ON.has(e.type))) chime();
  const line = gameLine(events);
  if (!line) return;
  hugo.say(line.text, line.mood);
  if (tab !== "home") showToast(line.text);
  if (line.mood === "cheer") replay($("#hugo-face"), "wiggle");
}

chrome.runtime.onMessage.addListener((msg: Broadcast) => {
  if (msg?.to !== "all") return;
  if (msg.type === "state:changed") {
    state = msg.state;
    renderAll();
  } else if (msg.type === "game:events") {
    onGameEvents(msg.events);
  } else if (msg.type === "engine:stopped" && live) {
    goOffline();
    hugo.say("The camera stopped. Press Start camera when you're ready.", "sleepy");
  }
});

function selectTab(name: string) {
  tab = name;
  if (name === "home") els.toast.hidden = true;
  els.tabs.querySelectorAll<HTMLButtonElement>(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
  document.querySelectorAll<HTMLElement>("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== name));
}
els.tabs.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) =>
  tab.addEventListener("click", () => {
    if (tab.getAttribute("aria-selected") !== "true") selectTab(tab.dataset.tab!);
  }),
);
$("#settings-btn").addEventListener("click", () => {
  selectTab("you");
  $("#settings").scrollIntoView({ behavior: "smooth", block: "start" });
});

function setCounter(el: HTMLElement, n: number) {
  const next = String(n);
  if (el.textContent === next) return;
  el.textContent = next;
  replay(el.parentElement, "bump");
}

function renderHeader() {
  setCounter(els.drops, state.drops);
  setCounter(els.acorns, state.acorns);
  const canUnlock = PLANT_IDS.some((id) => !state.plants[id].unlocked && state.acorns >= PLANTS[id].cost);
  els.gardenDot.hidden = !canUnlock;
}

function renderSettings() {
  const s = state.settings;
  els.grace.value = String(s.graceSec);
  els.graceVal.textContent = String(s.graceSec);
  els.mirror.checked = s.mirror;
  els.landmarks.checked = s.showLandmarks;
  els.pageNudges.checked = s.pageNudges;
  els.osNudges.checked = s.osNudges;
  els.chimes.checked = s.chimes;
  els.demoMode.checked = s.demoMode;
  els.demoBar.hidden = !s.demoMode;
  els.demoTry.hidden = s.demoMode;
  els.demoPoses.hidden = !s.demoMode;
  els.toggleText.textContent = s.demoMode ? "Start demo" : needsCalibration() ? "Start and calibrate" : "Start camera";
  els.stage.classList.toggle("mirror", s.mirror);
  const where = [s.pageNudges && "Web pages", s.osNudges && "notifications"].filter(Boolean);
  const sum = where.join(", ");
  els.nudgeSum.textContent = sum ? sum[0].toUpperCase() + sum.slice(1) : "Side panel only";
  els.camSum.textContent = [s.mirror ? "Mirrored" : "Not mirrored", s.showLandmarks && "landmarks"].filter(Boolean).join(", ");
}

/** Until the first calibration, Today shows only the camera card and Hugo, and the Garden tab is closed. */
function renderFirstRun() {
  const first = needsCalibration();
  $(".app").classList.toggle("first-run", first);
  const garden = els.tabs.querySelector<HTMLButtonElement>('[data-tab="garden"]')!;
  garden.disabled = first;
  garden.title = first ? "Calibrate first to open your garden" : "";
  if (first && tab === "garden") selectTab("home");
  if (!live && !starting) renderOffText();
}

function renderOffText() {
  const first = needsCalibration();
  els.phTitle.textContent = first ? "First, let's calibrate" : "Hugo's napping";
  els.phSub.textContent = first
    ? "Hugo learns your own comfy pose, so your garden can open. It takes about 5 seconds. Video never leaves this computer."
    : "Start the camera and your plant grows while you sit comfy. Video never leaves this computer.";
}

function renderGrace(r: DriftReading) {
  const on = r.status === "drifting" && !overlayOn; // no countdown while calibrating
  els.graceBar.classList.toggle("show", on);
  const total = state.settings.graceSec * 1000;
  els.graceFill.style.transform = `scaleX(${on ? r.graceLeftMs / total : 1})`;
  els.graceLabel.textContent = on ? `Grace window: ${Math.ceil(r.graceLeftMs / 1000)}s before Hugo says anything` : "";
}

const STATUS_LABEL: Record<Status, string> = {
  "no-pose": "Can't see you yet",
  uncalibrated: "Ready to calibrate",
  aligned: "Sitting comfy",
  drifting: "Drifting",
  slouching: "Slouching a little",
};

function renderDetail(r: DriftReading) {
  const rel = r.rel;
  if (!rel || !state.baseline) {
    els.stDetail.textContent = "";
    return;
  }
  const part = (label: string, v: number | undefined, fmt: (x: number) => string, flagged: boolean) =>
    v === undefined ? "" : flagged ? `<b>${label} ${fmt(v)}</b>` : `${label} ${fmt(v)}`;
  const sign = (x: number, d = 2) => `${x > 0 ? "+" : ""}${x.toFixed(d)}`;
  const parts = [
    part("Slump", rel.slumpRatio, (x) => sign(x), r.reasons.includes("slump")),
    part("Ears", rel.hunchPct, (x) => `${sign(x, 0)}%`, r.reasons.includes("hunch")),
    part("Forward", rel.fwdDelta, (x) => sign(x), r.reasons.includes("forward")),
  ].filter(Boolean);
  if (r.slouchP !== undefined) {
    const pct = `${Math.round(r.slouchP * 100)}%`;
    parts.unshift(r.slouchP >= 0.5 ? `<b>Your slouch ${pct}</b>` : `Your slouch ${pct}`);
  }
  const lead = rel.headOnly ? "Shoulders out of view, watching your head · " : "";
  els.stDetail.innerHTML = parts.length
    ? lead + parts.join(" · ")
    : "Recalibrate once to turn on the slump and forward-head checks.";
}

/** The status line: one word for how you're sitting, and the two main numbers underneath. */
function renderReading(r: DriftReading) {
  renderDetail(r);
  const title = r.status === "drifting" ? `Drifting · ${Math.ceil(r.graceLeftMs / 1000)}s` : STATUS_LABEL[r.status];
  let sub: string;
  if (r.status === "uncalibrated") sub = "Open the camera and tap Calibrate";
  else if (r.status === "no-pose" || !r.rel) sub = "Both shoulders in view, please";
  else if (r.rel.headOnly) sub = "Shoulders out of view · watching your head";
  else {
    const head = state.baseline ? ` · Head ${r.rel.headPct > 0 ? "+" : ""}${r.rel.headPct.toFixed(0)}%` : "";
    sub = `Tilt ${r.rel.tiltDeg.toFixed(1)}°${head}`;
  }
  if (els.stripTitle.textContent !== title) els.stripTitle.textContent = title;
  if (els.stripSub.textContent !== sub) els.stripSub.textContent = sub;
  if (els.camCard.dataset.status !== r.status) {
    const was = els.camCard.dataset.status;
    els.camCard.dataset.status = r.status;
    if (was) replay(els.stripTitle, "flip");
  }
  els.stage.dataset.status = r.status;
  renderGrace(r);
}

function drawLandmarks(lms: Landmark[] | undefined) {
  const c = els.canvas;
  const ctx = c.getContext("2d")!;
  const demo = state.settings.demoMode;
  const [w, h] = demo ? [640, 640 / DEMO_ASPECT] : [els.video.videoWidth, els.video.videoHeight];
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  ctx.clearRect(0, 0, c.width, c.height);
  if (demo && lms) drawDemoFigure(ctx, lms, w, h);
  if (!lms || !state.settings.showLandmarks) return;
  const p = (i: number) => ({ x: lms[i].x * c.width, y: lms[i].y * c.height });
  const ls = p(LM.leftShoulder), rs = p(LM.rightShoulder);
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#7ec48c";
  ctx.beginPath();
  ctx.moveTo(ls.x, ls.y);
  ctx.lineTo(rs.x, rs.y);
  ctx.stroke();
  for (const i of [LM.nose, LM.leftEar, LM.rightEar, LM.leftShoulder, LM.rightShoulder]) {
    if ((lms[i].visibility ?? 1) < 0.5) continue;
    const { x, y } = p(i);
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = i === LM.nose ? "#f5c242" : "#fffaf2";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#3b2f28";
    ctx.stroke();
  }
}

/** While the camera is on you see yourself (video, readout, Calibrate). Tapping the status line folds it away;
 *  a calibration or permission prompt always shows it, since it needs the video. */
let detailsOpen = true;
let overlayOn = false;
function syncDetails() {
  const show = overlayOn || (live && detailsOpen);
  els.camDetails.hidden = !show;
  els.camMore.setAttribute("aria-expanded", String(show));
  els.camMore.title = show ? "Hide camera" : "Show camera";
}

function poseDemo(pose: DemoPose) {
  port?.postMessage({ type: "demo:pose", pose } satisfies DemoPoseMessage);
}

function showOverlay(which: "permission" | "upright" | "teach" | "scan" | null) {
  els.ovPermission.hidden = which !== "permission";
  els.ovUpright.hidden = which !== "upright";
  els.ovTeach.hidden = which !== "teach";
  els.ovScan.hidden = which !== "scan";
  if (live && state.settings.demoMode && (which !== null || overlayOn)) {
    // The simulated person plays along with calibration, then goes back to its routine.
    if (which === "upright") poseDemo("upright");
    else if (which === "teach") poseDemo("slouch");
    else if (which === null) poseDemo("auto");
  }
  overlayOn = which !== null;
  syncDetails();
}

function showNotice(text: string | null, withIcon?: Parameters<typeof icon>[0]) {
  els.notice.hidden = !text;
  els.notice.textContent = text ?? "";
  if (text && withIcon) els.notice.insertAdjacentHTML("afterbegin", `<span class="i sm">${icon(withIcon)}</span> `);
}

function onFrame(f: FrameMessage) {
  drawLandmarks(f.lms ?? undefined);
  if (f.demo) els.demoPoses.querySelectorAll<HTMLElement>(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.pose === f.demo)));

  if (scan) {
    if (scan.kind === "upright") {
      if (f.raw) scan.samples.push(f.raw);
    } else {
      // Slouch frames, relative to the new baseline. A slump can push the shoulders out of view, so the head counts too.
      const headY = f.raw ? null : measureHeadOnly(f.lms ?? undefined);
      const rel = f.raw ? relative(f.raw, scan.base) : headY !== null ? relativeHeadOnly(headY, scan.base) : null;
      if (rel) scan.feats.push(features(rel));
    }
    const left = Math.max(0, scan.until - performance.now());
    els.scanCount.textContent = String(Math.ceil(left / 1000));
    if (left === 0) (scan.kind === "upright" ? finishScan : finishTeach)();
    return;
  }

  renderReading(f.reading);
  if (deskReset.running) return; // stretching isn't slouching
  const st = f.reading.status;
  const posture = st === "aligned" || st === "drifting" || st === "slouching" ? st : "idle";
  plantCard.setPosture(posture);
  gardenTab.setPosture(posture);
  reactToStatus(f.reading);
}

function reactToStatus(r: DriftReading) {
  const prev = lastStatus;
  lastStatus = r.status;
  if (r.status === prev && r.status !== "slouching") return;

  switch (r.status) {
    case "no-pose":
      hugo.maybeSay(LINES.noPose, "sleepy");
      break;
    case "uncalibrated":
      hugo.maybeSay(LINES.needBaseline, "calm", 0);
      break;
    case "drifting":
      hugo.mood("calm"); // stay quiet during the grace window
      break;
    case "slouching":
      if (prev !== "slouching") hugo.say(LINES.reasons[r.reasons[0] ?? "drop"], "concerned");
      else if (r.reasons[0]) hugo.maybeSay(LINES.reasons[r.reasons[0]], "concerned", 20000);
      break;
    case "aligned":
      if (prev === "slouching") hugo.say(LINES.recovered, "cheer");
      else hugo.maybeSay(LINES.aligned, "happy", 30000);
      break;
  }
}

function connectLive() {
  port?.disconnect();
  port = chrome.runtime.connect({ name: LIVE_PORT });
  port.onMessage.addListener((m: FrameMessage) => {
    if (m?.type === "frame") onFrame(m);
  });
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError; // the engine closed; the engine:stopped broadcast updates the UI
    port = null;
  });
}

async function cameraPermission(): Promise<PermissionState | "unknown"> {
  try {
    return (await navigator.permissions.query({ name: "camera" as PermissionName })).state;
  } catch {
    return "unknown";
  }
}

/** The panel's own view of the camera. Tracking doesn't depend on it, so a failure here only hides the video. */
async function startPreview() {
  if (state.settings.demoMode) return; // the simulated person is drawn on the canvas
  try {
    preview = await openCamera();
    els.video.srcObject = preview;
    await els.video.play();
  } catch (err) {
    console.warn("SitWise: preview unavailable", err);
  }
}

function stopPreview() {
  preview?.getTracks().forEach((t) => t.stop());
  preview = null;
  els.video.srcObject = null;
}

/** Chrome can't show its camera prompt in a side panel, so the setup tab asks. Tracking starts once it's allowed. */
function askForCamera(blocked: boolean) {
  showNotice(null);
  showOverlay("permission");
  openSetup();
  hugo.say(
    blocked ? "Chrome is blocking the camera for SitWise. The tab I opened shows how to allow it." : "Chrome needs your OK first. Choose Allow in the tab I just opened.",
    blocked ? "concerned" : "calm",
  );
}

async function startCamera() {
  if (starting) return;
  const demo = state.settings.demoMode;
  if (!demo) {
    const allowed = await cameraPermission();
    if (allowed === "prompt" || allowed === "denied") return askForCamera(allowed === "denied");
  }
  starting = true;
  els.camToggle.disabled = true;
  els.phTitle.textContent = "Waking Hugo up…";
  els.camCard.classList.add("loading");
  els.phSub.textContent = demo ? "Setting up a pretend desk." : "Loading posture detection. The first load takes a few seconds.";
  if (!demo) hugo.say(LINES.loading, "calm");
  // No answer at all means the service worker is an older build (the extension wasn't reloaded after an update).
  const res = await send<StartResult | undefined>({ to: "bg", type: "engine:start" }).catch(() => undefined);
  starting = false;
  if (!res?.ok) {
    console.error("SitWise: camera start failed", res ?? "no answer from the service worker");
    els.camToggle.disabled = false;
    els.camCard.classList.remove("loading");
    renderOffText();
    const kind = res && !res.ok ? res.kind : "other";
    if (!res) {
      showNotice("SitWise was updated. Open chrome://extensions, click reload on SitWise, then reopen this panel.");
      hugo.say("I need a quick restart after an update. Reload me in chrome://extensions?", "concerned");
    } else if (kind === "permission") {
      return askForCamera(false);
    } else if (kind === "no-camera") {
      hugo.say("I couldn't find a camera. You can still try everything in Demo Mode.", "concerned");
    } else if (kind === "in-use") {
      hugo.say("Another app seems to be using the camera. Close it and try again?", "concerned");
    } else {
      hugo.say("Hmm, the camera didn't start. Try again?", "concerned");
    }
    if (res && !res.ok && res.detail) showNotice(`Details: ${res.detail}`);
    return;
  }
  await goLive(false);
}

/** Show the live camera UI. `rejoin` = the engine was already running when this panel opened. */
async function goLive(rejoin: boolean) {
  live = true;
  connectLive();
  await startPreview();
  els.camToggle.disabled = false;
  els.camCard.classList.remove("loading");
  els.camCard.classList.add("live");
  els.stage.classList.add("live");
  els.calibrate.disabled = false;
  showOverlay(null);

  if (state.settings.demoMode) {
    showNotice("This person is simulated. Pose them with the buttons, or tap Calibrate to see how Hugo learns a slouch.");
    hugo.say("Welcome to the demo! Watch the plant: it copies how our pretend person sits.", "happy");
  } else if (!state.baseline) {
    showNotice(null);
    showOverlay("upright"); // calibration comes first, also when the panel was closed before finishing it
    hugo.say("First, let's find your comfy upright. Natural, not stiff!", "happy");
  } else if (rejoin) {
    showNotice("Still keeping you company. Tracking carries on when this panel is closed. The stop button turns it off.");
    hugo.say("Welcome back! I kept an eye on things while you were away.", "happy");
  } else {
    // Baselines saved before the slump/hunch/forward checks existed lack their fields; those checks stay off until recalibrating.
    const oldBaseline = state.baseline.shoulderY === undefined || state.baseline.headY === undefined;
    showNotice(
      oldBaseline || !state.baseline.model
        ? "Using your saved baseline. Open the camera and tap Calibrate to teach me your slouch, so I can spot it reliably."
        : "Using your saved baseline and your taught slouch." +
          ("web" in document.documentElement.dataset ? "" : " You can close this panel and I'll keep watching."),
    );
    hugo.say("Welcome back! I remember your comfy pose.", "happy");
  }
}

function goOffline() {
  live = false;
  port?.disconnect();
  port = null;
  stopPreview();
  scan = null;
  showOverlay(null);
  showNotice(null);
  els.canvas.getContext("2d")!.clearRect(0, 0, els.canvas.width, els.canvas.height);
  renderOffText();
  els.camToggle.disabled = false;
  els.camCard.classList.remove("live", "loading");
  els.stage.classList.remove("live");
  els.calibrate.disabled = true;
  renderReading({ status: "no-pose", rel: null, reasons: [], graceLeftMs: 0, filteredLean: false });
  delete els.stage.dataset.status;
  delete els.camCard.dataset.status;
  syncDetails();
  lastStatus = "no-pose";
  plantCard.setPosture("idle");
  gardenTab.setPosture("idle");
}

async function stopCamera() {
  goOffline();
  hugo.say(state.settings.demoMode ? "Demo paused. I'll be right here." : "Camera off. I'll be right here.", "sleepy");
  await send({ to: "bg", type: "engine:stop" });
}

let switching = false;
async function setDemo(on: boolean) {
  if (switching) return;
  switching = true;
  if (live) goOffline();
  const next = await send<AppState | undefined>({ to: "bg", type: "demo:set", on }).catch(() => undefined);
  switching = false;
  if (next) state = next;
  renderAll();
  if (state.settings.demoMode !== on) return showNotice("Demo Mode didn't switch. Try reloading SitWise in chrome://extensions.");
  selectTab("home");
  showOverlay(null);
  showNotice(null);
  window.scrollTo(0, 0);
  if (on) await startCamera();
  else hugo.say("Demo over. Your own garden is just as you left it.", "happy");
}

function showScan(title: string, ms: number) {
  els.scanTitle.textContent = title;
  els.ovScan.style.setProperty("--scan-ms", `${ms}ms`);
  els.scanCount.textContent = String(Math.round(ms / 1000));
  showOverlay("scan");
}

function beginScan() {
  showScan("Hold still and breathe normally…", 2000);
  scan = { kind: "upright", until: performance.now() + 2000, samples: [] };
}

function finishScan() {
  const samples = scan?.kind === "upright" ? scan.samples : [];
  scan = null;
  showOverlay(null);
  const avg = samples.length >= 8 ? averagePose(samples) : null;
  if (!avg) {
    showOverlay("upright");
    hugo.say("I couldn't see your shoulders clearly. Check that both are in frame, then try again.", "concerned");
    return;
  }
  patchState({ baseline: { ...avg, takenAt: Date.now() } }); // a new baseline starts without a model
  uprightFrames = samples;
  lastStatus = "aligned";
  showOverlay("teach");
  hugo.say("Got your comfy upright! Now show me your usual slouch, so I can spot it even when it's subtle.", "cheer");
}

function beginTeach() {
  if (!state.baseline || uprightFrames.length === 0) {
    showOverlay("upright"); // the upright frames are gone (panel was reopened): start over
    return;
  }
  showScan("Slouch your usual way and hold it…", 3000);
  scan = { kind: "slouch", until: performance.now() + 3000, base: state.baseline, feats: [] };
}

const FEATURE_WORDS: Record<(typeof FEATURES)[number], string> = {
  tilt: "one shoulder dipping",
  head: "your head dropping",
  close: "leaning toward the screen",
  slump: "sliding down in your seat",
  hunch: "shoulders creeping up to your ears",
  forward: "your head pushing forward",
};

function finishTeach() {
  if (scan?.kind !== "slouch") return;
  const { base, feats } = scan;
  scan = null;
  const upright = uprightFrames.map((p) => features(relative(p, base)));
  const res = train(upright, feats);
  if (!res.model) {
    showOverlay("teach");
    if (res.problem === "too-similar") {
      hugo.say("Hmm, that looked a lot like your comfy upright. Try a bigger, more honest slouch?", "concerned");
    } else {
      hugo.say("I lost sight of you for a moment. Keep your head in view and try again?", "concerned");
    }
    return;
  }
  patchState({ baseline: { ...base, model: res.model } });
  showOverlay(null);
  const what = res.strongest ? FEATURE_WORDS[res.strongest.feature] : "your slouch";
  showNotice(`Learned your slouch (mostly ${what}). Keep the camera fixed; if you move it, calibrate again.`, "pin");
  hugo.say("Got it! I know your slouch now, so I'll notice it even when it's subtle.", "cheer");
  lastStatus = "aligned";
}

function skipTeach() {
  showOverlay(null);
  showNotice("Baseline saved. Want sharper slouch spotting? Tap Calibrate anytime to teach me your slouch.", "pin");
  hugo.say(LINES.calibrated, "cheer");
}

const openSetup = () => void send({ to: "bg", type: "open-setup" });
els.camToggle.addEventListener("click", () => void startCamera());
els.camStop.addEventListener("click", () => void stopCamera());
els.camMore.addEventListener("click", () => {
  if (overlayOn) return; // a calibration or permission prompt is using the video
  detailsOpen = !detailsOpen;
  syncDetails();
});
els.calibrate.addEventListener("click", () => {
  if (!live) return;
  showNotice(null);
  showOverlay("upright");
  hugo.say("Settle into your comfy upright, then tap scan.", "happy");
});
$("#start-scan").addEventListener("click", beginScan);
$("#start-teach").addEventListener("click", beginTeach);
$("#skip-teach").addEventListener("click", skipTeach);
$("#open-setup").addEventListener("click", openSetup);
$("#hugo-face").addEventListener("click", () => hugo.tip());
$("#replay-guide").addEventListener("click", () => guide.open());

els.grace.addEventListener("input", () => {
  patchState({ settings: { graceSec: Number(els.grace.value) } });
  renderSettings();
});
els.mirror.addEventListener("change", () => {
  patchState({ settings: { mirror: els.mirror.checked } });
  renderSettings();
});
els.landmarks.addEventListener("change", () => {
  patchState({ settings: { showLandmarks: els.landmarks.checked } });
  renderSettings();
});
els.pageNudges.addEventListener("change", () => {
  patchState({ settings: { pageNudges: els.pageNudges.checked } });
  renderSettings();
});
els.osNudges.addEventListener("change", () => {
  patchState({ settings: { osNudges: els.osNudges.checked } });
  renderSettings();
});
$("#note-test").addEventListener("click", () => {
  void send({ to: "bg", type: "note:test" });
  $("#note-help").hidden = false;
});
els.chimes.addEventListener("change", () => {
  patchState({ settings: { chimes: els.chimes.checked } });
  if (els.chimes.checked) chime(); // a preview
});
els.demoMode.addEventListener("change", () => void setDemo(els.demoMode.checked));
els.demoTry.addEventListener("click", () => void setDemo(true));
$("#demo-exit").addEventListener("click", () => void setDemo(false));
els.demoPoses.addEventListener("click", (e) => {
  const pose = (e.target as HTMLElement).closest<HTMLElement>("[data-pose]")?.dataset.pose;
  if (pose) poseDemo(pose as DemoPose);
});
$("#desk-reset").addEventListener("click", () => deskReset.open());
$("#reset-data").addEventListener("click", async () => {
  if (state.settings.demoMode) {
    if (!confirm("Restart the demo garden? Your own garden isn't affected.")) return;
    state = (await send<AppState>({ to: "bg", type: "state:reset" })) ?? state;
    return renderAll();
  }
  if (!confirm("Reset all SitWise data? Your baseline, stats and garden will be cleared.")) return;
  state = (await send<AppState>({ to: "bg", type: "state:reset" })) ?? defaultState();
  renderAll();
  scan = null;
  showNotice(null);
  selectTab("home");
  window.scrollTo(0, 0);
  if (live) showOverlay("upright");
  hugo.say("Fresh start! Let's find your comfy upright again.", "happy");
  guide.open();
});

// When the user grants the camera in the setup tab, carry on automatically.
navigator.permissions
  ?.query({ name: "camera" as PermissionName })
  .then((p) => {
    p.onchange = () => {
      if (p.state === "granted" && !els.ovPermission.hidden) {
        showOverlay(null);
        void startCamera();
      }
    };
  })
  .catch(() => {});

function renderAll() {
  renderHeader();
  plantCard.render(state);
  sprintCard.render(state);
  streakCard.render(state);
  questsCard.render(state);
  gardenTab.render(state);
  youTab.render(state);
  renderSettings();
  renderFirstRun();
}

(async () => {
  $("#sleepy-face").innerHTML = faceHtml("sleepy");
  state = (await send<AppState>({ to: "bg", type: "state:get" }).catch(() => null)) ?? defaultState();
  renderAll();
  const status = await send<{ running: boolean }>({ to: "bg", type: "engine:status" }).catch(() => null);
  if (status?.running) await goLive(true);
  else if (needsCalibration()) hugo.say(LINES.firstRun, "happy");
  if (!state.guideSeen && !state.settings.demoMode) guide.open();
})();
