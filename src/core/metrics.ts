// Pure posture math. No DOM, no Chrome APIs.

import type { SlouchModel } from "./learn.ts";

export interface Landmark {
  x: number; // normalised 0..1 (image width)
  y: number; // normalised 0..1 (image height)
  z?: number; // MediaPipe depth, same scale as x; smaller = closer to the camera
  visibility?: number;
}

export const LM = { nose: 0, leftEar: 7, rightEar: 8, leftShoulder: 11, rightShoulder: 12 } as const;

/**
 * One frame's raw measurements, in camera space.
 * The optional fields were added after the first release. A baseline saved before then
 * doesn't have them, and a frame where the ears are hidden can't measure them.
 * Any check whose input is missing is skipped.
 */
export interface RawPose {
  tiltDeg: number; // shoulder-line angle from horizontal (+ = image-left shoulder lower)
  headRatio: number; // (shoulder mid y - head y) / shoulder width; bigger = head higher
  shoulderWidth: number; // in pixels relative to frame height (a proxy for distance to the screen)
  shoulderY?: number; // shoulder midpoint y, 0..1 of frame height; bigger = lower in the frame
  earRatio?: number; // (shoulder mid y - ear mid y) / shoulder width; smaller = ears sinking toward shoulders
  fwdRatio?: number; // (shoulder mid z - ear mid z) / shoulder width; bigger = head further in front of the shoulders
  headY?: number; // head point y, 0..1 of frame height; used when a slump pushes the shoulders out of the frame
}

export interface Baseline extends RawPose {
  takenAt: number;
  /** "Teach Hugo your slouch": a model fitted to this person's slouch, relative to this baseline. */
  model?: SlouchModel;
}

/** Measurements relative to the user's baseline. */
export interface Relative {
  tiltDeg: number; // absolute shoulder tilt now (shown live)
  tiltDelta: number; // tilt change from baseline, degrees
  headPct: number; // head height change from baseline, % (negative = dropped)
  closePct: number; // shoulder width change, % (positive = leaning toward the screen)
  /** Shoulders' downward move since baseline, in baseline shoulder widths (positive = sank lower). */
  slumpRatio?: number;
  /** Ear-to-shoulder height change from baseline, % (negative = compressed / hunched). */
  hunchPct?: number;
  /** Head's forward move relative to the shoulders since baseline, in shoulder widths (positive = forward). */
  fwdDelta?: number;
  /** True when the shoulders are out of view and only the head is being watched. */
  headOnly?: boolean;
}

export type Reason = "tilt" | "drop" | "close" | "slump" | "hunch" | "forward";

export interface Thresholds {
  tiltDeg: number;
  headDropPct: number;
  closePct: number;
  slumpRatio: number; // shoulder drop, in baseline shoulder widths
  hunchPct: number; // ear-to-shoulder height loss, %
  fwdRatio: number; // head forward of the shoulders, in shoulder widths
}

// The three newer values are first guesses and need a live webcam test (see docs/phases.md, Phase 4).
// While already drifting or slouching, rules are checked at HYSTERESIS × these values, so a slouch hovering right at
// the line doesn't flicker back to "aligned" and restart the grace window.
export const DEFAULT_THRESHOLDS: Thresholds = {
  tiltDeg: 7,
  headDropPct: 12,
  closePct: 18,
  slumpRatio: 0.2,
  hunchPct: 15,
  fwdRatio: 0.25,
};

export const HYSTERESIS = 0.7;

/** Every threshold scaled by `f` (used for hysteresis). */
export function scaled(t: Thresholds, f: number): Thresholds {
  const th = { ...DEFAULT_THRESHOLDS, ...t };
  return {
    tiltDeg: th.tiltDeg * f,
    headDropPct: th.headDropPct * f,
    closePct: th.closePct * f,
    slumpRatio: th.slumpRatio * f,
    hunchPct: th.hunchPct * f,
    fwdRatio: th.fwdRatio * f,
  };
}

const MIN_VIS = 0.5;
const visible = (l: Landmark | undefined): l is Landmark => !!l && (l.visibility ?? 1) >= MIN_VIS;
/** True for a real number. Guards against undefined/null/NaN coming from older or damaged saves. */
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Raw measurements from one frame. Returns null if the shoulders or head aren't visible.
 * `aspect` = frame width / height, because x and y are normalised separately.
 */
