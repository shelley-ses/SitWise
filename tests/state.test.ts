import { test } from "node:test";
import assert from "node:assert/strict";
import { applyAdd, applyPatch, defaultState, withDefaults, type AppState } from "../src/core/state.ts";

const DAY = "2026-12-22";

test("state: a settings patch merges key by key and leaves the rest alone", () => {
  const s = defaultState();
  const next = applyPatch(s, { settings: { graceSec: 9 } });
  assert.equal(next.settings.graceSec, 9);
  assert.equal(next.settings.mirror, s.settings.mirror);
  assert.equal(s.settings.graceSec, 5, "the original isn't mutated");
});

test("state: baseline can be set and cleared; an omitted baseline is kept", () => {
  const base = { tiltDeg: 0, headRatio: 0.7, shoulderWidth: 0.4, takenAt: 1 };
  const withBase = applyPatch(defaultState(), { baseline: base });
  assert.deepEqual(withBase.baseline, base);
  assert.deepEqual(applyPatch(withBase, { settings: { mirror: false } }).baseline, base);
  assert.equal(applyPatch(withBase, { baseline: null }).baseline, null);
});

test("state: counter additions from the engine and the panel both land", () => {
  let s = defaultState();
  s = applyAdd(s, { stats: { trackedMs: 3000, alignedMs: 2500, filtered: 1 } }, DAY); // engine
  s = applyAdd(s, { drops: 5 }, DAY); // panel (Phase 2)
  s = applyAdd(s, { stats: { trackedMs: 1000 } }, DAY);
  assert.equal(s.stats.trackedMs, 4000);
  assert.equal(s.stats.alignedMs, 2500);
  assert.equal(s.stats.filtered, 1);
  assert.equal(s.drops, 5);
});

test("state: bad numbers in an addition are ignored", () => {
  const s = applyAdd(defaultState(), { stats: { trackedMs: NaN }, drops: Infinity }, DAY);
  assert.equal(s.stats.trackedMs, 0);
  assert.equal(s.drops, 0);
});

test("state: old saves get the new pageNudges setting", () => {
  const old = { ...defaultState(), settings: { graceSec: 7, chimes: false, mirror: true, showLandmarks: true, demoMode: false } };
  const s = withDefaults(old as unknown as Partial<AppState>);
  assert.equal(s.settings.pageNudges, true);
  assert.equal(s.settings.graceSec, 7);
});
