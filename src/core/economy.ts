// The garden economy: Drops, Acorns, plants, levels, Focus Sprints and the Buddy Streak.
// Pure rules (no DOM, no Chrome APIs). The service worker applies them; the side panel shows the events.

import {
  countStats,
  dayKey,
  daysBeforeKey as daysBefore,
  PLANT_IDS,
  todayQuests,
  todayStats,
  type AppState,
  type BadgeId,
  type DecorId,
  type Feel,
  type PlantId,
  type PlantState,
  type QuestId,
  type SkyId,
  type Sprint,
  type SprintResult,
  type Streak,
} from "./state.ts";

export { dayKey, daysBefore };

// ---------- Tuning ----------
/** Aligned time that earns one Water Drop. */
export const DROP_EVERY_MS = 60_000;
/** Uninterrupted aligned time milestones: 5 min (Warm Flow), then 15m, 30m, 45m... (Golden Flow). */
export const FLOW_FIRST_MS = 5 * 60_000;
export const FLOW_STEP_MS = 15 * 60_000;
export const XP = { water: 5, plantComplete: 25, checkIn: 5, deskReset: 5, flowFirst: 10, flowGold: 15, quest: 10, harvest: 20, mist: 10 } as const;
export const MIST_COST = 1;
export const MIST_ACORNS = 2;
export const LEVEL_UP_ACORNS = 10;
export const CHECKIN_ACORNS = 2;
/** Every 7th day in a row gives a little extra. */
export const STREAK_WEEK_ACORNS = 10;
export const RESET_MS = 30_000;
export const RESET_REWARD = { drops: 1, acorns: 5 } as const;
export const DAILY_HARVEST = { acorns: 15, drops: 1 } as const;
const COMFORT_KEEP = 60;
export const SPRINT_MIN = 1;
export const SPRINT_MAX = 120;
export const SPRINT_PRESETS = ["Work", "Study", "Gaming", "Reading", "Creative"] as const;

export interface PlantInfo {
  id: PlantId;
  name: string;
  /** Short flavor note shown in the garden. */
  note: string;
  /** Waterings from 0% to 100%. */
  waters: number;
  /** Acorns to unlock it in the Garden. */
  cost: number;
  /** Acorns when it reaches 100%. */
  reward: number;
}

const plant = (id: PlantId, name: string, note: string, waters: number, cost: number, reward: number): PlantInfo => ({
  id,
  name,
  note,
  waters,
  cost,
  reward,
});

export const PLANTS: Record<PlantId, PlantInfo> = {
  sunny: plant("sunny", "Sunny Sprout", "Loves morning sunbeams", 8, 0, 10),
  succulent: plant("succulent", "Chill Succulent", "Thrives on calm, steady days", 10, 15, 12),
  lavender: plant("lavender", "Lavender Pot", "Brings a gentle afternoon hush", 12, 25, 15),
  monstera: plant("monstera", "Cozy Monstera", "Stretches wide when you sit tall", 14, 40, 18),
  bonsai: plant("bonsai", "Desk Bonsai", "Patience shaped into tiny leaves", 16, 60, 22),
  fern: plant("fern", "Golden Fern", "Unfurls best in quiet focus", 18, 80, 26),
  sakura: plant("sakura", "Sakura Branch", "Soft petals for deep-work hours", 20, 100, 30),
  cactus: plant("cactus", "Moon Cactus", "Blooms under midnight stars", 24, 150, 40),
};

export type PlantStage = "seed" | "sprout" | "bud" | "bloom";

export function plantStage(growth: number): { key: PlantStage; label: string } {
  if (growth >= 99.9) return { key: "bloom", label: "Full Bloom" };
  if (growth >= 60) return { key: "bud", label: "Budding" };
  if (growth >= 25) return { key: "sprout", label: "Sprouting" };
  return { key: "seed", label: "Seedling" };
}

