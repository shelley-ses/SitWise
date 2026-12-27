// App state: one versioned object in chrome.storage.local.
//
// The service worker is the only writer (src/background.ts). The side panel and the offscreen engine send it
// patches and counter additions. That way two contexts never overwrite each other's saves.

import type { Baseline } from "./metrics.ts";

export const STORAGE_KEY = "sitwise:v1";
/** Demo Mode plays in its own save. While this key exists, Demo Mode is on and the real save is left alone. */
export const DEMO_KEY = "sitwise:demo";

export interface Settings {
  graceSec: number; // 1–15
  chimes: boolean;
  mirror: boolean;
  showLandmarks: boolean;
  pageNudges: boolean; // Hugo's bubble on the web page you're reading when you slouch
  osNudges: boolean; // a quiet system notification when you slouch, in Chrome or any other app
  demoMode: boolean;
}

export interface Stats {
  alignedMs: number; // time tracked while aligned (with a baseline)
  trackedMs: number; // time tracked with a baseline
  filtered: number; // brief leans the drift filter ignored
  focusMin: number; // completed sprint minutes
}

/** One local day's numbers. A new day starts from zero. */
export interface DayStats extends Stats {
  day: string; // local YYYY-MM-DD
}

export const BADGE_IDS = ["calibration", "spark", "flow", "hour", "bloom", "thumb", "steady", "resetter", "habit", "star"] as const;
export type BadgeId = (typeof BADGE_IDS)[number];

export const QUEST_IDS = ["sit", "water", "focus"] as const;
export type QuestId = (typeof QUEST_IDS)[number];

export interface DailyQuests {
  day: string;
  waters: number;
  resetsOrSprints: number;
  claimed: QuestId[];
  harvestClaimed: boolean;
}

export type Feel = "great" | "okay" | "tense";

export interface ComfortEntry {
  at: number;
  feel: Feel;
}

export interface DeskReset {
  startedAt: number | null; // null when none is running
  done: number; // finished, all time
}

export const PLANT_IDS = ["sunny", "succulent", "lavender", "monstera", "bonsai", "fern", "sakura", "cactus"] as const;
export type PlantId = (typeof PLANT_IDS)[number];

export const DECOR_IDS = ["lantern", "chime", "birdbath", "cat"] as const;
export type DecorId = (typeof DECOR_IDS)[number];

export const SKY_IDS = ["morning", "sunset", "starry"] as const;
export type SkyId = (typeof SKY_IDS)[number];

export interface PlantState {
  unlocked: boolean;
  growth: number; // 0–100
  completedAt: number | null; // first reached 100%: crowned and on the Living Garden shelf
  blooms?: number; // total times bloomed (1 = Classic, 2 = Golden, 3+ = Starlit)
}

export interface SprintResult {
  label: string;
  minutes: number;
  alignedPct: number | null; // null when too little of the sprint was tracked to say
  drops: number;
  acorns: number;
  at: number;
}

export interface Sprint {
  label: string; // "Work", "Study", … or a custom label
  minutes: number; // 1–120
  startedAt: number | null; // null when not running
  endsAt: number | null;
  /** Stats at the start, so the end can tell how comfy the sprint was. */
  startAlignedMs: number;
  startTrackedMs: number;
  last: SprintResult | null;
}

export interface Streak {
  count: number; // consecutive days, as of lastDay
  best: number;
  lastDay: string | null; // local YYYY-MM-DD of the latest check-in
  days: string[]; // recent check-in days (last 14), for the week dots
}

export interface AppState {
  version: 1;
  baseline: Baseline | null;
  settings: Settings;
  stats: Stats; // all time
  today: DayStats;
  drops: number;
  acorns: number;
  guideSeen: boolean;
  /** Aligned time not yet turned into a Drop. */
  dropProgressMs: number;
  /** Continuous aligned sitting time without slouching, and how many Flow bonuses paid in this streak. */
  flowMs: number;
  flowTier: number;
  bestFlowMs: number;
  xp: number; // total; the level is derived from it (economy.levelOf)
  plants: Record<PlantId, PlantState>;
  activePlant: PlantId;
  decor: DecorId[];
  gardenSky: SkyId;
  unlockedSkies: SkyId[];
  sprint: Sprint;
  streak: Streak;
  /** When each earned badge was earned. */
  badges: Partial<Record<BadgeId, number>>;
  /** Today's quest counters and claimed rewards. */
  dailyQuests: DailyQuests;
  /** 1-tap Comfort Check-Ins, oldest first (the last 60). */
  comfort: ComfortEntry[];
  deskReset: DeskReset;
}

/** Fields that are set outright (settings are merged key by key). */
export interface StatePatch {
  baseline?: Baseline | null;
  settings?: Partial<Settings>;
  guideSeen?: boolean;
}

/** Counters that are added to, so the panel and the engine can both change them safely. */
export interface StateAdd {
  stats?: Partial<Stats>;
  drops?: number;
  acorns?: number;
}

const noStats = (): Stats => ({ alignedMs: 0, trackedMs: 0, filtered: 0, focusMin: 0 });
const noQuests = (day = ""): DailyQuests => ({ day, waters: 0, resetsOrSprints: 0, claimed: [], harvestClaimed: false });

