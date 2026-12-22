// Side panel: the SitWise app's face. Tracking itself runs in the offscreen engine (src/offscreen.ts), so it keeps
// going when this panel closes. The panel shows a camera preview, draws the engine's landmarks, runs calibration,
// and lets Hugo talk. State changes go to the service worker, which is the only writer.

import type { DriftReading, Status } from "./core/drift.ts";
import { LIVE_PORT, type BgMessage, type Broadcast, type FrameMessage, type StartResult } from "./core/messages.ts";
import { FEATURES, features, train } from "./core/learn.ts";
import { averagePose, LM, measureHeadOnly, relative, relativeHeadOnly, type Baseline, type Landmark, type RawPose } from "./core/metrics.ts";
import { openCamera } from "./core/camera.ts";
import { applyPatch, defaultState, type AppState, type StatePatch } from "./core/state.ts";
import type { GameAction, GameEvent } from "./core/economy.ts";
import { faceHtml, gameLine, Hugo, LINES, replay } from "./ui/hugo.ts";
import { hydrateIcons, icon } from "./ui/icons.ts";
import { mountPlantCard } from "./ui/plant-card.ts";
import { mountSprintCard } from "./ui/sprint-card.ts";
import { mountStreakCard } from "./ui/streak-card.ts";

hydrateIcons();

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const els = {
  drops: $("#drops"),
  acorns: $("#acorns"),
  stage: $("#stage"),
  video: $<HTMLVideoElement>("#video"),
  canvas: $<HTMLCanvasElement>("#overlay"),
  placeholder: $("#placeholder"),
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
  stTilt: $("#st-tilt"),
  stHead: $("#st-head"),
  stStatus: $("#st-status"),
  stDetail: $("#st-detail"),
  notice: $("#cam-notice"),
  graceBar: $("#grace-bar"),
  graceFill: $("#grace-fill"),
  graceLabel: $("#grace-label"),
  visionTag: $("#vision-tag"),
  tabs: $("#tabs"),
  inAligned: $("#in-aligned"),
  inFiltered: $("#in-filtered"),
  inFocus: $("#in-focus"),
  grace: $<HTMLInputElement>("#grace"),
  graceVal: $("#grace-val"),
  mirror: $<HTMLInputElement>("#mirror"),
  landmarks: $<HTMLInputElement>("#landmarks"),
  pageNudges: $<HTMLInputElement>("#page-nudges"),
  osNudges: $<HTMLInputElement>("#os-nudges"),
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

// ---------- Talking to the service worker ----------
function send<T = unknown>(msg: BgMessage): Promise<T> {
  return chrome.runtime.sendMessage(msg);
}

/** Apply a change locally right away (so the UI feels instant), and send it to the single writer. */
function patchState(patch: StatePatch) {
  state = applyPatch(state, patch);
  void send({ to: "bg", type: "state:patch", patch });
}

// ---------- Garden (Home cards) ----------
/** Player actions go to the service worker, which applies the rules and broadcasts the result. */
const act = (action: GameAction) => void send({ to: "bg", type: "game", action });
const plantCard = mountPlantCard(act);
const sprintCard = mountSprintCard(act, () => void send({ to: "bg", type: "state:get" })); // any message settles a due sprint
const streakCard = mountStreakCard(act);

/** A little "+1" that floats off a header counter. */
function floatOn(counter: HTMLElement, text: string) {
  const f = document.createElement("span");
  f.className = "float";
  f.textContent = text;
  counter.parentElement!.append(f);
  setTimeout(() => f.remove(), 1200);
}

function onGameEvents(events: GameEvent[]) {
  for (const e of events) {
    if (e.type === "drops-earned") floatOn(els.drops, `+${e.n}`);
    else if (e.type === "watered") plantCard.watered();
    else if (e.type === "sprint-done") sprintCard.done();
    else if (e.type === "checked-in") streakCard.lit();
  }
  const line = gameLine(events);
  if (!line) return;
  hugo.say(line.text, line.mood);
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
    hugo.say("The camera stopped. Press Start Camera when you're ready.", "sleepy");
  }
});

// ---------- Tabs ----------
document.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab, i) =>
  tab.addEventListener("click", () => {
    if (tab.getAttribute("aria-selected") === "true") return;
    els.tabs.style.setProperty("--i", String(i)); // slides the indicator
    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
    document.querySelectorAll<HTMLElement>("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== tab.dataset.tab));
    if (tab.dataset.tab === "insights") renderInsights();
  }),
);

// ---------- Rendering ----------
function setCounter(el: HTMLElement, n: number) {
  const next = String(n);
  if (el.textContent === next) return;
  el.textContent = next;
  replay(el.parentElement, "bump");
}

function renderHeader() {
  setCounter(els.drops, state.drops);
  setCounter(els.acorns, state.acorns);
}

function renderInsights() {
  const s = state.stats;
  els.inAligned.textContent = s.trackedMs > 0 ? `${Math.round((s.alignedMs / s.trackedMs) * 100)}%` : "–";
  els.inFiltered.textContent = String(s.filtered);
  els.inFocus.textContent = `${Math.round(s.focusMin)}m`;
}