export interface GardenMilestone {
  blooms: number;
  name: string;
  unlock: string;
}

/** Living details that appear inside the Garden diorama as more plants reach 100% bloom. */
export const GARDEN_LIFE: readonly GardenMilestone[] = [
  { blooms: 1, name: "First Flutter", unlock: "Monarch butterfly visitor" },
  { blooms: 2, name: "Sunlit Sill", unlock: "Golden sunbeams & clover" },
  { blooms: 4, name: "Cozy Lights", unlock: "Warm string fairy lights" },
  { blooms: 6, name: "Songbird Perch", unlock: "Little songbird friend" },
  { blooms: 8, name: "Starlight Sanctuary", unlock: "Full enchanted garden" },
];

export function gardenTier(s: AppState) {
  const blooms = PLANT_IDS.filter((id) => s.plants[id].completedAt !== null).length;
  const unlocked = GARDEN_LIFE.filter((m) => blooms >= m.blooms);
  const next = GARDEN_LIFE.find((m) => blooms < m.blooms) ?? null;
  return { blooms, current: unlocked.at(-1) ?? null, unlocked, next };
}

export const plantBlooms = (p: PlantState): number => p.blooms ?? (p.completedAt !== null ? 1 : 0);

export function masteryLabel(blooms: number): string {
  if (blooms <= 1) return "";
  if (blooms === 2) return "Golden";
  if (blooms === 3) return "Starlit";
  return `Radiant Lv.${blooms}`;
}

export function rebloomReward(id: PlantId, nextBlooms: number): number {
  return nextBlooms <= 1 ? PLANTS[id].reward : Math.round(PLANTS[id].reward * (1 + 0.25 * (nextBlooms - 1)));
}

export interface DecorInfo {
  id: DecorId;
  name: string;
  note: string;
  cost: number;
}

export const DECOR: Record<DecorId, DecorInfo> = {
  lantern: { id: "lantern", name: "Paper Lantern", note: "Warm glow on the top sill", cost: 20 },
  chime: { id: "chime", name: "Wind Chime", note: "Sways gently in the breeze", cost: 35 },
  birdbath: { id: "birdbath", name: "Stone Birdbath", note: "A splashy spot for visitors", cost: 50 },
  cat: { id: "cat", name: "Napping Kitty", note: "Purrs beside your pots", cost: 75 },
};

export interface SkyInfo {
  id: SkyId;
  name: string;
  note: string;
  cost: number;
}

export const SKIES: Record<SkyId, SkyInfo> = {
  morning: { id: "morning", name: "Morning Sky", note: "Fresh daylight & soft clouds", cost: 0 },
  sunset: { id: "sunset", name: "Golden Sunset", note: "Warm peach & amber dusk", cost: 40 },
  starry: { id: "starry", name: "Starry Night", note: "Crescent moon & cozy stars", cost: 90 },
};

// ---------- Actions and events ----------
export type GameAction =
  | { type: "water" }
  | { type: "select"; plant: PlantId }
  | { type: "unlock"; plant: PlantId }
  | { type: "rebloom"; plant: PlantId }
  | { type: "mist" }
  | { type: "decor:buy"; item: DecorId }
  | { type: "sky:buy"; sky: SkyId }
  | { type: "sky:select"; sky: SkyId }
  | { type: "sprint:config"; label: string; minutes: number }
  | { type: "sprint:start" }
  | { type: "sprint:reset" }
  | { type: "checkin" }
  | { type: "comfort"; feel: Feel }
  | { type: "reset:start" }
  | { type: "reset:finish" }
  | { type: "reset:cancel" };

export type DenyReason = "no-drops" | "plant-grown" | "locked" | "already-unlocked" | "need-acorns" | "sprint-running" | "checked-in" | "reset-early";

