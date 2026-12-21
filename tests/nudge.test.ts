import { test } from "node:test";
import assert from "node:assert/strict";
import { NudgePacer } from "../src/core/nudge.ts";

test("nudge: one bubble when a slouch starts, nothing while aligned or drifting", () => {
  const p = new NudgePacer();
  assert.equal(p.next("aligned", 0), null);
  assert.equal(p.next("drifting", 1000), null, "grace window stays quiet");
  assert.equal(p.next("slouching", 6000), "show");
  assert.equal(p.next("slouching", 6100), null);
  assert.equal(p.next("slouching", 30_000), null, "no nagging every frame");
});

test("nudge: a gentle reminder after a minute of slouching", () => {
  const p = new NudgePacer({ repeatMs: 60_000 });
  assert.equal(p.next("slouching", 0), "show");
  assert.equal(p.next("slouching", 59_999), null);
  assert.equal(p.next("slouching", 60_000), "show");
});

test("nudge: sitting back up sends a thank-you once", () => {
  const p = new NudgePacer();
  p.next("slouching", 0);
  assert.equal(p.next("aligned", 3000), "recover");
  assert.equal(p.next("aligned", 3100), null);
});

test("nudge: slouch, sit up, slouch again quickly waits out the minimum gap", () => {
  const p = new NudgePacer({ minGapMs: 20_000 });
  assert.equal(p.next("slouching", 0), "show");
  p.next("aligned", 2000);
  assert.equal(p.next("slouching", 8000), null);
  assert.equal(p.next("slouching", 20_000), "show");
});

test("nudge: losing the pose hides the bubble", () => {
  const p = new NudgePacer();
  p.next("slouching", 0);
  assert.equal(p.next("no-pose", 2000), "hide");
  assert.equal(p.next("no-pose", 2100), null);
});
