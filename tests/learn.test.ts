import { test } from "node:test";
import assert from "node:assert/strict";
import { features, isModel, predict, train } from "../src/core/learn.ts";
import { measure, measureHeadOnly, relative, relativeHeadOnly, type Baseline, type Landmark } from "../src/core/metrics.ts";
import { DriftFilter } from "../src/core/drift.ts";

const ASPECT = 4 / 3;

/** Same synthetic sitter as core.test.ts, plus a little per-frame jitter like a real webcam. */
function person({ headDrop = 0, slump = 0, earDrop = 0, fwd = 0, tiltDy = 0, jitter = 0, seed = 1 } = {}): Landmark[] {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * jitter;
  const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  lms[11] = { x: 0.65 + rnd(), y: 0.7 + tiltDy + slump + rnd(), z: 0, visibility: 0.99 };
  lms[12] = { x: 0.35 + rnd(), y: 0.7 + slump + rnd(), z: 0, visibility: 0.99 };
  lms[0] = { x: 0.5, y: 0.4 + headDrop + slump + rnd(), z: -0.1 - fwd, visibility: 0.99 };
  lms[7] = { x: 0.56, y: 0.38 + headDrop + slump + earDrop + rnd(), z: -0.05 - fwd + rnd(), visibility: 0.9 };
  lms[8] = { x: 0.44, y: 0.38 + headDrop + slump + earDrop + rnd(), z: -0.05 - fwd + rnd(), visibility: 0.9 };
  return lms;
}

const frames = (opts: Parameters<typeof person>[0], n = 30) =>
  Array.from({ length: n }, (_, i) => measure(person({ jitter: 0.004, ...opts, seed: i + 7 }), ASPECT)!);

const base: Baseline = { ...measure(person(), ASPECT)!, takenAt: 0 };
const feats = (poses: ReturnType<typeof frames>) => poses.map((p) => features(relative(p, base)));
const upright = feats(frames({}));

test("learn: a subtle personal slump that the fixed rules miss is learned and caught", () => {
  // Slump of 0.05 → ratio 0.125: under the fixed 0.2 rule, but clearly this person's slouch.
  const slouch = feats(frames({ slump: 0.05 }));
  const res = train(upright, slouch, 0);
  assert.ok(res.model, `problem: ${res.problem}`);
  assert.equal(res.strongest?.feature, "slump");
  assert.ok(res.accuracy > 0.95, `accuracy ${res.accuracy}`);

  const fresh = predict(res.model!, features(relative(measure(person({ slump: 0.05, seed: 999 }), ASPECT)!, base)));
  assert.ok(fresh.p > 0.8, `p ${fresh.p}`);
  assert.equal(fresh.reason, "slump");
  const up = predict(res.model!, features(relative(measure(person({ seed: 1234, jitter: 0.004 }), ASPECT)!, base)));
  assert.ok(up.p < 0.2, `upright p ${up.p}`);
});

test("learn: each slouch style maps to its own Hugo tip", () => {
  const cases = [
    [{ earDrop: 0.05 }, "hunch"],
    [{ fwd: 0.05 }, "forward"],
    [{ headDrop: 0.05 }, "drop|hunch"], // the whole head dropping lowers the ears too, so either tip fits
  ] as const;
  for (const [opts, reason] of cases) {
    const res = train(upright, feats(frames(opts)), 0);
    assert.ok(res.model, `${reason}: ${res.problem}`);
    const r = predict(res.model!, features(relative(measure(person({ ...opts, seed: 4242 }), ASPECT)!, base)));
    assert.ok(r.p > 0.8, `${reason} p ${r.p}`);
    assert.ok(reason.split("|").includes(r.reason), `${reason}: got ${r.reason}`);
  }
});

test("learn: an accidental small tilt difference between recordings isn't what it learns", () => {
  // Slouch recording happens to be 1° more tilted, but the real change is the slump.
  const slouch = feats(frames({ slump: 0.05, tiltDy: 0.007 }));
  const res = train(upright, slouch, 0);
  const tiltedButUpright = predict(res.model!, features(relative(measure(person({ tiltDy: 0.007, seed: 55 }), ASPECT)!, base)));
  assert.ok(tiltedButUpright.p < 0.5, `tilt alone shouldn't read as a slouch: p ${tiltedButUpright.p}`);
});

test("learn: a 'slouch' that looks like upright is rejected", () => {
  const res = train(upright, feats(frames({ slump: 0.004 })), 0);
  assert.equal(res.model, null);
  assert.equal(res.problem, "too-similar");
});

test("learn: too few frames is rejected", () => {
  assert.equal(train(upright.slice(0, 3), upright.slice(0, 3)).problem, "too-few-frames");
});

test("learn: head-only slouch frames (shoulders out of view) train and predict", () => {
  const lms = (slump: number, seed: number) => {
    const l = person({ slump, seed, jitter: 0.004 });
    l[11].visibility = 0.1;
    l[12].visibility = 0.1;
    return l;
  };
  const slouch = Array.from({ length: 30 }, (_, i) => features(relativeHeadOnly(measureHeadOnly(lms(0.12, i + 3))!, base)!));
  const res = train(upright, slouch, 0);
  assert.ok(res.model);
  assert.ok(predict(res.model!, features(relativeHeadOnly(measureHeadOnly(lms(0.12, 77))!, base)!)).p > 0.8);
});

test("learn: the model survives a JSON round trip; damaged models are refused", () => {
  const { model } = train(upright, feats(frames({ slump: 0.05 })), 0);
  const back = JSON.parse(JSON.stringify(model));
  assert.ok(isModel(back));
  assert.equal(isModel({ ...back, weights: [1, 2] }), false);
  assert.equal(isModel({ ...back, scale: back.scale.map(() => 0) }), false);
  assert.equal(isModel(null), false);
});

test("drift + model: the taught slouch reaches 'slouching' even though no fixed rule fires", () => {
  const { model } = train(upright, feats(frames({ slump: 0.05 })), 0);
  const taught: Baseline = { ...base, model: model! };
  const f = new DriftFilter({ graceMs: 2000, windowSize: 1 });
  const slouched = measure(person({ slump: 0.05 }), ASPECT)!;
  let r = f.update(slouched, taught, 0);
  assert.equal(r.status, "drifting");
  assert.deepEqual(r.reasons, ["slump"]);
  assert.ok(r.slouchP! > 0.5);
  r = f.update(slouched, taught, 2500);
  assert.equal(r.status, "slouching");

  // Without the model the same pose is fine by the fixed rules: this is the miss the model fixes.
  const g = new DriftFilter({ graceMs: 2000, windowSize: 1 });
  assert.equal(g.update(slouched, base, 0).status, "aligned");
});

test("drift + model: a damaged saved model is ignored, rules still work", () => {
  const broken = { ...base, model: { version: 1, weights: "x" } } as unknown as Baseline;
  const f = new DriftFilter({ graceMs: 0, windowSize: 1 });
  const r = f.update(measure(person(), ASPECT)!, broken, 0);
  assert.equal(r.status, "aligned");
  assert.equal(r.slouchP, undefined);
});