export type GameEvent =
  | { type: "drops-earned"; n: number }
  | { type: "flow-bonus"; tier: number; minutes: number; drops: number; acorns: number }
  | { type: "quest-done"; quest: QuestId | "harvest"; acorns: number; drops: number; harvest: boolean }
  | { type: "watered"; plant: PlantId; growth: number }
  | { type: "plant-grown"; plant: PlantId; acorns: number; next: PlantId | null; blooms?: number }
  | { type: "rebloomed"; plant: PlantId; tier: number }
  | { type: "misted"; drops: number; acorns: number }
  | { type: "decor-bought"; item: DecorId }
  | { type: "sky-bought"; sky: SkyId }
  | { type: "sky-selected"; sky: SkyId }
  | { type: "level-up"; level: number; acorns: number }
  | { type: "selected"; plant: PlantId }
  | { type: "unlocked"; plant: PlantId }
  | { type: "sprint-started"; label: string; minutes: number }
  | { type: "sprint-reset" }
  | { type: "sprint-done"; result: SprintResult }
  | { type: "checked-in"; count: number; best: boolean; acorns: number }
  | { type: "comfort"; feel: Feel }
  | { type: "desk-reset"; drops: number; acorns: number }
  | { type: "badge"; badge: BadgeId; acorns: number }
  | { type: "denied"; reason: DenyReason };

export interface Outcome {
  state: AppState;
  events: GameEvent[];
}

// ---------- Levels ----------
/** XP needed to go from level L to L + 1. */
export const xpToNext = (level: number) => 40 + 20 * (level - 1);

export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let left = Math.max(0, xp);
  while (left >= xpToNext(level)) left -= xpToNext(level++);
  return { level, into: left, need: xpToNext(level) };
}

function addXp(s: AppState, n: number, events: GameEvent[]): AppState {
  const before = levelOf(s.xp).level;
  const xp = s.xp + n;
  const after = levelOf(xp).level;
  let acorns = s.acorns;
  for (let l = before + 1; l <= after; l++) {
    acorns += LEVEL_UP_ACORNS;
    events.push({ type: "level-up", level: l, acorns: LEVEL_UP_ACORNS });
  }
  return { ...s, xp, acorns };
}

/** The streak as it stands today: it's broken once a whole day passes without a check-in. */
export function streakNow(st: Streak, today: string): number {
  return st.lastDay === today || st.lastDay === daysBefore(today, 1) ? st.count : 0;
}

// ---------- Drops & Posture Flow from aligned time ----------
/** Turns aligned time (from the engine's stats) into Water Drops. Runs with the side panel closed, too. */
export function earnFromAligned(s: AppState, alignedMs: number): Outcome {
  if (!(alignedMs > 0)) return { state: s, events: [] };
  const progress = (s.dropProgressMs || 0) + alignedMs;
  const n = Math.floor(progress / DROP_EVERY_MS);
  const state = { ...s, dropProgressMs: progress - n * DROP_EVERY_MS, drops: s.drops + n };
  return { state, events: n > 0 ? [{ type: "drops-earned", n }] : [] };
}

/** Threshold in ms for 1-indexed Flow tier `t` (1 = 5 min, 2 = 15 min, 3 = 30 min, ...). */
export const flowTargetMs = (tier: number) => (tier <= 1 ? FLOW_FIRST_MS : (tier - 1) * FLOW_STEP_MS);

export function nextFlowInfo(flowMs: number, flowTier: number) {
  const nextTier = flowTier + 1;
  const targetMs = flowTargetMs(nextTier);
  return {
    tier: flowTier,
    nextTier,
    targetMs,
    leftMs: Math.max(0, targetMs - flowMs),
    nextDrops: nextTier === 1 ? 1 : 2,
    nextAcorns: nextTier === 1 ? 2 : 5,
  };
}

