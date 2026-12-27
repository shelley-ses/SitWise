// The tracking engine. Lives in an offscreen document so it keeps running when the side panel is closed.
// Offscreen documents only get chrome.runtime, so state and page bubbles go through the service worker.

import { autoPose, demoLandmarks, DEMO_ASPECT, DEMO_SPEED, glide, leanMs, type DemoBody, type DemoPose } from "./core/demo.ts";
import { resetRunning } from "./core/economy.ts";
import { DriftFilter, type DriftReading } from "./core/drift.ts";
import { LIVE_PORT, type BgMessage, type Broadcast, type DemoPoseMessage, type EngineMessage, type FrameMessage, type StartResult } from "./core/messages.ts";
import { measure, measureHeadOnly, type Landmark } from "./core/metrics.ts";
import { NudgePacer, type PageMessage } from "./core/nudge.ts";
import { CameraStartError, PoseTracker } from "./core/pose.ts";
import type { AppState, Stats } from "./core/state.ts";
import { LINES, pick } from "./ui/hugo.ts";

const STATS_FLUSH_MS = 3000;

let state: AppState | null = null;
const drift = new DriftFilter({ graceMs: 5000 });
const pacer = new NudgePacer();
const tracker = new PoseTracker(onFrame);
tracker.onEnded = () => {
  flushStats();
  void toBg({ to: "bg", type: "engine:ended" });
};

const live = new Set<chrome.runtime.Port>();
let lastFrameAt = 0;
let pending: Partial<Stats> = { alignedMs: 0, trackedMs: 0, filtered: 0 };
let flowBroken = false;
let lastFlowStatus: DriftReading["status"] = "no-pose";
let lastFlush = 0;
/** Set at start, so a last batch of stats is always filed under the save it was earned in. */
let isDemo = false;
let stretching = false;

function toBg(msg: BgMessage) {
  return chrome.runtime.sendMessage(msg).catch(() => {});
}

function useState(s: AppState) {
  const baselineChanged = state?.baseline?.takenAt !== s.baseline?.takenAt;
  state = s;
  drift.setGraceMs(s.settings.graceSec * 1000);
  if (baselineChanged) {
    drift.reset();
    pacer.reset();
  }
  if (!nudgesOn(s)) pacer.reset();
}

const nudgesOn = (s: AppState) => s.settings.pageNudges || s.settings.osNudges;

function onFrame(lms: Landmark[] | undefined, aspect: number, now: number) {
  if (!state) return;
  const raw = measure(lms, aspect);
  const headY = raw ? null : measureHeadOnly(lms); // shoulders out of view: watch the head for a slump
  const reading = drift.update(raw, state.baseline, now, headY);

  // Stats: only count time when we can see the person and have a baseline.
  const dt = lastFrameAt ? Math.min(now - lastFrameAt, 1000) : 0;
  lastFrameAt = now;
  const wasStretching = stretching;
  stretching = resetRunning(state, Date.now());
  if (wasStretching && !stretching) {
    drift.reset(); // start fresh after a Desk Reset, rather than nudging about the stretch
    pacer.reset();
  }
  if (!stretching && state.baseline && reading.rel && reading.status !== "no-pose") {
    const counted = isDemo ? dt * DEMO_SPEED : dt;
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
  if (now - lastFlush >= STATS_FLUSH_MS) {
    lastFlush = now;
    flushStats();
  }

  if (nudgesOn(state) && !stretching) nudge(reading, now);

  if (live.size) {
    const msg: FrameMessage = { type: "frame", lms: lms ? lms.map(({ x, y, visibility }) => ({ x, y, visibility })) : null, raw, reading };
    if (isDemo) msg.demo = demo.pose;
    for (const port of live) port.postMessage(msg);
  }
}

function flushStats() {
  const add = pending;
  const broken = flowBroken;
  pending = { alignedMs: 0, trackedMs: 0, filtered: 0 };
  flowBroken = false;
  if (add.trackedMs || add.filtered || broken) void toBg({ to: "bg", type: "state:add", add: { stats: add }, demo: isDemo, flowBroken: broken });
}

function nudge(r: DriftReading, now: number) {
  const action = pacer.next(r.status, now);
  if (!action) return;
  const msg: PageMessage =
    action === "hide"
      ? { type: "sitwise:hugo", action }
      : action === "show"
        ? { type: "sitwise:hugo", action, text: LINES.reasons[r.reasons[0] ?? "drop"], mood: "concerned" }
        : { type: "sitwise:hugo", action, text: pick(LINES.recovered), mood: "cheer" };
  void toBg({ to: "bg", type: "page", msg });
}

/** Demo Mode's stand-in for the camera: a simulated person, about 15 frames a second. */
const demo = {
  pose: "auto" as DemoPose,
  since: 0,
  last: 0,
  body: { slouch: 0, lean: 0 } as DemoBody,
  ticker: null as Worker | null,

  start() {
    this.stop();
    this.body = { slouch: 0, lean: 0 };
    this.last = performance.now();
    this.set("auto");
    this.ticker = new Worker(new URL("./demo-ticker.ts", import.meta.url), { type: "module" });
    this.ticker.onmessage = () => this.frame(performance.now());
  },
  stop() {
    this.ticker?.terminate();
    this.ticker = null;
  },
  set(pose: DemoPose) {
    this.pose = pose;
    this.since = performance.now();
  },
  frame(now: number) {
    const graceMs = (state?.settings.graceSec ?? 5) * 1000;
    if (this.pose === "lean" && now - this.since > leanMs(graceMs)) this.set("upright"); // a lean is only ever brief
    this.body = glide(this.body, this.pose === "auto" ? autoPose(now - this.since, graceMs) : this.pose, now - this.last);
    this.last = now;
    onFrame(demoLandmarks(this.body, now), DEMO_ASPECT, now);
  },
};

async function start(s: AppState): Promise<StartResult> {
  useState(s);
  isDemo = s.settings.demoMode;
  try {
    if (isDemo) demo.start();
    else await tracker.start();
  } catch (err) {
    console.error("SitWise: camera start failed", err);
    const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, kind: err instanceof CameraStartError ? err.kind : "other", detail: `engine: ${detail}` };
  }
  drift.reset();
  pacer.reset();
  lastFrameAt = 0;
  flowBroken = false;
  lastFlowStatus = "no-pose";
  return { ok: true };
}

function stop() {
  tracker.stop();
  demo.stop();
  flushStats();
  pacer.reset();
  void toBg({ to: "bg", type: "page", msg: { type: "sitwise:hugo", action: "hide" } });
}

chrome.runtime.onMessage.addListener((msg: EngineMessage | Broadcast, _sender, reply) => {
  if (msg?.to === "all" && msg.type === "state:changed") useState(msg.state);
  if (msg?.to !== "engine") return;
  if (msg.type === "start") {
    start(msg.state).then(reply);
    return true; // reply is async
  }
  if (msg.type === "stop") {
    stop();
    reply({ ok: true });
  }
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== LIVE_PORT) return;
  live.add(port);
  port.onMessage.addListener((m: DemoPoseMessage) => {
    if (m?.type === "demo:pose" && isDemo) demo.set(m.pose);
  });
  port.onDisconnect.addListener(() => live.delete(port));
});

void tracker.load().catch((e) => console.warn("SitWise: model preload failed", e));
void toBg({ to: "bg", type: "engine:ready" });
