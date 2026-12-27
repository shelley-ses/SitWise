import { test } from "node:test";
import assert from "node:assert/strict";
import {
  act,
  advanceFlow,
  DAILY_HARVEST,
  DECOR,
  DROP_EVERY_MS,
  dayKey,
  daysBefore,
  earnFromAligned,
  FLOW_FIRST_MS,
  FLOW_STEP_MS,
  gardenTier,
  levelOf,
  masteryLabel,
  MIST_ACORNS,
  MIST_COST,
  PLANTS,
  plantBlooms,
  plantStage,
  QUESTS,
  rebloomReward,
  settleSprint,
  SKIES,
  sprintRewards,
  streakNow,
  syncQuests,
  xpToNext,
} from "../src/core/economy.ts";
import { applyAdd, defaultState, withDefaults, type AppState } from "../src/core/state.ts";

const NOW = 1_800_000_000_000;
const TODAY = "2026-12-21";
const types = (o: { events: { type: string }[] }) => o.events.map((e) => e.type);

test("economy: aligned time turns into Drops, and the remainder carries over", () => {
  let o = earnFromAligned(defaultState(), DROP_EVERY_MS * 2.5);
  assert.equal(o.state.drops, 2);
  assert.deepEqual(o.events, [{ type: "drops-earned", n: 2 }]);
  o = earnFromAligned(o.state, DROP_EVERY_MS * 0.5);
  assert.equal(o.state.drops, 3);
  assert.equal(o.state.dropProgressMs, 0);
  assert.equal(earnFromAligned(o.state, 0).state, o.state, "no time, no change");
});

test("economy: watering needs a Drop and grows only the active plant", () => {
  const s = defaultState();
  assert.deepEqual(types(act(s, { type: "water" }, NOW, TODAY)), ["denied"]);
  const o = act({ ...s, drops: 2 }, { type: "water" }, NOW, TODAY);
  assert.equal(o.state.drops, 1);
  assert.equal(o.state.plants.sunny.growth, 100 / PLANTS.sunny.waters);
  assert.equal(o.state.plants.succulent.growth, 0);
  assert.equal(o.state.xp, 5);
});

test("economy: a fully watered plant is crowned, pays Acorns and can't be watered again", () => {
  let s: AppState = { ...defaultState(), drops: 50 };
  const seen: string[] = [];
  for (let i = 0; i < PLANTS.sunny.waters; i++) {
    const o = act(s, { type: "water" }, NOW, TODAY);
    seen.push(...types(o));
    s = o.state;
  }
  assert.equal(s.plants.sunny.growth, 100);
  assert.equal(s.plants.sunny.completedAt, NOW);
  assert.ok(seen.includes("plant-grown"));
  assert.ok(s.acorns >= PLANTS.sunny.reward);
  assert.equal(s.activePlant, "sunny", "nothing else is unlocked yet");
  assert.deepEqual(act(s, { type: "water" }, NOW, TODAY).events, [{ type: "denied", reason: "plant-grown" }]);
});

test("economy: unlocking costs Acorns and moves on from a finished plant", () => {
  const s = defaultState();
  assert.deepEqual(act(s, { type: "unlock", plant: "succulent" }, NOW, TODAY).events, [{ type: "denied", reason: "need-acorns" }]);
  const done = { ...s, acorns: 20, plants: { ...s.plants, sunny: { unlocked: true, growth: 100, completedAt: NOW } } };
  const o = act(done, { type: "unlock", plant: "succulent" }, NOW, TODAY);
  assert.equal(o.state.acorns, 20 - PLANTS.succulent.cost);
  assert.equal(o.state.plants.succulent.unlocked, true);
  assert.equal(o.state.activePlant, "succulent");
  assert.deepEqual(types(act(s, { type: "select", plant: "cactus" }, NOW, TODAY)), ["denied"]);
});

test("economy: levels need a bit more XP each time, and a level-up pays Acorns", () => {
  assert.deepEqual(levelOf(0), { level: 1, into: 0, need: xpToNext(1) });
  assert.equal(levelOf(xpToNext(1)).level, 2);
  assert.equal(levelOf(xpToNext(1) + xpToNext(2) - 1).level, 2);
  const s = { ...defaultState(), drops: 1, xp: xpToNext(1) - 1 };
  const o = act(s, { type: "water" }, NOW, TODAY);
  assert.ok(o.events.some((e) => e.type === "level-up" && e.level === 2));
  assert.equal(o.state.acorns, 10);
});

