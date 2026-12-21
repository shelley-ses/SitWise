import { test } from "node:test";
import assert from "node:assert/strict";
import { averagePose, measure, relative, reasons, type Baseline, type Landmark } from "../src/core/metrics.ts";
import { DriftFilter } from "../src/core/drift.ts";

/** Build a 33-landmark array with a person sitting at the given offsets. */
// slump: the whole upper body slides down the frame together (chair slide).
// earDrop: the ears sink toward the shoulders while the nose stays level (upper-back hunch).
// fwd: the head moves toward the camera relative to the shoulders (forward head), in z units.
function person({ headDrop = 0, tiltDy = 0, scale = 1, slump = 0, earDrop = 0, fwd = 0 } = {}): Landmark[] {
  const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const w = 0.15 * scale;
  lms[11] = { x: 0.5 + w, y: 0.7 + tiltDy + slump, z: 0, visibility: 0.99 }; // left shoulder
  lms[12] = { x: 0.5 - w, y: 0.7 + slump, z: 0, visibility: 0.99 }; // right shoulder
  lms[0] = { x: 0.5, y: 0.4 + headDrop + slump, z: -0.1 - fwd, visibility: 0.99 }; // nose
  lms[7] = { x: 0.56, y: 0.38 + headDrop + slump + earDrop, z: -0.05 - fwd, visibility: 0.9 };
  lms[8] = { x: 0.44, y: 0.38 + headDrop + slump + earDrop, z: -0.05 - fwd, visibility: 0.9 };
  return lms;
}
const ASPECT = 4 / 3;
const base = { ...measure(person(), ASPECT)!, takenAt: 0 };

test("upright pose matches its own baseline", () => {
  const r = relative(measure(person(), ASPECT)!, base);
  assert.ok(Math.abs(r.tiltDelta) < 1e-9);
  assert.ok(Math.abs(r.headPct) < 1e-9);
  assert.deepEqual(reasons(r), []);
});

test("head drop is negative head % and flagged", () => {
  const r = relative(measure(person({ headDrop: 0.08 }), ASPECT)!, base);
  assert.ok(r.headPct < -12, `headPct ${r.headPct}`);
  assert.ok(reasons(r).includes("drop"));
});

test("shoulder tilt is flagged", () => {
  const r = relative(measure(person({ tiltDy: 0.06 }), ASPECT)!, base);
  assert.ok(Math.abs(r.tiltDelta) > 7, `tilt ${r.tiltDelta}`);
  assert.ok(reasons(r).includes("tilt"));
});

test("leaning toward the screen is flagged", () => {
  const r = relative(measure(person({ scale: 1.3 }), ASPECT)!, base);
  assert.ok(reasons(r).includes("close"));
});

test("hidden shoulders give no measurement", () => {
  const lms = person();
  lms[11].visibility = 0.1;
  assert.equal(measure(lms, ASPECT), null);
});

test("drift filter: brief lean is filtered, long slouch becomes slouching", () => {
  const f = new DriftFilter({ graceMs: 5000, windowSize: 1 });
  const up = measure(person(), ASPECT)!;
  const down = measure(person({ headDrop: 0.1 }), ASPECT)!;

  assert.equal(f.update(up, base, 0).status, "aligned");
  assert.equal(f.update(down, base, 100).status, "drifting");
  assert.equal(f.update(down, base, 3000).status, "drifting");
  const back = f.update(up, base, 3500);
  assert.equal(back.status, "aligned");
  assert.equal(back.filteredLean, true);

  f.update(down, base, 4000);
  assert.equal(f.update(down, base, 8999).status, "drifting");
  assert.equal(f.update(down, base, 9000).status, "slouching");
  const rec = f.update(up, base, 9500);
  assert.equal(rec.status, "aligned");
  assert.equal(rec.filteredLean, false, "a real slouch is not a filtered lean");
});

test("drift filter: short tracking dropout keeps state, long one means no pose", () => {
  const f = new DriftFilter({ graceMs: 5000, windowSize: 1, noPoseAfterMs: 1500 });
  const up = measure(person(), ASPECT)!;
  f.update(up, base, 0);
  assert.equal(f.update(null, base, 500).status, "aligned");
  assert.equal(f.update(null, base, 2000).status, "no-pose");
});

test("drift filter: no baseline means uncalibrated", () => {
  const f = new DriftFilter({ graceMs: 5000 });
  assert.equal(f.update(measure(person(), ASPECT)!, null, 0).status, "uncalibrated");
});

