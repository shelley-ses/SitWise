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

export interface AppState {
  version: 1;
  baseline: Baseline | null;
  settings: Settings;
  stats: Stats;
  drops: number;
  acorns: number;
  guideSeen: boolean;
  // Phases 2–3 (plants, badges, sprint, streak) add their fields here, with defaults below.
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