test("economy: a sprint runs, can be reset, and pays out once when it's over", () => {
  let s = act(defaultState(), { type: "sprint:config", label: "  Deep   work ", minutes: 500 }, NOW, TODAY).state;
  assert.equal(s.sprint.label, "Deep work");
  assert.equal(s.sprint.minutes, 120);
  s = act(s, { type: "sprint:config", label: "Study", minutes: 30 }, NOW, TODAY).state;

  s = act(s, { type: "sprint:start" }, NOW, TODAY).state;
  assert.equal(s.sprint.endsAt, NOW + 30 * 60_000);
  assert.deepEqual(types(act(s, { type: "sprint:start" }, NOW, TODAY)), ["denied"]);
  assert.deepEqual(types(act(s, { type: "sprint:config", label: "x", minutes: 5 }, NOW, TODAY)), ["denied"]);
  assert.deepEqual(settleSprint(s, NOW + 60_000).events, [], "not over yet");

  // Tracked the whole sprint, aligned 80% of it: a comfy sprint.
  s = { ...s, stats: { ...s.stats, trackedMs: 30 * 60_000, alignedMs: 24 * 60_000 } };
  const o = settleSprint(s, NOW + 30 * 60_000);
  const done = o.events.find((e) => e.type === "sprint-done");
  assert.ok(done && done.type === "sprint-done");
  assert.equal(done.result.acorns, 15); // ceil(30/3) = 10, × 1.5
  assert.equal(done.result.drops, 3);
  assert.equal(o.state.stats.focusMin, 30);
  assert.equal(o.state.sprint.endsAt, null);
  assert.equal(o.state.sprint.last?.label, "Study");
  assert.deepEqual(settleSprint(o.state, NOW + 99 * 60_000).events, [], "pays out once");

  const reset = act(act(defaultState(), { type: "sprint:start" }, NOW, TODAY).state, { type: "sprint:reset" }, NOW, TODAY);
  assert.equal(reset.state.sprint.endsAt, null);
  assert.equal(reset.state.acorns, 0);
});

test("economy: sprint rewards without tracking still pay the base, with no aligned %", () => {
  assert.deepEqual(sprintRewards(15, 0, 0), { drops: 2, acorns: 5, alignedPct: null, comfy: false });
  assert.equal(sprintRewards(15, 5 * 60_000, 10 * 60_000).comfy, false, "only 50% aligned");
});

test("economy: the Buddy Streak counts days in a row and breaks after a missed day", () => {
  let s = defaultState();
  s = act(s, { type: "checkin" }, NOW, "2026-12-30").state;
  assert.deepEqual(types(act(s, { type: "checkin" }, NOW, "2026-12-30")), ["denied"], "once a day");
  s = act(s, { type: "checkin" }, NOW, "2026-12-31").state;
  s = act(s, { type: "checkin" }, NOW, "2027-01-01").state; // across the year end
  assert.equal(s.streak.count, 3);
  assert.equal(streakNow(s.streak, "2027-01-02"), 3, "still alive the next day");
  assert.equal(streakNow(s.streak, "2027-01-03"), 0, "a whole day missed");
  s = act(s, { type: "checkin" }, NOW, "2027-01-05").state;
  assert.equal(s.streak.count, 1);
  assert.equal(s.streak.best, 3);
});