function renderSettings() {
  const s = state.settings;
  els.grace.value = String(s.graceSec);
  els.graceVal.textContent = String(s.graceSec);
  els.mirror.checked = s.mirror;
  els.landmarks.checked = s.showLandmarks;
  els.pageNudges.checked = s.pageNudges;
  els.osNudges.checked = s.osNudges;
  els.stage.classList.toggle("mirror", s.mirror);
}

type Tone = "" | "good" | "warn" | "bad";

function setStat(el: HTMLElement, value: string, tone: Tone = "") {
  const target = el.querySelector(".t") ?? el.querySelector(".v")!;
  if (target.textContent !== value) target.textContent = value;
  if (el.dataset.tone !== tone) {
    const changed = el.dataset.tone !== undefined;
    el.dataset.tone = tone;
    el.className = `stat ${tone}`;
    if (changed && tone) replay(el, "flip");
  }
}

function renderGrace(r: DriftReading) {
  const on = r.status === "drifting";
  els.graceBar.classList.toggle("show", on);
  const total = state.settings.graceSec * 1000;
  els.graceFill.style.transform = `scaleX(${on ? r.graceLeftMs / total : 1})`;
  els.graceLabel.textContent = on ? `Grace window: ${Math.ceil(r.graceLeftMs / 1000)}s before Hugo says anything` : "";
}

const STATUS_LABEL: Record<Status, string> = {
  "no-pose": "No pose",
  uncalibrated: "Calibrate",
  aligned: "Aligned",
  drifting: "Drifting",
  slouching: "Slouching",
};

/** The newer measurements in one quiet line, so you can see what SitWise sees (and what to tune). */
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

function renderReading(r: DriftReading) {
  renderDetail(r);
  if (r.rel) {
    // Shoulder card: tilt and chair slide. Head card: everything about where the head sits.
    const tiltBad = r.reasons.some((x) => x === "tilt" || x === "slump");
    const headBad = r.reasons.some((x) => x === "drop" || x === "close" || x === "hunch" || x === "forward");
    const ho = r.rel.headOnly; // shoulders out of view: tilt and head height can't be measured
    setStat(els.stTilt, ho ? "–" : `${r.rel.tiltDeg.toFixed(1)}°`, tiltBad ? "warn" : "");
    setStat(els.stHead, state.baseline && !ho ? `${r.rel.headPct > 0 ? "+" : ""}${r.rel.headPct.toFixed(0)}%` : "–", headBad ? "warn" : "");
  } else {
    setStat(els.stTilt, "–");
    setStat(els.stHead, "–");
  }
  const tone = r.status === "aligned" ? "good" : r.status === "drifting" ? "warn" : r.status === "slouching" ? "bad" : "";
  const label = r.status === "drifting" ? `Drifting ${Math.ceil(r.graceLeftMs / 1000)}s` : STATUS_LABEL[r.status];
  setStat(els.stStatus, label, tone);
  els.stage.dataset.status = r.status;
  renderGrace(r);
}