export const defaultState = (): AppState => ({
  version: 1,
  baseline: null,
  settings: { graceSec: 5, chimes: false, mirror: true, showLandmarks: true, pageNudges: true, osNudges: true, demoMode: false },
  stats: noStats(),
  today: { day: "", ...noStats() },
  drops: 0,
  acorns: 0,
  guideSeen: false,
  dropProgressMs: 0,
  flowMs: 0,
  flowTier: 0,
  bestFlowMs: 0,
  xp: 0,
  plants: Object.fromEntries(PLANT_IDS.map((id) => [id, { unlocked: id === "sunny", growth: 0, completedAt: null, blooms: 0 }])) as Record<PlantId, PlantState>,
  activePlant: "sunny",
  decor: [],
  gardenSky: "morning",
  unlockedSkies: ["morning"],
  sprint: { label: "Work", minutes: 15, startedAt: null, endsAt: null, startAlignedMs: 0, startTrackedMs: 0, last: null },
  streak: { count: 0, best: 0, lastDay: null, days: [] },
  badges: {},
  dailyQuests: noQuests(),
  comfort: [],
  deskReset: { startedAt: null, done: 0 },
});

/** Fill in any missing fields (from older saves) with defaults. */
export function withDefaults(saved: Partial<AppState> | undefined): AppState {
  const d = defaultState();
  if (!saved || saved.version !== 1) return d;
  return {
    ...d,
    ...saved,
    settings: { ...d.settings, ...saved.settings },
    stats: { ...d.stats, ...saved.stats },
    plants: Object.fromEntries(
      PLANT_IDS.map((id) => {
        const merged = { ...d.plants[id], ...saved.plants?.[id] };
        return [id, { ...merged, blooms: saved.plants?.[id]?.blooms ?? (merged.completedAt !== null ? 1 : 0) }];
      }),
    ) as Record<PlantId, PlantState>,
    activePlant: saved.activePlant && PLANT_IDS.includes(saved.activePlant) ? saved.activePlant : d.activePlant,
    decor: Array.isArray(saved.decor) ? saved.decor.filter((x) => DECOR_IDS.includes(x)) : [],
    gardenSky: saved.gardenSky && SKY_IDS.includes(saved.gardenSky) ? saved.gardenSky : d.gardenSky,
    unlockedSkies: Array.isArray(saved.unlockedSkies) && saved.unlockedSkies.length ? saved.unlockedSkies.filter((x) => SKY_IDS.includes(x)) : ["morning"],
    sprint: { ...d.sprint, ...saved.sprint },
    streak: { ...d.streak, ...saved.streak },
    today: { ...d.today, ...saved.today },
    badges: { ...saved.badges },
    dailyQuests: { ...d.dailyQuests, ...saved.dailyQuests, claimed: Array.isArray(saved.dailyQuests?.claimed) ? saved.dailyQuests.claimed : [] },
    comfort: Array.isArray(saved.comfort) ? saved.comfort : [],
    deskReset: { ...d.deskReset, ...saved.deskReset },
  };
}

export function applyPatch(s: AppState, p: StatePatch): AppState {
  const next = { ...s, settings: { ...s.settings, ...p.settings } };
  if (p.baseline !== undefined) next.baseline = p.baseline;
  if (p.guideSeen !== undefined) next.guideSeen = p.guideSeen;
  return next;
}

const fin = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function addStats<T extends Stats>(to: T, add: Partial<Stats> = {}): T {
  const out = { ...to };
  for (const k of Object.keys(add) as (keyof Stats)[]) out[k] = (fin(out[k]) + fin(add[k])) as T[keyof Stats];
  return out;
}

/** The numbers for `day`: zeros if nothing was counted that day yet. */
export function todayStats(s: AppState, day: string): DayStats {
  return s.today.day === day ? s.today : { day, ...noStats() };
}

/** Today's quest progress: starts fresh when the local day rolls over. */
export function todayQuests(s: AppState, day: string): DailyQuests {
  return s.dailyQuests.day === day ? s.dailyQuests : noQuests(day);
}

/** Counts something both all-time and for `day` (a local day key). */
export function countStats(s: AppState, add: Partial<Stats> | undefined, day: string): AppState {
  return { ...s, stats: addStats(s.stats, add), today: addStats(todayStats(s, day), add) };
}

export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The day `n` days before a YYYY-MM-DD key (safe across month ends and clock changes). */
export function daysBeforeKey(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d - n));
}

export function applyAdd(s: AppState, a: StateAdd, day: string): AppState {
  return { ...countStats(s, a.stats, day), drops: fin(s.drops) + fin(a.drops), acorns: fin(s.acorns) + fin(a.acorns) };
}

// ---------- Storage (service worker only) ----------

export async function readStored(): Promise<AppState> {
  const got = await chrome.storage.local.get([STORAGE_KEY, DEMO_KEY]);
  if (got[DEMO_KEY]) return withDefaults(got[DEMO_KEY] as Partial<AppState>);
  return withDefaults(got[STORAGE_KEY] as Partial<AppState> | undefined);
}

/** The real save, whether or not Demo Mode is on. */
export async function readReal(): Promise<AppState> {
  const got = await chrome.storage.local.get(STORAGE_KEY);
  return withDefaults(got[STORAGE_KEY] as Partial<AppState> | undefined);
}

export function clearDemo(): Promise<void> {
  return chrome.storage.local.remove(DEMO_KEY);
}

export function writeStored(s: AppState): Promise<void> {
  return chrome.storage.local.set({ [s.settings.demoMode ? DEMO_KEY : STORAGE_KEY]: s });
}