/** Continuous aligned sitting without slouching earns Posture Flow bonuses (brief filtered leans keep the flow alive!). */
export function advanceFlow(s: AppState, alignedMs: number, broken: boolean): Outcome {
  let flowMs = broken ? 0 : s.flowMs || 0;
  let flowTier = broken ? 0 : s.flowTier || 0;
  if (alignedMs > 0 && !broken) flowMs += alignedMs;

  let next: AppState = {
    ...s,
    flowMs,
    flowTier,
    bestFlowMs: Math.max(s.bestFlowMs || 0, flowMs),
  };
  const events: GameEvent[] = [];
  while (flowMs >= flowTargetMs(flowTier + 1)) {
    flowTier += 1;
    const drops = flowTier === 1 ? 1 : 2;
    const acorns = flowTier === 1 ? 2 : 5;
    const xp = flowTier === 1 ? XP.flowFirst : XP.flowGold;
    const minutes = Math.round(flowTargetMs(flowTier) / 60_000);
    next = { ...next, flowTier, drops: next.drops + drops, acorns: next.acorns + acorns };
    events.push({ type: "flow-bonus", tier: flowTier, minutes, drops, acorns });
    next = addXp(next, xp, events);
  }
  return { state: next, events };
}

// ---------- Daily Quests ----------
export interface QuestInfo {
  id: QuestId;
  title: string;
  need: number;
  unit: string;
  acorns: number;
  drops: number;
}

export const QUESTS: readonly QuestInfo[] = [
  { id: "sit", title: "Sit comfy 5 min", need: 5, unit: "min", acorns: 10, drops: 1 },
  { id: "water", title: "Water a plant 3×", need: 3, unit: "waters", acorns: 8, drops: 0 },
  { id: "focus", title: "Sprint or Desk Reset", need: 1, unit: "done", acorns: 10, drops: 0 },
];

export function questProgress(s: AppState, today: string) {
  const dq = todayQuests(s, today);
  const ts = todayStats(s, today);
  const sitMin = Math.floor(ts.alignedMs / 60_000);
  const items = QUESTS.map((q) => {
    const have = q.id === "sit" ? sitMin : q.id === "water" ? dq.waters : dq.resetsOrSprints;
    const claimed = dq.claimed.includes(q.id);
    return { info: q, have: Math.min(q.need, have), need: q.need, done: claimed || have >= q.need, claimed };
  });
  return { items, allDone: items.every((x) => x.done), harvestClaimed: dq.harvestClaimed };
}

/** Awards any newly completed daily quests and the Daily Harvest finale once per local day. */
export function syncQuests(s: AppState, today: string): Outcome {
  let dq = todayQuests(s, today);
  const { items } = questProgress(s, today);
  let next = s;
  const events: GameEvent[] = [];

  for (const item of items) {
    if (item.claimed || item.have < item.need) continue;
    dq = { ...dq, claimed: [...dq.claimed, item.info.id] };
    next = {
      ...next,
      dailyQuests: dq,
      drops: next.drops + item.info.drops,
      acorns: next.acorns + item.info.acorns,
    };
    events.push({ type: "quest-done", quest: item.info.id, acorns: item.info.acorns, drops: item.info.drops, harvest: false });
    next = addXp(next, XP.quest, events);
  }

  if (dq.claimed.length === QUESTS.length && !dq.harvestClaimed) {
    dq = { ...dq, harvestClaimed: true };
    next = {
      ...next,
      dailyQuests: dq,
      drops: next.drops + DAILY_HARVEST.drops,
      acorns: next.acorns + DAILY_HARVEST.acorns,
    };
    events.push({ type: "quest-done", quest: "harvest", acorns: DAILY_HARVEST.acorns, drops: DAILY_HARVEST.drops, harvest: true });
    next = addXp(next, XP.harvest, events);
  }

  if (next.dailyQuests.day !== today && next !== s) next = { ...next, dailyQuests: dq };
  return events.length ? { state: next, events } : { state: s, events };
}

