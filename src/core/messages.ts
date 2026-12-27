// Messages between the three extension contexts. Types only, so it adds nothing to any bundle.
//
//   side panel ──(to:"bg")──▶ service worker ──(to:"engine")──▶ offscreen engine
//        ▲                         │  owns AppState + storage,            │ camera, pose, drift,
//        │◀──(state:changed)───────┘  offscreen lifecycle, page bubble    │ stats, nudges
//        └──────────────── "sitwise-live" port: one message per frame ◀───┘

import type { DemoPose } from "./demo.ts";
import type { DriftReading } from "./drift.ts";
import type { Landmark, RawPose } from "./metrics.ts";
import type { PageMessage } from "./nudge.ts";
import type { CameraError } from "./camera.ts";
import type { GameAction, GameEvent } from "./economy.ts";
import type { AppState, StateAdd, StatePatch } from "./state.ts";

export const LIVE_PORT = "sitwise-live";

/** Handled by the service worker. */
export type BgMessage =
  | { to: "bg"; type: "open-setup" }
  | { to: "bg"; type: "state:get" }
  | { to: "bg"; type: "state:patch"; patch: StatePatch }
  | { to: "bg"; type: "state:add"; add: StateAdd; demo: boolean; flowBroken?: boolean }
  | { to: "bg"; type: "state:reset" }
  /** A player action (water, sprint, check-in…). The worker applies it and broadcasts `game:events`. */
  | { to: "bg"; type: "game"; action: GameAction }
  /** Turns Demo Mode on or off (swaps between the demo save and the real one). Replies with the new state. */
  | { to: "bg"; type: "demo:set"; on: boolean }
  /** Shows a sample system notification, so people can see whether their computer lets them through. */
  | { to: "bg"; type: "note:test" }
  | { to: "bg"; type: "engine:start" }
  | { to: "bg"; type: "engine:stop" }
  | { to: "bg"; type: "engine:status" }
  | { to: "bg"; type: "engine:ready" }
  | { to: "bg"; type: "engine:ended" }
  | { to: "bg"; type: "page"; msg: PageMessage };

/** Handled by the offscreen engine. */
export type EngineMessage =
  | { to: "engine"; type: "start"; state: AppState }
  | { to: "engine"; type: "stop" };

/** Broadcast by the service worker to every open context. */
export type Broadcast =
  | { to: "all"; type: "state:changed"; state: AppState }
  | { to: "all"; type: "engine:stopped" }
  /** What just happened in the garden, so Hugo can react. Sent right after the matching `state:changed`. */
  | { to: "all"; type: "game:events"; events: GameEvent[] };

/** `detail` is the underlying error, for the console and the notice line, so a failure is never a mystery. */
export type StartResult = { ok: true } | { ok: false; kind: CameraError; detail?: string };

/** One tracked frame, engine → side panel over the live port. */
export interface FrameMessage {
  type: "frame";
  lms: Landmark[] | null;
  raw: RawPose | null;
  reading: DriftReading;
  /** Demo Mode only: what the simulated person was asked to do. */
  demo?: DemoPose;
}

/** Side panel → engine over the live port: pose the simulated person. */
export interface DemoPoseMessage {
  type: "demo:pose";
  pose: DemoPose;
}
