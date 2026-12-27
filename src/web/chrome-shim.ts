// In-browser Chrome extension shim so the real SitWise side panel runs interactively on the web without Chrome APIs.
// Uses the real core engine (demo landmarks, DriftFilter, economy, quests, badges) at 6x Demo speed.

import { awardBadges } from "../core/badges.ts";
import { autoPose, DEMO_ASPECT, DEMO_SPEED, demoLandmarks, demoState, glide, leanMs, type DemoBody, type DemoPose } from "../core/demo.ts";
import { DriftFilter, type DriftReading } from "../core/drift.ts";
import { act, advanceFlow, dayKey, earnFromAligned, resetRunning, settleSprint, syncQuests, type GameEvent, type Outcome } from "../core/economy.ts";
import { LIVE_PORT, type BgMessage, type Broadcast, type DemoPoseMessage, type FrameMessage, type StartResult } from "../core/messages.ts";
import { measure, measureHeadOnly } from "../core/metrics.ts";
import { applyAdd, applyPatch, defaultState, withDefaults, type AppState, type Stats } from "../core/state.ts";

const WEB_KEY = "sitwise:web-demo:v1";

function loadInitial(): AppState {
  try {
    const raw = localStorage.getItem(WEB_KEY);
    if (raw) {
      const parsed = withDefaults(JSON.parse(raw) as Partial<AppState>);
      return { ...parsed, settings: { ...parsed.settings, demoMode: true } };
    }
  } catch {
    /* ignore storage errors */
  }
  return demoState(defaultState().settings, Date.now(), dayKey(new Date()));
}

function save(s: AppState) {
  try {
    localStorage.setItem(WEB_KEY, JSON.stringify(s));
  } catch {
    /* ignore quota errors */
  }
}

let state: AppState = loadInitial();
let running = true;
let pose: DemoPose = "auto";
let poseSince = performance.now();
let lastFrame = performance.now();
let lastStatsAt = 0;
let lastFlush = performance.now();
let body: DemoBody = { slouch: 0, lean: 0 };
let pending: Partial<Stats> = { alignedMs: 0, trackedMs: 0, filtered: 0 };
let flowBroken = false;
let lastFlowStatus: DriftReading["status"] = "no-pose";
let ticker: ReturnType<typeof setInterval> | undefined;

const drift = new DriftFilter({ graceMs: state.settings.graceSec * 1000 });

type MsgListener = (msg: Broadcast, sender: unknown, reply: (r?: unknown) => void) => void;
const msgListeners = new Set<MsgListener>();
const portFrameListeners = new Set<(m: FrameMessage) => void>();

function broadcast(msg: Broadcast) {
  for (const fn of msgListeners) fn(msg, {}, () => {});
}

function commit(next: AppState, events: GameEvent[] = []) {
  state = next;
  save(next);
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
  drift.setGraceMs(graceMs);

  if (pose === "lean" && now - poseSince > leanMs(graceMs)) {
    pose = "upright";
    poseSince = now;
  }
  body = glide(body, pose === "auto" ? autoPose(now - poseSince, graceMs) : pose, now - lastFrame);
  lastFrame = now;

  const lms = demoLandmarks(body, now);
  const raw = measure(lms, DEMO_ASPECT);
  const headY = raw ? null : measureHeadOnly(lms);
  const reading = drift.update(raw, state.baseline, now, headY);

  const dt = lastStatsAt ? Math.min(now - lastStatsAt, 1000) : 0;
  lastStatsAt = now;
  const stretching = resetRunning(state, Date.now());
  if (!stretching && state.baseline && reading.rel && reading.status !== "no-pose") {
    const counted = dt * DEMO_SPEED;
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
    lms: lms.map(({ x, y, visibility }) => ({ x, y, visibility })),
    raw,
    reading,
    demo: pose,
  };
  for (const fn of portFrameListeners) fn(frameMsg);
}

function startEngine(): StartResult {
  if (!state.settings.demoMode) {
    return {
      ok: false,
      kind: "no-camera",
      detail: "This web preview runs Demo Mode only. Download the Chrome extension for real webcam tracking!",
    };
  }
  running = true;
  pose = "auto";
  poseSince = performance.now();
  lastFrame = performance.now();
  lastStatsAt = 0;
  lastFlush = performance.now();
  body = { slouch: 0, lean: 0 };
  flowBroken = false;
  lastFlowStatus = "no-pose";
  drift.reset();
  clearInterval(ticker);
  ticker = setInterval(stepFrame, 66);
  return { ok: true };
}

function stopEngine() {
  running = false;
  clearInterval(ticker);
  ticker = undefined;
  flushStats();
  broadcast({ to: "all", type: "engine:stopped" });
}

setInterval(settle, 1000);
startEngine();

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
    case "state:reset": {
      const fresh = demoState({ ...state.settings, demoMode: true }, Date.now(), dayKey(new Date()));
      commit(fresh);
      return state;
    }
    case "demo:set": {
      if (msg.on) {
        commit(demoState({ ...state.settings, demoMode: true }, Date.now(), dayKey(new Date())));
        return state;
      }
      stopEngine();
      commit({ ...state, settings: { ...state.settings, demoMode: false } });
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
