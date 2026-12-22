// App state: one versioned object in chrome.storage.local.
//
// The service worker is the only writer (src/background.ts). The side panel and the offscreen engine send it
// patches and counter additions. That way two contexts never overwrite each other's saves.

import type { Baseline } from "./metrics.ts";

export const STORAGE_KEY = "sitwise:v1";

export interface Settings {
  graceSec: number; // 1–15
  chimes: boolean;
  mirror: boolean;
  showLandmarks: boolean;
  pageNudges: boolean; // Hugo's bubble on the web page you're reading when you slouch
  osNudges: boolean; // fallback: a quiet system notification when the bubble can't be seen (other app, Chrome pages)
  demoMode: boolean;
}

export interface Stats {
  alignedMs: number; // time tracked while aligned (with a baseline)
  trackedMs: number; // time tracked with a baseline
  filtered: number; // brief leans the drift filter ignored
  focusMin: number; // completed sprint minutes
}

export const PLANT_IDS = ["sunny", "succulent", "lavender", "monstera", "bonsai", "fern", "sakura", "cactus"] as const;
export type PlantId = (typeof PLANT_IDS)[number];

export interface PlantState {
  unlocked: boolean;
  growth: number; // 0–100
  completedAt: number | null; // reached 100%: crowned and on the Completed Shelf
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
  stats: Stats;
  drops: number;
  acorns: number;
  guideSeen: boolean;
  /** Aligned time not yet turned into a Drop. */
  dropProgressMs: number;
  xp: number; // total; the level is derived from it (economy.levelOf)
  plants: Record<PlantId, PlantState>;
  activePlant: PlantId;
  sprint: Sprint;
  streak: Streak;
  // Phase 3 (badges, check-ins) adds its fields here, with defaults below.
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

export const defaultState = (): AppState => ({
  version: 1,
  baseline: null,
  settings: { graceSec: 5, chimes: false, mirror: true, showLandmarks: true, pageNudges: true, osNudges: true, demoMode: false },
  stats: { alignedMs: 0, trackedMs: 0, filtered: 0, focusMin: 0 },
  drops: 0,
  acorns: 0,
  guideSeen: false,
  dropProgressMs: 0,
  xp: 0,
  plants: Object.fromEntries(PLANT_IDS.map((id) => [id, { unlocked: id === "sunny", growth: 0, completedAt: null }])) as Record<PlantId, PlantState>,
  activePlant: "sunny",
  sprint: { label: "Work", minutes: 15, startedAt: null, endsAt: null, startAlignedMs: 0, startTrackedMs: 0, last: null },
  streak: { count: 0, best: 0, lastDay: null, days: [] },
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
    plants: Object.fromEntries(PLANT_IDS.map((id) => [id, { ...d.plants[id], ...saved.plants?.[id] }])) as Record<PlantId, PlantState>,
    activePlant: saved.activePlant && PLANT_IDS.includes(saved.activePlant) ? saved.activePlant : d.activePlant,
    sprint: { ...d.sprint, ...saved.sprint },
    streak: { ...d.streak, ...saved.streak },
  };
}

export function applyPatch(s: AppState, p: StatePatch): AppState {
  const next = { ...s, settings: { ...s.settings, ...p.settings } };
  if (p.baseline !== undefined) next.baseline = p.baseline;
  if (p.guideSeen !== undefined) next.guideSeen = p.guideSeen;
  return next;
}

const fin = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function applyAdd(s: AppState, a: StateAdd): AppState {
  const stats = { ...s.stats };
  for (const k of Object.keys(a.stats ?? {}) as (keyof Stats)[]) stats[k] = fin(stats[k]) + fin(a.stats![k]);
  return { ...s, stats, drops: fin(s.drops) + fin(a.drops), acorns: fin(s.acorns) + fin(a.acorns) };
}

// ---------- Storage (service worker only) ----------

export async function readStored(): Promise<AppState> {
  const got = await chrome.storage.local.get(STORAGE_KEY);
  return withDefaults(got[STORAGE_KEY] as Partial<AppState> | undefined);
}

export function writeStored(s: AppState): Promise<void> {
  return chrome.storage.local.set({ [STORAGE_KEY]: s });
}
