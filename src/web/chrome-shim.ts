// Stands in for the Chrome APIs so the real side panel can run on the landing page, with the visitor's own webcam or
// the simulated person. Nothing is saved: reloading the page starts over.

import { awardBadges } from "../core/badges.ts";
import { autoPose, DEMO_ASPECT, DEMO_SPEED, demoLandmarks, demoState, glide, leanMs, type DemoBody, type DemoPose } from "../core/demo.ts";
import { DriftFilter, type DriftReading } from "../core/drift.ts";
import { act, advanceFlow, dayKey, earnFromAligned, resetRunning, settleSprint, syncQuests, type GameEvent, type Outcome } from "../core/economy.ts";
import { LIVE_PORT, type BgMessage, type Broadcast, type DemoPoseMessage, type FrameMessage, type StartResult } from "../core/messages.ts";
import { CameraStartError, openCamera } from "../core/camera.ts";
import { measure, measureHeadOnly, type Landmark } from "../core/metrics.ts";
import type { PoseTracker } from "../core/pose.ts";
import { applyAdd, applyPatch, defaultState, type AppState, type Stats } from "../core/state.ts";

const fresh = (): AppState => ({ ...defaultState(), guideSeen: true }); // the page explains things, so skip the guide

let state: AppState = fresh();
/** The visitor's own garden, kept aside while the simulated person plays. */
let ownState: AppState = state;
let running = false;
let pose: DemoPose = "auto";
let poseSince = performance.now();
let lastFrame = performance.now();
let lastStatsAt = 0;
let lastFlush = performance.now();
let body: DemoBody = { slouch: 0, lean: 0 };
let pending: Partial<Stats> = { alignedMs: 0, trackedMs: 0, filtered: 0 };
let flowBroken = false;
let lastFlowStatus: DriftReading["status"] = "no-pose";
let ticker: Worker | undefined;

const drift = new DriftFilter({ graceMs: state.settings.graceSec * 1000 });

type MsgListener = (msg: Broadcast, sender: unknown, reply: (r?: unknown) => void) => void;
const msgListeners = new Set<MsgListener>();
const portFrameListeners = new Set<(m: FrameMessage) => void>();

function broadcast(msg: Broadcast) {
  for (const fn of msgListeners) fn(msg, {}, () => {});
}

function commit(next: AppState, events: GameEvent[] = []) {
  state = next;
  broadcast({ to: "all", type: "state:changed", state: next });
  if (events.length) broadcast({ to: "all", type: "game:events", events });
}

function commitOutcome(before: Outcome) {
  const now = Date.now();
  const q = syncQuests(before.state, dayKey(new Date(now)));
  const won = awardBadges(q.state, now);
  commit(won.state, [...before.events, ...q.events, ...won.events]);
}

function settle() {
  const o = settleSprint(state, Date.now());
  if (o.events.length) commitOutcome(o);
}

function flushStats() {
  const add = pending;
  const broken = flowBroken;
  pending = { alignedMs: 0, trackedMs: 0, filtered: 0 };
  flowBroken = false;
  if (!add.trackedMs && !add.filtered && !broken) return;
  const aligned = add.alignedMs ?? 0;
  const drops = earnFromAligned(applyAdd(state, { stats: add }, dayKey(new Date())), aligned);
  const flow = advanceFlow(drops.state, aligned, broken);
  commitOutcome({ state: flow.state, events: [...drops.events, ...flow.events] });
}

function stepFrame() {
  if (!running) return;
  const now = performance.now();
  const graceMs = state.settings.graceSec * 1000;

  if (pose === "lean" && now - poseSince > leanMs(graceMs)) {
    pose = "upright";
    poseSince = now;
  }
  body = glide(body, pose === "auto" ? autoPose(now - poseSince, graceMs) : pose, now - lastFrame);
  lastFrame = now;

  const lms = demoLandmarks(body, now);
  onFrame(lms, DEMO_ASPECT, now, pose);
}

/** One tracked frame, from the webcam or (when `demo` is set) from the simulated person. Mirrors offscreen.ts. */
function onFrame(lms: Landmark[] | undefined, aspect: number, now: number, demo?: DemoPose) {
  drift.setGraceMs(state.settings.graceSec * 1000);
  const raw = measure(lms, aspect);
  const headY = raw ? null : measureHeadOnly(lms);
  const reading = drift.update(raw, state.baseline, now, headY);

  const dt = lastStatsAt ? Math.min(now - lastStatsAt, 1000) : 0;
  lastStatsAt = now;
  const stretching = resetRunning(state, Date.now());
  if (!stretching && state.baseline && reading.rel && reading.status !== "no-pose") {
    const counted = demo ? dt * DEMO_SPEED : dt;
    pending.trackedMs! += counted;
    if (reading.status === "aligned") pending.alignedMs! += counted;
  }
  if (!stretching && state.baseline && (reading.status === "slouching" || reading.status === "no-pose")) {
    if (lastFlowStatus !== "slouching" && lastFlowStatus !== "no-pose") {
      flowBroken = true;
      pending.alignedMs = 0;
      lastFlush = now;
      flushStats();
    }
  }
  lastFlowStatus = reading.status;
  if (!stretching && reading.filteredLean) pending.filtered! += 1;
  if (now - lastFlush >= 3000) {
    lastFlush = now;
    flushStats();
  }

  const frameMsg: FrameMessage = {
    type: "frame",
    lms: lms ? lms.map(({ x, y, visibility }) => ({ x, y, visibility })) : null,
    raw,
    reading,
  };
  if (demo) frameMsg.demo = demo;
  for (const fn of portFrameListeners) fn(frameMsg);
}

