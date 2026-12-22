// The garden economy: Drops, Acorns, plants, levels, Focus Sprints and the Buddy Streak.
// Pure rules (no DOM, no Chrome APIs). The service worker applies them; the side panel shows the events.

import { PLANT_IDS, type AppState, type PlantId, type Sprint, type SprintResult, type Streak } from "./state.ts";

// ---------- Tuning ----------
/** Aligned time that earns one Water Drop. */
export const DROP_EVERY_MS = 60_000;
export const XP = { water: 5, plantComplete: 25, checkIn: 5 } as const;
export const LEVEL_UP_ACORNS = 10;
export const CHECKIN_ACORNS = 2;
/** Every 7th day in a row gives a little extra. */
export const STREAK_WEEK_ACORNS = 10;
export const SPRINT_MIN = 1;
export const SPRINT_MAX = 120;
export const SPRINT_PRESETS = ["Work", "Study", "Gaming", "Reading", "Creative"] as const;

export interface PlantInfo {
  id: PlantId;
  name: string;
  /** Waterings from 0% to 100%. */
  waters: number;
  /** Acorns to unlock it in the Garden. */
  cost: number;
  /** Acorns when it reaches 100%. */
  reward: number;
}

const plant = (id: PlantId, name: string, waters: number, cost: number, reward: number): PlantInfo => ({ id, name, waters, cost, reward });

export const PLANTS: Record<PlantId, PlantInfo> = {
  sunny: plant("sunny", "Sunny Sprout", 8, 0, 10),
  succulent: plant("succulent", "Chill Succulent", 10, 15, 12),
  lavender: plant("lavender", "Lavender Pot", 12, 25, 15),
  monstera: plant("monstera", "Cozy Monstera", 14, 40, 18),
  bonsai: plant("bonsai", "Desk Bonsai", 16, 60, 22),
  fern: plant("fern", "Golden Fern", 18, 80, 26),
  sakura: plant("sakura", "Sakura Branch", 20, 100, 30),
  cactus: plant("cactus", "Moon Cactus", 24, 150, 40),
};

// ---------- Actions and events ----------
export type GameAction =
  | { type: "water" }
  | { type: "select"; plant: PlantId }
  | { type: "unlock"; plant: PlantId }
  | { type: "sprint:config"; label: string; minutes: number }
  | { type: "sprint:start" }
  | { type: "sprint:reset" }
  | { type: "checkin" };

export type DenyReason = "no-drops" | "plant-grown" | "locked" | "already-unlocked" | "need-acorns" | "sprint-running" | "checked-in";

export type GameEvent =
  | { type: "drops-earned"; n: number }
  | { type: "watered"; plant: PlantId; growth: number }
  | { type: "plant-grown"; plant: PlantId; acorns: number; next: PlantId | null }
  | { type: "level-up"; level: number; acorns: number }
  | { type: "selected"; plant: PlantId }
  | { type: "unlocked"; plant: PlantId }
  | { type: "sprint-started"; label: string; minutes: number }
  | { type: "sprint-reset" }
  | { type: "sprint-done"; result: SprintResult }
  | { type: "checked-in"; count: number; best: boolean; acorns: number }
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

// ---------- Days (local time, for the streak) ----------
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The day `n` days before a YYYY-MM-DD key (safe across month ends and clock changes). */
export function daysBefore(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d - n));
}

/** The streak as it stands today: it's broken once a whole day passes without a check-in. */
export function streakNow(st: Streak, today: string): number {
  return st.lastDay === today || st.lastDay === daysBefore(today, 1) ? st.count : 0;
}

// ---------- Drops from aligned time ----------
/** Turns aligned time (from the engine's stats) into Water Drops. Runs with the side panel closed, too. */
export function earnFromAligned(s: AppState, alignedMs: number): Outcome {
  if (!(alignedMs > 0)) return { state: s, events: [] };
  const progress = (s.dropProgressMs || 0) + alignedMs;
  const n = Math.floor(progress / DROP_EVERY_MS);
  const state = { ...s, dropProgressMs: progress - n * DROP_EVERY_MS, drops: s.drops + n };
  return { state, events: n > 0 ? [{ type: "drops-earned", n }] : [] };
}

// ---------- Plants ----------
function nextGrowable(s: AppState, after: PlantId): PlantId | null {
  const start = PLANT_IDS.indexOf(after);
  for (let i = 1; i <= PLANT_IDS.length; i++) {
    const id = PLANT_IDS[(start + i) % PLANT_IDS.length];
    if (s.plants[id].unlocked && s.plants[id].completedAt === null) return id;
  }
  return null;
}

function water(s: AppState, now: number): Outcome {
  const id = s.activePlant;
  const p = s.plants[id];
  if (!p.unlocked) return deny(s, "locked");
  if (p.completedAt !== null) return deny(s, "plant-grown");
  if (s.drops < 1) return deny(s, "no-drops");

  const events: GameEvent[] = [];
  const grown = p.growth + 100 / PLANTS[id].waters >= 99.9;
  const growth = grown ? 100 : p.growth + 100 / PLANTS[id].waters;
  let state: AppState = { ...s, drops: s.drops - 1, plants: { ...s.plants, [id]: { ...p, growth, completedAt: grown ? now : null } } };
  events.push({ type: "watered", plant: id, growth });
  state = addXp(state, XP.water, events);
  if (grown) {
    const next = nextGrowable(state, id);
    state = { ...state, acorns: state.acorns + PLANTS[id].reward, activePlant: next ?? id };
    events.push({ type: "plant-grown", plant: id, acorns: PLANTS[id].reward, next });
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
  if (s.plants[s.activePlant].completedAt !== null) state.activePlant = id;
  return { state, events: [{ type: "unlocked", plant: id }] };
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
  let state: AppState = {
    ...s,
    drops: s.drops + r.drops,
    acorns: s.acorns + r.acorns,
    stats: { ...s.stats, focusMin: s.stats.focusMin + sp.minutes },
    sprint: { ...idleSprint(sp), last: result },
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

// ---------- Entry point ----------
function deny(s: AppState, reason: DenyReason): Outcome {
  return { state: s, events: [{ type: "denied", reason }] };
}

/** Applies one player action. `today` is the local day key (dayKey(new Date())). */
export function act(s: AppState, a: GameAction, now: number, today: string): Outcome {
  switch (a.type) {
    case "water":
      return water(s, now);
    case "select":
      return select(s, a.plant);
    case "unlock":
      return unlock(s, a.plant);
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
  }
}