// ---------- Torso and upper-back checks ----------

test("chair slide: shoulders and head sinking together is flagged as slump only", () => {
  const r = relative(measure(person({ slump: 0.1 }), ASPECT)!, base);
  assert.ok(Math.abs(r.headPct) < 1e-9, "head stays the same height above the shoulders");
  assert.ok(r.slumpRatio! >= 0.2, `slumpRatio ${r.slumpRatio}`);
  assert.deepEqual(reasons(r), ["slump"]);
});

test("small shoulder shift stays under the slump threshold", () => {
  const r = relative(measure(person({ slump: 0.03 }), ASPECT)!, base);
  assert.deepEqual(reasons(r), []);
});

test("upper-back hunch: ears sink toward shoulders with a level chin", () => {
  const r = relative(measure(person({ earDrop: 0.06 }), ASPECT)!, base);
  assert.ok(Math.abs(r.headPct) < 1e-9, "nose height unchanged");
  assert.ok(r.hunchPct! <= -15, `hunchPct ${r.hunchPct}`);
  assert.deepEqual(reasons(r), ["hunch"]);
});

test("forward head: ears moving ahead of the shoulders in z is flagged", () => {
  const r = relative(measure(person({ fwd: 0.1 }), ASPECT)!, base);
  assert.ok(r.fwdDelta! >= 0.25, `fwdDelta ${r.fwdDelta}`);
  assert.deepEqual(reasons(r), ["forward"]);
});

test("forward head needs both ears and z; otherwise the check is skipped", () => {
  const oneEar = person({ fwd: 0.1 });
  oneEar[8].visibility = 0.1;
  const p1 = measure(oneEar, ASPECT)!;
  assert.equal(p1.fwdRatio, undefined);
  assert.ok(p1.earRatio !== undefined, "one ear is still enough for ear height");

  const noZ = person({ fwd: 0.1 });
  delete noZ[7].z;
  assert.equal(measure(noZ, ASPECT)!.fwdRatio, undefined);
  assert.ok(!reasons(relative(measure(noZ, ASPECT)!, base)).includes("forward"));
});

test("hidden ears: still measures from the nose, ear checks skipped", () => {
  const lms = person({ earDrop: 0.06 });
  lms[7].visibility = 0.1;
  lms[8].visibility = 0.1;
  const p = measure(lms, ASPECT)!;
  assert.equal(p.earRatio, undefined);
  const r = relative(p, base);
  assert.equal(r.hunchPct, undefined);
  assert.deepEqual(reasons(r), []);
});

test("depth uses the median, so one jittery z frame can't move it", () => {
  const frames = [...Array.from({ length: 7 }, () => measure(person(), ASPECT)!), measure(person({ fwd: 1 }), ASPECT)!];
  const avg = averagePose(frames)!;
  assert.ok(Math.abs(avg.fwdRatio! - base.fwdRatio!) < 1e-9);
});

test("drift filter: a z spike stays aligned, sustained forward head becomes slouching", () => {
  const f = new DriftFilter({ graceMs: 5000, windowSize: 8 });
  const up = measure(person(), ASPECT)!;
  const spike = measure(person({ fwd: 1 }), ASPECT)!;
  for (let t = 0; t < 700; t += 100) assert.equal(f.update(up, base, t).status, "aligned");
  assert.equal(f.update(spike, base, 700).status, "aligned", "one noisy depth frame is ignored");

  const fwd = measure(person({ fwd: 0.1 }), ASPECT)!;
  let last = f.update(fwd, base, 800);
  for (let t = 900; t <= 7000; t += 100) last = f.update(fwd, base, t);
  assert.equal(last.status, "slouching");
  assert.ok(last.reasons.includes("forward"));
});

// ---------- Older saved baselines ----------

/** A baseline as saved before shoulderY / earRatio / fwdRatio / headY existed. */
const oldBase: Baseline = (() => {
  const { shoulderY: _a, earRatio: _b, fwdRatio: _c, headY: _d, ...rest } = base;
  return JSON.parse(JSON.stringify(rest)) as Baseline;
})();

test("old baseline: new checks are skipped, old checks still work", () => {
  const bad = measure(person({ slump: 0.1, earDrop: 0.06, fwd: 0.1 }), ASPECT)!;
  const r = relative(bad, oldBase);
  assert.equal(r.slumpRatio, undefined);
  assert.equal(r.hunchPct, undefined);
  assert.equal(r.fwdDelta, undefined);
  assert.deepEqual(reasons(r), []);
  assert.ok(reasons(relative(measure(person({ headDrop: 0.08 }), ASPECT)!, oldBase)).includes("drop"));
});