function drawLandmarks(lms: Landmark[] | undefined) {
  const c = els.canvas;
  const ctx = c.getContext("2d")!;
  if (c.width !== els.video.videoWidth) {
    c.width = els.video.videoWidth;
    c.height = els.video.videoHeight;
  }
  ctx.clearRect(0, 0, c.width, c.height);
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

function showOverlay(which: "permission" | "upright" | "teach" | "scan" | null) {
  els.ovPermission.hidden = which !== "permission";
  els.ovUpright.hidden = which !== "upright";
  els.ovTeach.hidden = which !== "teach";
  els.ovScan.hidden = which !== "scan";
}

function showNotice(text: string | null, withIcon?: Parameters<typeof icon>[0]) {
  els.notice.hidden = !text;
  els.notice.textContent = text ?? "";
  if (text && withIcon) els.notice.insertAdjacentHTML("afterbegin", `<span class="i sm">${icon(withIcon)}</span> `);
}

// ---------- Per-frame (from the engine) ----------
function onFrame(f: FrameMessage) {
  drawLandmarks(f.lms ?? undefined);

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
  const st = f.reading.status;
  plantCard.setPosture(st === "aligned" || st === "drifting" || st === "slouching" ? st : "idle");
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

// ---------- Camera ----------
async function cameraPermission(): Promise<PermissionState | "unknown"> {
  try {
    return (await navigator.permissions.query({ name: "camera" as PermissionName })).state;
  } catch {
    return "unknown";
  }
}

/** The panel's own view of the camera. Tracking doesn't depend on it, so a failure here only hides the video. */
async function startPreview() {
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

async function startCamera() {
  if (starting) return;
  if ((await cameraPermission()) === "denied") {
    showOverlay("permission");
    hugo.say("Chrome is blocking the camera for SitWise. The setup tab shows how to allow it.", "concerned");
    return;
  }
  starting = true;
  els.camToggle.disabled = true;
  els.phTitle.textContent = "Loading Posture Detection…";
  els.stage.classList.add("loading");
  els.phSub.textContent = "Fetching MediaPipe Pose Landmarker (first load takes a few seconds).";
  hugo.say(LINES.loading, "calm");
  // No answer at all means the service worker is an older build (the extension wasn't reloaded after an update).
  const res = await send<StartResult | undefined>({ to: "bg", type: "engine:start" }).catch(() => undefined);
  starting = false;
  if (!res?.ok) {
    console.error("SitWise: camera start failed", res ?? "no answer from the service worker");
    els.camToggle.disabled = false;
    els.stage.classList.remove("loading");
    els.phTitle.textContent = "Camera is off";
    els.phSub.textContent = "Press Start Camera. Video never leaves this computer.";
    const kind = res && !res.ok ? res.kind : "other";
    if (!res) {
      showNotice("SitWise was updated. Open chrome://extensions, click reload on SitWise, then reopen this panel.");
      hugo.say("I need a quick restart after an update. Reload me in chrome://extensions?", "concerned");
    } else if (kind === "permission") {
      showOverlay("permission");
      hugo.say("I need your OK to use the camera. It only takes a second.", "calm");
    } else if (kind === "no-camera") {
      hugo.say("I couldn't find a camera. Demo Mode in Settings is coming soon.", "concerned");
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
  els.camToggle.innerHTML = `<span class="i sm">${icon("stop")}</span><span>Stop Camera</span>`;
  els.stage.classList.remove("loading");
  els.stage.classList.add("live");
  els.visionTag.classList.add("on");
  els.calibrate.disabled = false;
  els.placeholder.hidden = true;
  showOverlay(null);

  if (rejoin) {
    showNotice("Still keeping you company. Tracking carries on when this panel is closed. Stop Camera turns it off.");
    hugo.say("Welcome back! I kept an eye on things while you were away.", "happy");
  } else if (state.baseline) {
    // Baselines saved before the slump/hunch/forward checks existed lack their fields; those checks stay off until recalibrating.
    const oldBaseline = state.baseline.shoulderY === undefined || state.baseline.headY === undefined;
    showNotice(
      oldBaseline || !state.baseline.model
        ? "Using your saved baseline. Tap Calibrate Baseline to teach me your slouch, so I can spot it reliably."
        : "Using your saved baseline and your taught slouch. You can close this panel and I'll keep watching.",
    );
    hugo.say("Welcome back! I remember your comfy pose.", "happy");
  } else {
    showOverlay("upright"); // post-camera upright prompt
    hugo.say("First, let's find your comfy upright. Natural, not stiff!", "happy");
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
  els.placeholder.hidden = false;
  els.phTitle.textContent = "Camera is off";
  els.phSub.textContent = "Press Start Camera. Video never leaves this computer.";
  els.camToggle.disabled = false;
  els.camToggle.innerHTML = `<span class="i sm">${icon("play")}</span><span>Start Camera</span>`;
  els.stage.classList.remove("live", "loading");
  els.visionTag.classList.remove("on");
  els.calibrate.disabled = true;
  renderReading({ status: "no-pose", rel: null, reasons: [], graceLeftMs: 0, filteredLean: false });
  delete els.stage.dataset.status;
  lastStatus = "no-pose";
  plantCard.setPosture("idle");
}

async function stopCamera() {
  goOffline();
  hugo.say("Camera off. I'll be right here.", "sleepy");
  await send({ to: "bg", type: "engine:stop" });
}

// ---------- Calibration ----------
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
  showNotice("Baseline saved. Want sharper slouch spotting? Tap Calibrate Baseline anytime to teach me your slouch.", "pin");
  hugo.say(LINES.calibrated, "cheer");
}

// ---------- Events ----------
const openSetup = () => void send({ to: "bg", type: "open-setup" });
els.camToggle.addEventListener("click", () => void (live ? stopCamera() : startCamera()));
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
$("#help").addEventListener("click", openSetup);
$("#replay-guide").addEventListener("click", openSetup);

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
});
els.pageNudges.addEventListener("change", () => {
  patchState({ settings: { pageNudges: els.pageNudges.checked } });
});
els.osNudges.addEventListener("change", () => {
  patchState({ settings: { osNudges: els.osNudges.checked } });
});
$("#reset-data").addEventListener("click", async () => {
  if (!confirm("Reset all SitWise data? Your baseline, stats and garden will be cleared.")) return;
  state = (await send<AppState>({ to: "bg", type: "state:reset" })) ?? defaultState();
  renderAll();
  if (live) showOverlay("upright");
  hugo.say("Fresh start! Let's find your comfy upright again.", "happy");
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
  renderSettings();
  renderInsights();
}

// ---------- Boot ----------
(async () => {
  $("#sleepy-face").innerHTML = faceHtml("sleepy");
  state = (await send<AppState>({ to: "bg", type: "state:get" }).catch(() => null)) ?? defaultState();
  renderAll();
  const status = await send<{ running: boolean }>({ to: "bg", type: "engine:status" }).catch(() => null);
  if (status?.running) await goLive(true);
})();