// ---------- Plants ----------
function nextGrowable(s: AppState, after: PlantId): PlantId | null {
  const start = PLANT_IDS.indexOf(after);
  for (let i = 1; i <= PLANT_IDS.length; i++) {
    const id = PLANT_IDS[(start + i) % PLANT_IDS.length];
    if (s.plants[id].unlocked && s.plants[id].growth < 99.9) return id;
  }
  return null;
}

function water(s: AppState, now: number, today: string): Outcome {
  const id = s.activePlant;
  const p = s.plants[id];
  if (!p.unlocked) return deny(s, "locked");
  if (p.growth >= 99.9 && p.completedAt !== null) return deny(s, "plant-grown");
  if (s.drops < 1) return deny(s, "no-drops");

  const events: GameEvent[] = [];
  const grown = p.growth + 100 / PLANTS[id].waters >= 99.9;
  const growth = grown ? 100 : p.growth + 100 / PLANTS[id].waters;
  const dq = todayQuests(s, today);
  const nextBlooms = grown ? plantBlooms(p) + 1 : plantBlooms(p);
  let state: AppState = {
    ...s,
    drops: s.drops - 1,
    plants: { ...s.plants, [id]: { ...p, growth, completedAt: grown ? (p.completedAt ?? now) : p.completedAt, blooms: nextBlooms } },
    dailyQuests: { ...dq, waters: dq.waters + 1 },
  };
  events.push({ type: "watered", plant: id, growth });
  state = addXp(state, XP.water, events);
  if (grown) {
    const next = nextGrowable(state, id);
    const reward = rebloomReward(id, nextBlooms);
    state = { ...state, acorns: state.acorns + reward, activePlant: next ?? id };
    events.push({ type: "plant-grown", plant: id, acorns: reward, next, blooms: nextBlooms });
    state = addXp(state, XP.plantComplete, events);
  }
  return { state, events };
}

function select(s: AppState, id: PlantId): Outcome {
  if (!s.plants[id]?.unlocked) return deny(s, "locked");
  return { state: { ...s, activePlant: id }, events: [{ type: "selected", plant: id }] };
}

function unlock(s: AppState, id: PlantId): Outcome {
  const p = s.plants[id];
  if (!p) return deny(s, "locked");
  if (p.unlocked) return deny(s, "already-unlocked");
  if (s.acorns < PLANTS[id].cost) return deny(s, "need-acorns");
  const state = { ...s, acorns: s.acorns - PLANTS[id].cost, plants: { ...s.plants, [id]: { ...p, unlocked: true } } };
  // Nothing left to grow? Move straight to the new plant.
  if (s.plants[s.activePlant].growth >= 99.9) state.activePlant = id;
  return { state, events: [{ type: "unlocked", plant: id }] };
}

function rebloom(s: AppState, id: PlantId): Outcome {
  const p = s.plants[id];
  if (!p?.unlocked || plantBlooms(p) < 1) return deny(s, "locked");
  if (p.growth < 99.9) return select(s, id);
  const tier = plantBlooms(p) + 1;
  const state: AppState = {
    ...s,
    activePlant: id,
    plants: { ...s.plants, [id]: { ...p, growth: 0 } },
  };
  return { state, events: [{ type: "rebloomed", plant: id, tier }] };
}

function mist(s: AppState): Outcome {
  const hasBloom = PLANT_IDS.some((id) => plantBlooms(s.plants[id]) >= 1);
  if (!hasBloom) return deny(s, "locked");
  if (s.drops < MIST_COST) return deny(s, "no-drops");
  const events: GameEvent[] = [{ type: "misted", drops: MIST_COST, acorns: MIST_ACORNS }];
  const state = addXp({ ...s, drops: s.drops - MIST_COST, acorns: s.acorns + MIST_ACORNS }, XP.mist, events);
  return { state, events };
}