test("old baseline: drift filter runs without crashing", () => {
  const f = new DriftFilter({ graceMs: 0, windowSize: 1 });
  assert.equal(f.update(measure(person({ slump: 0.1 }), ASPECT)!, oldBase, 0).status, "aligned");
});

test("damaged baseline fields (null / NaN after a JSON round trip) are skipped", () => {
  const damaged = JSON.parse(JSON.stringify({ ...base, shoulderY: null, earRatio: NaN, fwdRatio: "x" })) as Baseline;
  const r = relative(measure(person({ slump: 0.1, earDrop: 0.06, fwd: 0.1 }), ASPECT)!, damaged);
  assert.deepEqual(reasons(r), []);
});

test("an older thresholds object without the new keys still works", () => {
  const legacy = { tiltDeg: 7, headDropPct: 12, closePct: 18 } as Parameters<typeof reasons>[1];
  const r = relative(measure(person({ slump: 0.1 }), ASPECT)!, base);
  assert.deepEqual(reasons(r, legacy), ["slump"]);
});

// ---------- Laptop slump: shoulders leave the frame ----------

import { measureHeadOnly } from "../src/core/metrics.ts";

/** Shoulders pushed below the bottom edge (MediaPipe marks them barely visible); head still in view. */
function shouldersOutOfFrame(slump: number): Landmark[] {
  const lms = person({ slump });
  lms[11].visibility = 0.1;
  lms[12].visibility = 0.1;
  return lms;
}

test("shoulders out of frame + head well below baseline becomes a slump, not 'no pose'", () => {
  const f = new DriftFilter({ graceMs: 2000, windowSize: 1 });
  const lms = shouldersOutOfFrame(0.15);
  assert.equal(measure(lms, ASPECT), null);
  const headY = measureHeadOnly(lms)!;
  let r = f.update(null, base, 0, headY);
  assert.equal(r.status, "drifting");
  assert.ok(r.rel?.headOnly);
  assert.deepEqual(r.reasons, ["slump"]);
  for (let t = 500; t <= 3000; t += 500) r = f.update(null, base, t, measureHeadOnly(shouldersOutOfFrame(0.15)));
  assert.equal(r.status, "slouching", "never falls to no-pose while the head is visible");
});

test("shoulders out of frame but head at its usual height stays aligned", () => {
  const f = new DriftFilter({ graceMs: 2000, windowSize: 1 });
  assert.equal(f.update(null, base, 0, measureHeadOnly(shouldersOutOfFrame(0.02))).status, "aligned");
});

test("head-only path is skipped for a baseline without head height (old save)", () => {
  const f = new DriftFilter({ graceMs: 0, windowSize: 1, noPoseAfterMs: 1500 });
  f.update(null, oldBase, 0, measureHeadOnly(shouldersOutOfFrame(0.2)));
  assert.equal(f.update(null, oldBase, 2000, measureHeadOnly(shouldersOutOfFrame(0.2))).status, "no-pose");
});

// ---------- Hysteresis ----------

test("a slouch hovering just around the threshold still completes the grace window", () => {
  const f = new DriftFilter({ graceMs: 3000, windowSize: 1 });
  // Slump ratios alternate 0.21 (over 0.2) and 0.17 (under 0.2, but over the 0.14 hysteresis line).
  const over = measure(person({ slump: 0.084 }), ASPECT)!;
  const near = measure(person({ slump: 0.068 }), ASPECT)!;
  assert.equal(f.update(over, base, 0).status, "drifting");
  let r = f.update(near, base, 500);
  assert.equal(r.status, "drifting", "dipping just under the line doesn't reset the grace window");
  for (let t = 1000; t <= 3500; t += 500) r = f.update(t % 1000 ? near : over, base, t);
  assert.equal(r.status, "slouching");
});

test("a clear recovery still counts as aligned", () => {
  const f = new DriftFilter({ graceMs: 3000, windowSize: 1 });
  f.update(measure(person({ slump: 0.1 }), ASPECT)!, base, 0);
  const back = f.update(measure(person({ slump: 0.02 }), ASPECT)!, base, 500);
  assert.equal(back.status, "aligned");
  assert.equal(back.filteredLean, true);
});
