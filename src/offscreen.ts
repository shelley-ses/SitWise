// The tracking engine. Lives in an offscreen document so it keeps running when the side panel is closed.
// Offscreen documents only get chrome.runtime, so state and page bubbles go through the service worker.

import { DriftFilter, type DriftReading } from "./core/drift.ts";
import { LIVE_PORT, type BgMessage, type Broadcast, type EngineMessage, type FrameMessage, type StartResult } from "./core/messages.ts";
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
let lastFlush = 0;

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
  if (state.baseline && reading.rel && reading.status !== "no-pose") {
    pending.trackedMs! += dt;
    if (reading.status === "aligned") pending.alignedMs! += dt;
  }
  if (reading.filteredLean) pending.filtered! += 1;
  if (now - lastFlush >= STATS_FLUSH_MS) {
    lastFlush = now;
    flushStats();
  }

  if (nudgesOn(state)) nudge(reading, now);

  if (live.size) {
    const msg: FrameMessage = { type: "frame", lms: lms ? lms.map(({ x, y, visibility }) => ({ x, y, visibility })) : null, raw, reading };
    for (const port of live) port.postMessage(msg);
  }
}

function flushStats() {
  const add = pending;
  pending = { alignedMs: 0, trackedMs: 0, filtered: 0 };
  if (add.trackedMs || add.filtered) void toBg({ to: "bg", type: "state:add", add: { stats: add } });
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
  void toBg({ to: "bg", type: "page", msg, panelOpen: live.size > 0 });
}

async function start(s: AppState): Promise<StartResult> {
  useState(s);
  try {
    await tracker.start();
  } catch (err) {
    console.error("SitWise: camera start failed", err);
    const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, kind: err instanceof CameraStartError ? err.kind : "other", detail: `engine: ${detail}` };
  }
  drift.reset();
  pacer.reset();
  lastFrameAt = 0;
  return { ok: true };
}

function stop() {
  tracker.stop();
  flushStats();
  pacer.reset();
  void toBg({ to: "bg", type: "page", msg: { type: "sitwise:hugo", action: "hide" }, panelOpen: live.size > 0 });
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
  port.onDisconnect.addListener(() => live.delete(port));
});

void tracker.load().catch((e) => console.warn("SitWise: model preload failed", e));
void toBg({ to: "bg", type: "engine:ready" });