function buyDecor(s: AppState, item: DecorId): Outcome {
  if (!DECOR[item]) return deny(s, "locked");
  if (s.decor.includes(item)) return deny(s, "already-unlocked");
  if (s.acorns < DECOR[item].cost) return deny(s, "need-acorns");
  return {
    state: { ...s, acorns: s.acorns - DECOR[item].cost, decor: [...s.decor, item] },
    events: [{ type: "decor-bought", item }],
  };
}

function buySky(s: AppState, sky: SkyId): Outcome {
  if (!SKIES[sky]) return deny(s, "locked");
  if (s.unlockedSkies.includes(sky)) return selectSky(s, sky);
  if (s.acorns < SKIES[sky].cost) return deny(s, "need-acorns");
  return {
    state: { ...s, acorns: s.acorns - SKIES[sky].cost, unlockedSkies: [...s.unlockedSkies, sky], gardenSky: sky },
    events: [{ type: "sky-bought", sky }],
  };
}

function selectSky(s: AppState, sky: SkyId): Outcome {
  if (!s.unlockedSkies.includes(sky)) return deny(s, "locked");
  return { state: { ...s, gardenSky: sky }, events: [{ type: "sky-selected", sky }] };
}

// ---------- Focus Sprint ----------
export const clampMinutes = (m: number) => Math.min(SPRINT_MAX, Math.max(SPRINT_MIN, Math.round(Number.isFinite(m) ? m : 15)));
export const cleanLabel = (l: string) => l.replace(/\s+/g, " ").trim().slice(0, 24) || "Focus";

/** Rewards for a finished sprint. A comfy sprint (mostly aligned, mostly tracked) earns 50% more Acorns. */
export function sprintRewards(minutes: number, alignedMs: number, trackedMs: number) {
  const durMs = minutes * 60_000;
  const alignedPct = trackedMs >= Math.min(60_000, durMs * 0.25) ? alignedMs / trackedMs : null;
  const comfy = alignedPct !== null && trackedMs >= durMs * 0.5 && alignedPct >= 0.7;
  const base = Math.ceil(minutes / 3);
  return { drops: Math.ceil(minutes / 10), acorns: comfy ? Math.round(base * 1.5) : base, alignedPct, comfy };
}

const idleSprint = (sp: Sprint): Sprint => ({ ...sp, startedAt: null, endsAt: null, startAlignedMs: 0, startTrackedMs: 0 });

/** Finishes the running sprint if its time is up. Safe to call any time (the worker calls it on its alarm and on wake). */
export function settleSprint(s: AppState, now: number): Outcome {
  const sp = s.sprint;
  if (sp.endsAt === null || now < sp.endsAt) return { state: s, events: [] };
  const r = sprintRewards(sp.minutes, s.stats.alignedMs - sp.startAlignedMs, s.stats.trackedMs - sp.startTrackedMs);
  const result: SprintResult = { label: sp.label, minutes: sp.minutes, alignedPct: r.alignedPct, drops: r.drops, acorns: r.acorns, at: sp.endsAt };
  const events: GameEvent[] = [{ type: "sprint-done", result }];
  const today = dayKey(new Date(now));
  const dq = todayQuests(s, today);
  let state: AppState = {
    ...countStats(s, { focusMin: sp.minutes }, today),
    drops: s.drops + r.drops,
    acorns: s.acorns + r.acorns,
    sprint: { ...idleSprint(sp), last: result },
    dailyQuests: { ...dq, resetsOrSprints: dq.resetsOrSprints + 1 },
  };
  state = addXp(state, sp.minutes, events);
  return { state, events };
}

function sprintStart(s: AppState, now: number): Outcome {
  if (s.sprint.endsAt !== null) return deny(s, "sprint-running");
  const sp = s.sprint;
  const sprint = { ...sp, startedAt: now, endsAt: now + sp.minutes * 60_000, startAlignedMs: s.stats.alignedMs, startTrackedMs: s.stats.trackedMs };
  return { state: { ...s, sprint }, events: [{ type: "sprint-started", label: sp.label, minutes: sp.minutes }] };
}

