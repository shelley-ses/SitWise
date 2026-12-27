import { test } from "node:test";
import assert from "node:assert/strict";
import { awardBadges, BADGES } from "../src/core/badges.ts";
import { autoPose, DEMO_ASPECT, demoBaseline, demoLandmarks, demoState, glide, leanMs, type DemoBody, type DemoPose } from "../src/core/demo.ts";
import { DriftFilter, type Status } from "../src/core/drift.ts";
import { act, RESET_MS, resetRunning } from "../src/core/economy.ts";
import { features, train } from "../src/core/learn.ts";
import { measure, relative } from "../src/core/metrics.ts";
import { applyAdd, BADGE_IDS, defaultState, PLANT_IDS, todayStats, withDefaults, type AppState } from "../src/core/state.ts";

const NOW = 1_800_000_000_000;
const DAY = "2026-12-22";
const ids = (s: AppState) => awardBadges(s, NOW).events.map((e) => (e.type === "badge" ? e.badge : e.type));

test("badges: there are 10, one per id, and a new user has none", () => {
  assert.deepEqual(BADGES.map((b) => b.id), [...BADGE_IDS]);
  assert.equal(BADGES.length, 10);
  assert.deepEqual(ids(defaultState()), []);
});

test("badges: each is paid once, and stays earned", () => {
  const s = { ...defaultState(), stats: { alignedMs: 31 * 60_000, trackedMs: 40 * 60_000, filtered: 0, focusMin: 0 } };
  const o = awardBadges(s, NOW);
  assert.deepEqual(Object.keys(o.state.badges), ["spark", "flow"]);
  assert.equal(o.state.acorns, 15);
  assert.deepEqual(awardBadges(o.state, NOW).events, []);
});

test("badges: plants, resets, streak and a steady sprint all count; all 10 can be earned", () => {
  const s = defaultState();
  const grown = (n: number) => ({ ...s, plants: { ...s.plants, ...Object.fromEntries(PLANT_IDS.slice(0, n).map((id) => [id, { unlocked: true, growth: 100, completedAt: NOW }])) } });
  assert.deepEqual(ids(grown(1)), ["bloom"]);
  assert.deepEqual(ids(grown(3)), ["bloom", "thumb"]);
  assert.deepEqual(ids(grown(8)), ["bloom", "thumb", "star"]);
  assert.deepEqual(ids({ ...s, deskReset: { startedAt: null, done: 3 } }), ["resetter"]);
  assert.deepEqual(ids({ ...s, streak: { ...s.streak, best: 3 } }), ["habit"]);
  const last = { label: "Work", minutes: 15, alignedPct: 0.85, drops: 2, acorns: 8, at: NOW };
  assert.deepEqual(ids({ ...s, sprint: { ...s.sprint, last } }), ["steady"]);
  assert.deepEqual(ids({ ...s, sprint: { ...s.sprint, last: { ...last, alignedPct: null } } }), []);
});

test("desk reset: pays only after the full 30 seconds, and only once", () => {
  let s = act(defaultState(), { type: "reset:start" }, NOW, DAY).state;
  assert.equal(resetRunning(s, NOW + 1000), true);
  assert.equal(act(s, { type: "reset:finish" }, NOW + 10_000, DAY).events[0].type, "denied");
  s = act(s, { type: "reset:finish" }, NOW + RESET_MS, DAY).state;
  assert.deepEqual([s.drops, s.acorns, s.deskReset.done], [1, 5, 1]);
  assert.equal(resetRunning(s, NOW + RESET_MS), false);
  assert.equal(act(s, { type: "reset:finish" }, NOW + RESET_MS * 2, DAY).events[0].type, "denied");
  const left = act(defaultState(), { type: "reset:start" }, NOW, DAY).state; // panel closed halfway through
  assert.equal(resetRunning(left, NOW + 60_000), false);
});

test("comfort: check-ins are kept, up to 60", () => {
  let s = defaultState();
  for (let i = 0; i < 65; i++) s = act(s, { type: "comfort", feel: "okay" }, NOW + i, DAY).state;
  assert.equal(s.comfort.length, 60);
  assert.equal(s.comfort.at(-1)!.at, NOW + 64);
});

test("stats: today starts from zero on a new day while all-time keeps counting", () => {
  let s = applyAdd(defaultState(), { stats: { alignedMs: 5000 } }, "2026-12-21");
  s = applyAdd(s, { stats: { alignedMs: 1000 } }, DAY);
  assert.equal(s.stats.alignedMs, 6000);
  assert.equal(todayStats(s, DAY).alignedMs, 1000);
  assert.equal(todayStats(s, "2026-12-23").alignedMs, 0);
});

test("state: saves from before Phase 3 get badges, comfort, desk reset and today", () => {
  const { badges, comfort, deskReset, today, ...old } = defaultState();
  const s = withDefaults(old as AppState);
  assert.deepEqual([s.badges, s.comfort, s.deskReset, s.today], [badges, comfort, deskReset, today]);
});

/** Plays a pose script through the real pipeline, as the engine does. */
function play(ms: number, graceMs: number, poseAt: (t: number) => Exclude<DemoPose, "auto">) {
  const base = demoBaseline(NOW);
  const drift = new DriftFilter({ graceMs });
  let body: DemoBody = { slouch: 0, lean: 0 };
  const seen: Status[] = [];
  let filtered = 0;
  for (let t = 0; t < ms; t += 66) {
    body = glide(body, poseAt(t), 66);
    const r = drift.update(measure(demoLandmarks(body, t), DEMO_ASPECT), base, t);
    if (seen.at(-1) !== r.status) seen.push(r.status);
    if (r.filteredLean) filtered++;
  }
  return { seen, filtered };
}

for (const graceSec of [1, 5, 15]) {
  test(`demo: Auto shows a filtered lean, a slouch and a recovery (grace ${graceSec}s)`, () => {
    const graceMs = graceSec * 1000;
    const loop = 12_000 + leanMs(graceMs) + 10_000 + graceMs + 7000;
    const { seen, filtered } = play(loop + 4000, graceMs, (t) => autoPose(t, graceMs));
    assert.deepEqual(seen, ["aligned", "drifting", "aligned", "drifting", "slouching", "aligned"]);
    assert.equal(filtered, 1);
  });
}

test("demo: sitting upright never drifts, even with the wobble", () => {
  assert.deepEqual(play(60_000, 5000, () => "upright").seen, ["aligned"]);
});

test("demo: calibrating works, and Hugo can learn the simulated slouch", () => {
  const base = demoBaseline(NOW);
  const frames = (b: DemoBody, n: number) => Array.from({ length: n }, (_, i) => features(relative(measure(demoLandmarks(b, i * 66), DEMO_ASPECT)!, base)));
  assert.ok(train(frames({ slouch: 0, lean: 0 }, 30), frames({ slouch: 1, lean: 0 }, 45)).model);
});

test("demo: its garden is its own, keeps your preferences, and has rewards close at hand", () => {
  const mine = { ...defaultState().settings, graceSec: 9 };
  let s = demoState(mine, NOW, DAY);
  assert.equal(s.settings.demoMode, true);
  assert.equal(s.settings.graceSec, 9);
  assert.equal(mine.demoMode, false);
  s = act(act(s, { type: "water" }, NOW, DAY).state, { type: "water" }, NOW, DAY).state;
  assert.notEqual(s.plants.sunny.completedAt, null, "two waterings to the first bloom");
  s = act(s, { type: "checkin" }, NOW, DAY).state;
  assert.ok(ids(s).includes("habit"), "one check-in to Check-In Habit");
});
