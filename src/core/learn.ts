// "Teach Hugo your slouch": a tiny on-device model of what *your* slouch looks like.
// Pure: no DOM, no Chrome APIs. Trains in a few milliseconds on ~70 frames.
//
// After the usual upright scan, the user records ~3 s of their normal slouch. Each frame becomes a feature vector
// relative to the upright baseline. A logistic regression learns which features move when this person slouches
// and how far. Camera angle, distance and slouch style stop mattering, because the model is fitted to them.

import type { Reason, Relative } from "./metrics.ts";

/** Features, all relative to the upright baseline, so an upright frame is close to all zeros. */
export const FEATURES = ["tilt", "head", "close", "slump", "hunch", "forward"] as const;
type Feature = (typeof FEATURES)[number];

/** Which Hugo tip to give when a feature is the main reason for a slouch call. */
const REASON: Record<Feature, Reason> = {
  tilt: "tilt",
  head: "drop",
  close: "close",
  slump: "slump",
  hunch: "hunch",
  forward: "forward",
};

/**
 * Smallest change per feature that counts as a real difference (about a frame-to-frame noise level).
 * Features are divided by max(spread, floor). So when someone happens to sit 1° more tilted in the slouch recording,
 * that stays small, and the model can't latch onto it.
 */
const FLOOR: Record<Feature, number> = { tilt: 2.5, head: 5, close: 6, slump: 0.05, hunch: 6, forward: 0.08 };

export interface SlouchModel {
  version: 1;
  center: number[]; // per-feature mean over the training frames
  scale: number[]; // per-feature max(std, FLOOR)
  weights: number[];
  bias: number;
  trainedAt: number;
}

export interface TrainResult {
  model: SlouchModel | null;
  /** Why no model was made, when it wasn't. */
  problem?: "too-few-frames" | "too-similar";
  /** Share of training frames classified correctly (0..1). */
  accuracy: number;
  /** The feature that separates upright from slouch the most, in noise-floor units. */
  strongest?: { feature: Feature; separation: number };
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Feature vector for one reading. A missing measurement counts as "same as upright". */
export function features(r: Relative): number[] {
  return [
    num(r.tiltDelta) ? Math.abs(r.tiltDelta) : 0,
    num(r.headPct) ? -r.headPct : 0, // positive = head lower
    num(r.closePct) ? r.closePct : 0,
    num(r.slumpRatio) ? r.slumpRatio : 0,
    num(r.hunchPct) ? -r.hunchPct : 0, // positive = ears sinking toward the shoulders
    num(r.fwdDelta) ? r.fwdDelta : 0,
  ];
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;

export const MIN_FRAMES = 8;
/** The recorded slouch must differ from upright by at least this many noise floors on some feature. */
const MIN_SEPARATION = 1.5;

export function train(upright: number[][], slouch: number[][], now = Date.now()): TrainResult {
  if (upright.length < MIN_FRAMES || slouch.length < MIN_FRAMES) return { model: null, problem: "too-few-frames", accuracy: 0 };
  const d = FEATURES.length;
  const all = [...upright, ...slouch];

  // How far apart are the two recordings, in noise floors? If not far, the user didn't really slouch.
  let strongest = { feature: FEATURES[0] as Feature, separation: 0 };
  for (let j = 0; j < d; j++) {
    const sep = Math.abs(mean(slouch.map((x) => x[j])) - mean(upright.map((x) => x[j]))) / FLOOR[FEATURES[j]];
    if (sep > strongest.separation) strongest = { feature: FEATURES[j], separation: sep };
  }
  if (strongest.separation < MIN_SEPARATION) return { model: null, problem: "too-similar", accuracy: 0, strongest };

  const center = Array.from({ length: d }, (_, j) => mean(all.map((x) => x[j])));
  const scale = Array.from({ length: d }, (_, j) => {
    const sd = Math.sqrt(mean(all.map((x) => (x[j] - center[j]) ** 2)));
    return Math.max(sd, FLOOR[FEATURES[j]]);
  });
  const norm = (x: number[]) => x.map((v, j) => (v - center[j]) / scale[j]);
  const X = all.map(norm);
  const y = [...upright.map(() => 0), ...slouch.map(() => 1)];
  // Equal say for both recordings even if one caught more frames.
  const sw = [...upright.map(() => 0.5 / upright.length), ...slouch.map(() => 0.5 / slouch.length)];

  // Batch gradient descent with L2. The data is tiny and nearly separable; L2 keeps the weights sensible.
  const w = new Array<number>(d).fill(0);
  let b = 0;
  const lr = 0.5, l2 = 0.02;
  for (let it = 0; it < 800; it++) {
    const gw = new Array<number>(d).fill(0);
    let gb = 0;
    for (let i = 0; i < X.length; i++) {
      const err = sigmoid(X[i].reduce((s, v, j) => s + v * w[j], b)) - y[i];
      for (let j = 0; j < d; j++) gw[j] += sw[i] * err * X[i][j];
      gb += sw[i] * err;
    }
    for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] + l2 * w[j]);
    b -= lr * gb;
  }

  const model: SlouchModel = { version: 1, center, scale, weights: w, bias: b, trainedAt: now };
  const correct = all.filter((x, i) => (predict(model, x).p >= 0.5 ? 1 : 0) === y[i]).length;
  return { model, accuracy: correct / all.length, strongest };
}

/** True if `m` looks like a usable model (guards against old or damaged saves). */
export function isModel(m: unknown): m is SlouchModel {
  const d = FEATURES.length;
  const arr = (a: unknown) => Array.isArray(a) && a.length === d && a.every(num);
  const o = m as SlouchModel | null;
  return !!o && o.version === 1 && arr(o.center) && arr(o.scale) && arr(o.weights) && num(o.bias) && o.scale.every((s) => s > 0);
}

/** Slouch probability for one feature vector, and the feature pushing hardest toward "slouch". */
export function predict(m: SlouchModel, x: number[]): { p: number; reason: Reason } {
  let z = m.bias;
  let top = 0, topC = -Infinity;
  for (let j = 0; j < x.length; j++) {
    const c = m.weights[j] * ((x[j] - m.center[j]) / m.scale[j]);
    z += c;
    if (c > topC) { topC = c; top = j; }
  }
  return { p: sigmoid(z), reason: REASON[FEATURES[top]] };
}

/** Slouch calls: enter at p ≥ 0.5; once off-track, stay off-track until p < 0.3 (hysteresis). */
export const P_ENTER = 0.5;
export const P_EXIT = 0.3;