// ---------- Buddy Streak ----------
function checkIn(s: AppState, today: string): Outcome {
  const st = s.streak;
  if (st.lastDay === today) return deny(s, "checked-in");
  const count = st.lastDay === daysBefore(today, 1) ? st.count + 1 : 1;
  const acorns = CHECKIN_ACORNS + (count % 7 === 0 ? STREAK_WEEK_ACORNS : 0);
  const events: GameEvent[] = [{ type: "checked-in", count, best: count > st.best && count > 1, acorns }];
  const streak: Streak = { count, best: Math.max(st.best, count), lastDay: today, days: [...st.days.filter((d) => d !== today), today].slice(-14) };
  const state = addXp({ ...s, streak, acorns: s.acorns + acorns }, XP.checkIn, events);
  return { state, events };
}

// ---------- Desk Reset ----------
/** The worker holds the start time, so the reward needs the full 30 seconds (with a second of slack for timers). */
function finishReset(s: AppState, now: number, today: string): Outcome {
  const { startedAt, done } = s.deskReset;
  if (startedAt === null || now - startedAt < RESET_MS - 1000) return deny(s, "reset-early");
  const events: GameEvent[] = [{ type: "desk-reset", ...RESET_REWARD }];
  const dq = todayQuests(s, today);
  const next = {
    ...s,
    deskReset: { startedAt: null, done: done + 1 },
    drops: s.drops + RESET_REWARD.drops,
    acorns: s.acorns + RESET_REWARD.acorns,
    dailyQuests: { ...dq, resetsOrSprints: dq.resetsOrSprints + 1 },
  };
  return { state: addXp(next, XP.deskReset, events), events };
}

/** True while a Desk Reset is under way: stretching isn't slouching, so tracking and nudges take a break. */
export function resetRunning(s: AppState, now: number): boolean {
  const at = s.deskReset.startedAt;
  return at !== null && now >= at && now - at < RESET_MS + 2000;
}

// ---------- Entry point ----------
function deny(s: AppState, reason: DenyReason): Outcome {
  return { state: s, events: [{ type: "denied", reason }] };
}

/** Applies one player action. `today` is the local day key (dayKey(new Date())). */
export function act(s: AppState, a: GameAction, now: number, today: string): Outcome {
  switch (a.type) {
    case "water":
      return water(s, now, today);
    case "select":
      return select(s, a.plant);
    case "unlock":
      return unlock(s, a.plant);
    case "rebloom":
      return rebloom(s, a.plant);
    case "mist":
      return mist(s);
    case "decor:buy":
      return buyDecor(s, a.item);
    case "sky:buy":
      return buySky(s, a.sky);
    case "sky:select":
      return selectSky(s, a.sky);
    case "sprint:config":
      if (s.sprint.endsAt !== null) return deny(s, "sprint-running");
      return { state: { ...s, sprint: { ...s.sprint, label: cleanLabel(a.label), minutes: clampMinutes(a.minutes) } }, events: [] };
    case "sprint:start":
      return sprintStart(s, now);
    case "sprint:reset":
      if (s.sprint.endsAt === null) return { state: s, events: [] };
      return { state: { ...s, sprint: idleSprint(s.sprint) }, events: [{ type: "sprint-reset" }] };
    case "checkin":
      return checkIn(s, today);
    case "comfort":
      return { state: { ...s, comfort: [...s.comfort, { at: now, feel: a.feel }].slice(-COMFORT_KEEP) }, events: [{ type: "comfort", feel: a.feel }] };
    case "reset:start":
      return { state: { ...s, deskReset: { ...s.deskReset, startedAt: now } }, events: [] };
    case "reset:finish":
      return finishReset(s, now, today);
    case "reset:cancel":
      return { state: { ...s, deskReset: { ...s.deskReset, startedAt: null } }, events: [] };
  }
}