test("economy: day keys are local and month ends roll over", () => {
  assert.equal(dayKey(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(daysBefore("2026-03-01", 1), "2026-02-28");
});

test("state: old saves get plants, sprint and streak defaults", () => {
  const old = { version: 1, drops: 3, acorns: 2, settings: {}, stats: {} };
  const s = withDefaults(old as unknown as Partial<AppState>);
  assert.equal(s.drops, 3);
  assert.equal(s.plants.sunny.unlocked, true);
  assert.equal(s.activePlant, "sunny");
  assert.equal(s.sprint.minutes, 15);
  assert.equal(s.streak.count, 0);
  assert.equal(s.flowMs, 0);
  assert.equal(s.dailyQuests.waters, 0);
});

test("economy: Posture Flow awards Warm Flow at 5m, Golden Flow at 15m, and resets when broken", () => {
  let o = advanceFlow(defaultState(), FLOW_FIRST_MS - 1000, false);
  assert.equal(o.events.length, 0);
  o = advanceFlow(o.state, 1000, false);
  assert.equal(o.state.flowTier, 1);
  assert.equal(o.state.drops, 1);
  assert.equal(o.state.acorns, 2);
  assert.equal(o.events[0].type, "flow-bonus");

  // Reaching 15 min pays Golden Flow (+2 Drops, +5 Acorns)
  o = advanceFlow(o.state, FLOW_STEP_MS - FLOW_FIRST_MS, false);
  assert.equal(o.state.flowTier, 2);
  assert.equal(o.state.drops, 3);
  assert.equal(o.state.acorns, 7);
  assert.equal(o.state.bestFlowMs, FLOW_STEP_MS);

  // Slouching resets active flow but keeps bestFlowMs
  const broken = advanceFlow(o.state, 0, true);
  assert.equal(broken.state.flowMs, 0);
  assert.equal(broken.state.flowTier, 0);
  assert.equal(broken.state.bestFlowMs, FLOW_STEP_MS);
});

test("economy: Daily Quests pay once per day and unlock Daily Harvest when all 3 complete", () => {
  const day = dayKey(new Date(NOW));
  let s = { ...defaultState(), drops: 5 };
  // 5 minutes sitting aligned -> completes 'sit' quest
  s = applyAdd(s, { stats: { alignedMs: 5 * 60_000, trackedMs: 5 * 60_000 } }, day);
  let q = syncQuests(s, day);
  assert.equal(q.events.length, 1);
  assert.equal(q.state.acorns, QUESTS[0].acorns);
  assert.equal(q.state.drops, 5 + QUESTS[0].drops);
  assert.deepEqual(syncQuests(q.state, day).events, [], "paid once");

  // Water 3 times -> completes 'water' quest
  s = q.state;
  for (let i = 0; i < 3; i++) s = act(s, { type: "water" }, NOW, day).state;
  q = syncQuests(s, day);
  assert.ok(q.events.some((e) => e.type === "quest-done" && e.quest === "water"));

  // Finish a sprint -> completes 'focus' AND triggers Daily Harvest!
  s = act(q.state, { type: "sprint:start" }, NOW, day).state;
  s = settleSprint(s, NOW + 15 * 60_000).state;
  const final = syncQuests(s, day);
  assert.ok(final.events.some((e) => e.type === "quest-done" && e.quest === "focus"));
  assert.ok(final.events.some((e) => e.type === "quest-done" && e.harvest && e.acorns === DAILY_HARVEST.acorns));
  assert.equal(final.state.dailyQuests.harvestClaimed, true);
  assert.deepEqual(syncQuests(final.state, day).events, [], "harvest paid once");
});

test("economy: plant stages and Garden Life tiers progress with growth and blooms", () => {
  assert.equal(plantStage(0).key, "seed");
  assert.equal(plantStage(25).key, "sprout");
  assert.equal(plantStage(60).key, "bud");
  assert.equal(plantStage(100).key, "bloom");

  let s = defaultState();
  assert.equal(gardenTier(s).blooms, 0);
  assert.equal(gardenTier(s).next?.blooms, 1);
  s = { ...s, plants: { ...s.plants, sunny: { unlocked: true, growth: 100, completedAt: NOW } } };
  assert.equal(gardenTier(s).blooms, 1);
  assert.equal(gardenTier(s).current?.name, "First Flutter");
});

test("economy: Golden re-blooms grow completed plants again for scaling Acorns", () => {
  let s: AppState = { ...defaultState(), drops: 30 };
  for (let i = 0; i < PLANTS.sunny.waters; i++) s = act(s, { type: "water" }, NOW, TODAY).state;
  assert.equal(plantBlooms(s.plants.sunny), 1);
  const acornsAfterFirst = s.acorns;

  // Start Golden (Lv. 2) re-bloom
  const rb = act(s, { type: "rebloom", plant: "sunny" }, NOW, TODAY);
  assert.equal(rb.events[0].type, "rebloomed");
  assert.equal(rb.state.plants.sunny.growth, 0);
  assert.equal(rb.state.plants.sunny.completedAt, NOW, "remains crowned on the shelf");
  assert.equal(masteryLabel(2), "Golden");

  // Water to 100% again -> pays 1.25x reward
  s = rb.state;
  for (let i = 0; i < PLANTS.sunny.waters; i++) s = act(s, { type: "water" }, NOW + 1000, TODAY).state;
  assert.equal(plantBlooms(s.plants.sunny), 2);
  assert.ok(s.acorns >= acornsAfterFirst + rebloomReward("sunny", 2));
});

test("economy: Mist turns spare Drops into Acorns & XP, and Decor/Skies unlock cleanly", () => {
  // Cannot mist before at least 1 plant blooms
  assert.deepEqual(act({ ...defaultState(), drops: 2 }, { type: "mist" }, NOW, TODAY).events, [{ type: "denied", reason: "locked" }]);

  let s: AppState = {
    ...defaultState(),
    drops: 2,
    acorns: 100,
    plants: { ...defaultState().plants, sunny: { unlocked: true, growth: 100, completedAt: NOW, blooms: 1 } },
  };
  const misted = act(s, { type: "mist" }, NOW, TODAY);
  assert.equal(misted.state.drops, 2 - MIST_COST);
  assert.equal(misted.state.acorns, 100 + MIST_ACORNS);
  assert.equal(misted.events[0].type, "misted");

  // Buy decor and sky
  s = act(misted.state, { type: "decor:buy", item: "cat" }, NOW, TODAY).state;
  assert.ok(s.decor.includes("cat"));
  assert.equal(s.acorns, 100 + MIST_ACORNS - DECOR.cat.cost);
  assert.deepEqual(act(s, { type: "decor:buy", item: "cat" }, NOW, TODAY).events, [{ type: "denied", reason: "already-unlocked" }]);

  // Need more acorns for sunset -> works when affordable and switches sky
  s = { ...s, acorns: SKIES.sunset.cost };
  s = act(s, { type: "sky:buy", sky: "sunset" }, NOW, TODAY).state;
  assert.equal(s.gardenSky, "sunset");
  assert.ok(s.unlockedSkies.includes("sunset"));
  s = act(s, { type: "sky:select", sky: "morning" }, NOW, TODAY).state;
  assert.equal(s.gardenSky, "morning");
});