let tracker: PoseTracker | undefined;

const CAMERA_HELP: Record<CameraStartError["kind"], string> = {
  permission: "the camera is blocked. Allow it from the icon in your address bar, then press Start again.",
  "no-camera": "no camera found. Plug one in, or try Demo Mode.",
  "in-use": "the camera is busy in another app.",
  other: "the camera didn't open.",
};

async function startWebcam(): Promise<StartResult> {
  if (!("MediaStreamTrackProcessor" in window)) {
    return { ok: false, kind: "other", detail: "webcam tracking needs Chrome or Edge. Demo Mode works in any browser." };
  }
  try {
    // Ask for the camera right after the click, before the few seconds it takes to load the pose model.
    const asked = await openCamera();
    asked.getTracks().forEach((t) => t.stop());
    if (!tracker) {
      const { PoseTracker } = await import("../core/pose.ts");
      tracker = new PoseTracker((lms, aspect, now) => {
        if (running) onFrame(lms, aspect, now);
      });
      tracker.onEnded = stopEngine;
    }
    await tracker.start();
    return { ok: true };
  } catch (err) {
    console.error("SitWise: camera start failed", err);
    const kind = err instanceof CameraStartError ? err.kind : "other";
    const detail = err instanceof CameraStartError ? CAMERA_HELP[kind] : String(err);
    // "permission" would make the panel point at the extension's setup tab, which doesn't exist here.
    return { ok: false, kind: kind === "permission" ? "other" : kind, detail };
  }
}

async function startEngine(): Promise<StartResult> {
  const demo = state.settings.demoMode;
  if (!demo) {
    const res = await startWebcam();
    if (!res.ok) return res;
    if (state.settings.demoMode) {
      tracker?.stop(); // switched to Demo Mode while the model was loading
      return { ok: false, kind: "other", detail: "Demo Mode is on. Press Start demo." };
    }
  }
  running = true;
  pose = "auto";
  poseSince = lastFrame = lastFlush = performance.now();
  lastStatsAt = 0;
  body = { slouch: 0, lean: 0 };
  flowBroken = false;
  lastFlowStatus = "no-pose";
  drift.reset();
  ticker?.terminate();
  if (demo) {
    ticker = new Worker(new URL("../demo-ticker.ts", import.meta.url), { type: "module" }); // page timers get slowed down
    ticker.onmessage = stepFrame;
  }
  return { ok: true };
}

function stopEngine() {
  running = false;
  tracker?.stop();
  ticker?.terminate();
  ticker = undefined;
  flushStats();
  broadcast({ to: "all", type: "engine:stopped" });
}

setInterval(settle, 1000);

const newDemo = () => demoState({ ...state.settings, demoMode: true }, Date.now(), dayKey(new Date()));

async function handleMessage(msg: BgMessage): Promise<unknown> {
  settle();
  switch (msg.type) {
    case "state:get":
      return state;
    case "state:patch": {
      const prevBaseline = state.baseline?.takenAt;
      const next = applyPatch(state, msg.patch);
      if (next.baseline?.takenAt !== prevBaseline) drift.reset();
      if (msg.patch.baseline === undefined) commit(next);
      else commitOutcome({ state: next, events: [] });
      return state;
    }
    case "state:reset":
      commit(state.settings.demoMode ? newDemo() : { ...fresh(), settings: state.settings });
      drift.reset();
      return state;
    case "demo:set": {
      if (msg.on === state.settings.demoMode) return state;
      stopEngine();
      if (msg.on) {
        ownState = state;
        commit(newDemo());
      } else {
        commit({ ...ownState, settings: { ...state.settings, demoMode: false } });
      }
      return state;
    }
    case "game": {
      const o = act(state, msg.action, Date.now(), dayKey(new Date()));
      commitOutcome(o);
      return o.events;
    }
    case "engine:start":
      return startEngine();
    case "engine:stop":
      stopEngine();
      return;
    case "engine:status":
      return { running };
    case "open-setup":
    case "note:test":
      return;
  }
}

const chromeShim = {
  runtime: {
    lastError: null,
    getURL: (path: string) => new URL(path, location.href).href,
    sendMessage(msg: BgMessage) {
      return handleMessage(msg);
    },
    connect(info?: { name?: string }) {
      if (info?.name !== LIVE_PORT) throw new Error(`Unknown port: ${info?.name}`);
      const listeners = new Set<(m: FrameMessage) => void>();
      const discListeners = new Set<() => void>();
      return {
        onMessage: {
          addListener(fn: (m: FrameMessage) => void) {
            listeners.add(fn);
            portFrameListeners.add(fn);
          },
        },
        onDisconnect: {
          addListener(fn: () => void) {
            discListeners.add(fn);
          },
        },
        postMessage(m: DemoPoseMessage) {
          if (m?.type === "demo:pose") {
            pose = m.pose;
            poseSince = performance.now();
          }
        },
        disconnect() {
          for (const fn of listeners) portFrameListeners.delete(fn);
          listeners.clear();
          discListeners.clear();
        },
      };
    },
    onMessage: {
      addListener(fn: MsgListener) {
        msgListeners.add(fn);
      },
    },
  },
};

(globalThis as unknown as { chrome: unknown }).chrome = chromeShim;

// The panel checks the permission first and sends people to the extension's setup tab when it isn't granted yet.
// A web page can just ask, so let the panel go ahead; startWebcam handles a refusal.
const query = navigator.permissions?.query.bind(navigator.permissions);
if (query) {
  navigator.permissions.query = async (d) => ((d.name as string) === "camera" ? ({ state: "granted" } as PermissionStatus) : query(d));
}
