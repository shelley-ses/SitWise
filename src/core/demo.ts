// Demo Mode: a simulated person, for trying SitWise without a webcam. It emits the same landmarks MediaPipe would,
// so everything after this step (metrics, drift filter, plants, nudges) is the real thing.
// Demo Mode has its own save (see state.ts), so it never touches your real garden.

import { averagePose, LM, measure, type Baseline, type Landmark, type RawPose } from "./metrics.ts";
import { defaultState, daysBeforeKey, type AppState, type Settings } from "./state.ts";

export type DemoPose = "auto" | "upright" | "lean" | "slouch";

/** Demo time runs faster, so Drops and badges arrive while someone is watching. */
export const DEMO_SPEED = 6;
export const DEMO_ASPECT = 4 / 3;

/** How far into each pose the simulated person is, 0..1. */
export interface DemoBody {
  slouch: number;
  lean: number;
}

/** A brief lean always recovers inside the grace window, so the drift filter gets to ignore it. */
export const leanMs = (graceMs: number) => Math.min(2000, graceMs * 0.4);

/** The Auto script: sit well, lean for a moment (filtered), sit well, then a real slouch that outlasts the grace window. */
export function autoPose(t: number, graceMs: number): Exclude<DemoPose, "auto"> {
  const script = [
    ["upright", 12_000],
    ["lean", leanMs(graceMs)],
    ["upright", 10_000],
    ["slouch", graceMs + 7000],
  ] as const;
  let left = t % script.reduce((sum, [, ms]) => sum + ms, 0);
  for (const [pose, ms] of script) {
    if (left < ms) return pose;
    left -= ms;
  }
  return "upright";
}

/** Glides the body toward a pose, the way a person moves rather than snapping. */
export function glide(b: DemoBody, pose: Exclude<DemoPose, "auto">, dtMs: number): DemoBody {
  const k = 1 - Math.exp(-dtMs / 220);
  return {
    slouch: b.slouch + ((pose === "slouch" ? 1 : 0) - b.slouch) * k,
    lean: b.lean + ((pose === "lean" ? 1 : 0) - b.lean) * k,
  };
}

/** Landmarks for a body at time `t`, with a little breathing and jitter. */
export function demoLandmarks(b: DemoBody, t: number): Landmark[] {
  const breathe = Math.sin(t / 900) * 0.003;
  const wobble = (seed: number) => Math.sin(t / 137 + seed * 2.3) * 0.0015;
  const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }));
  const put = (i: number, x: number, y: number, z: number) => (lms[i] = { x: x + wobble(i), y: y + wobble(i + 5), z: z + wobble(i + 9), visibility: 0.99 });

  const shoulderY = 0.78 + 0.06 * b.slouch + breathe;
  const headX = 0.5 + 0.05 * b.lean;
  const headY = 0.42 + 0.13 * b.slouch + 0.02 * b.lean + breathe;
  const headZ = -0.1 - 0.15 * b.slouch;
  put(LM.leftShoulder, 0.75, shoulderY + 0.09 * b.lean, 0);
  put(LM.rightShoulder, 0.25, shoulderY - 0.06 * b.lean, 0);
  put(LM.nose, headX, headY, headZ - 0.08);
  put(LM.leftEar, headX + 0.112, headY - 0.02, headZ);
  put(LM.rightEar, headX - 0.112, headY - 0.02, headZ);
  return lms;
}

/** The simulated person's own comfy upright, so the demo works without calibrating first. */
export function demoBaseline(now: number): Baseline {
  const samples: RawPose[] = [];
  for (let t = 0; t < 6000; t += 66) samples.push(measure(demoLandmarks({ slouch: 0, lean: 0 }, t), DEMO_ASPECT)!);
  return { ...averagePose(samples)!, takenAt: now };
}

/** A garden with a few good moments close at hand: a plant about to bloom, a streak to extend, a badge nearly earned. */
export function demoState(settings: Settings, now: number, today: string): AppState {
  const d = defaultState();
  const stats = { alignedMs: 9 * 60_000, trackedMs: 11 * 60_000, filtered: 4, focusMin: 15 };
  const back = (n: number) => daysBeforeKey(today, n);
  return {
    ...d,
    settings: { ...settings, demoMode: true },
    baseline: demoBaseline(now),
    stats,
    today: { day: today, ...stats },
    drops: 3,
    acorns: 30,
    flowMs: 3 * 60_000,
    bestFlowMs: 3 * 60_000,
    xp: 30,
    plants: { ...d.plants, sunny: { ...d.plants.sunny, growth: 75 } },
    streak: { count: 2, best: 2, lastDay: back(1), days: [back(2), back(1)] },
    badges: { calibration: now },
    dailyQuests: { day: today, waters: 1, resetsOrSprints: 0, claimed: ["sit"], harvestClaimed: false },
  };
}