export function measure(lms: Landmark[] | undefined, aspect: number): RawPose | null {
  if (!lms) return null;
  const ls = lms[LM.leftShoulder], rs = lms[LM.rightShoulder];
  if (!visible(ls) || !visible(rs)) return null;

  // Nose is the steadiest head point; fall back to the ears so a flickering ear doesn't jolt the average.
  const nose = lms[LM.nose];
  const le = lms[LM.leftEar], re = lms[LM.rightEar];
  const ears = [le, re].filter(visible);
  let headY: number;
  if (visible(nose)) headY = nose.y;
  else if (ears.length) headY = ears.reduce((s, l) => s + l.y, 0) / ears.length;
  else return null;

  const dx = (ls.x - rs.x) * aspect;
  const dy = ls.y - rs.y;
  const width = Math.hypot(dx, dy);
  if (width < 0.05) return null;

  let tilt = (Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI;
  if (dx < 0) tilt = -tilt; // keep the sign stable whichever way the person faces

  const midY = (ls.y + rs.y) / 2;
  const pose: RawPose = { tiltDeg: tilt, headRatio: (midY - headY) / width, shoulderWidth: width, shoulderY: midY, headY };

  // Ear height tracks the upper back and neck rather than the chin, so it is measured apart from the nose.
  if (ears.length) {
    const earY = ears.reduce((s, l) => s + l.y, 0) / ears.length;
    pose.earRatio = (midY - earY) / width;
  }

  // Forward head: both ears are needed, because one ear's depth on its own shifts when the head turns.
  // z uses the same scale as x (frame width), so `* aspect` puts it in the same units as `width`.
  if (visible(le) && visible(re) && num(le.z) && num(re.z) && num(ls.z) && num(rs.z)) {
    const earZ = (le.z + re.z) / 2;
    const shZ = (ls.z + rs.z) / 2;
    pose.fwdRatio = ((shZ - earZ) * aspect) / width;
  }
  return pose;
}

/**
 * Head height in the frame when the shoulders can't be seen. Sliding down in the chair at a laptop often pushes the
 * shoulders below the bottom edge. The head is then the only clue left, and a big drop means a slump.
 */
export function measureHeadOnly(lms: Landmark[] | undefined): number | null {
  if (!lms) return null;
  const nose = lms[LM.nose];
  if (visible(nose)) return nose.y;
  const ears = [lms[LM.leftEar], lms[LM.rightEar]].filter(visible);
  return ears.length ? ears.reduce((s, l) => s + l.y, 0) / ears.length : null;
}

/** Relative reading from the head alone. Null if the baseline is too old to have a head height. */
export function relativeHeadOnly(headY: number, base: RawPose | null): Relative | null {
  if (!base || !num(base.headY) || !(base.shoulderWidth > 0)) return null;
  return {
    tiltDeg: 0,
    tiltDelta: 0,
    headPct: 0,
    closePct: 0,
    slumpRatio: (headY - base.headY) / base.shoulderWidth,
    headOnly: true,
  };
}

const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Combine an optional field over the samples that have it; undefined if none do. */
function combine(samples: RawPose[], key: "shoulderY" | "earRatio" | "fwdRatio" | "headY", f: (xs: number[]) => number) {
  const xs = samples.map((p) => p[key]).filter(num);
  return xs.length ? f(xs) : undefined;
}

/**
 * Average a set of frames (a baseline scan, or the drift filter's rolling window).
 * Depth (z) is much noisier than x/y, so it uses the median: a single bad frame can't move it.
 */
export function averagePose(samples: RawPose[]): RawPose | null {
  if (samples.length === 0) return null;
  const out: RawPose = {
    tiltDeg: mean(samples.map((p) => p.tiltDeg)),
    headRatio: mean(samples.map((p) => p.headRatio)),
    shoulderWidth: mean(samples.map((p) => p.shoulderWidth)),
  };
  const shoulderY = combine(samples, "shoulderY", mean);
  const earRatio = combine(samples, "earRatio", mean);
  const fwdRatio = combine(samples, "fwdRatio", median);
  const headY = combine(samples, "headY", mean);
  if (headY !== undefined) out.headY = headY;
  if (shoulderY !== undefined) out.shoulderY = shoulderY;
  if (earRatio !== undefined) out.earRatio = earRatio;
  if (fwdRatio !== undefined) out.fwdRatio = fwdRatio;
  return out;
}

export function relative(p: RawPose, base: RawPose | null): Relative {
  if (!base) return { tiltDeg: p.tiltDeg, tiltDelta: 0, headPct: 0, closePct: 0 };
  const r: Relative = {
    tiltDeg: p.tiltDeg,
    tiltDelta: p.tiltDeg - base.tiltDeg,
    headPct: base.headRatio !== 0 ? ((p.headRatio - base.headRatio) / Math.abs(base.headRatio)) * 100 : 0,
    closePct: ((p.shoulderWidth - base.shoulderWidth) / base.shoulderWidth) * 100,
  };
  // Newer checks: only when both the baseline and this frame have the value.
  if (num(p.shoulderY) && num(base.shoulderY) && base.shoulderWidth > 0) {
    r.slumpRatio = (p.shoulderY - base.shoulderY) / base.shoulderWidth;
  }
  if (num(p.earRatio) && num(base.earRatio) && base.earRatio !== 0) {
    r.hunchPct = ((p.earRatio - base.earRatio) / Math.abs(base.earRatio)) * 100;
  }
  if (num(p.fwdRatio) && num(base.fwdRatio)) {
    r.fwdDelta = p.fwdRatio - base.fwdRatio;
  }
  return r;
}

/** Which rules the posture breaks right now (empty = aligned). Checks without data are skipped. */
export function reasons(r: Relative, t: Thresholds = DEFAULT_THRESHOLDS): Reason[] {
  const th = { ...DEFAULT_THRESHOLDS, ...t }; // a partial or older thresholds object still works
  const out: Reason[] = [];
  if (-r.headPct >= th.headDropPct) out.push("drop");
  if (Math.abs(r.tiltDelta) >= th.tiltDeg) out.push("tilt");
  if (r.closePct >= th.closePct) out.push("close");
  if (num(r.slumpRatio) && r.slumpRatio >= th.slumpRatio) out.push("slump");
  if (num(r.hunchPct) && -r.hunchPct >= th.hunchPct) out.push("hunch");
  if (num(r.fwdDelta) && r.fwdDelta >= th.fwdRatio) out.push("forward");
  return out;
}
