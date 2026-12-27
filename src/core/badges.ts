// The 10 badges. Pure: each one is a goal measured from AppState, so progress and awarding can't disagree.

import type { GameEvent, Outcome } from "./economy.ts";
import { PLANT_IDS, type AppState, type BadgeId } from "./state.ts";

export interface BadgeInfo {
  id: BadgeId;
  name: string;
  how: string;
  acorns: number;
  /** How far along the goal is. Earned once `have` reaches `need`. */
  progress: (s: AppState) => { have: number; need: number };
}

const MIN = 60_000;
const alignedMinutes = (need: number) => (s: AppState) => ({ have: s.stats.alignedMs / MIN, need });
const grown = (s: AppState) => PLANT_IDS.filter((id) => s.plants[id].completedAt !== null).length;

/** Steady Shoulders: a sprint at least this long, aligned at least this much. */
const STEADY = { minutes: 5, pct: 0.8 };

export const BADGES: readonly BadgeInfo[] = [
  { id: "calibration", name: "First Calibration", how: "Teach Hugo your comfy upright", acorns: 5, progress: (s) => ({ have: s.baseline ? 1 : 0, need: 1 }) },
  { id: "spark", name: "10-Minute Spark", how: "Sit comfy for 10 minutes in total", acorns: 5, progress: alignedMinutes(10) },
  { id: "flow", name: "30-Minute Flow", how: "Sit comfy for 30 minutes in total", acorns: 10, progress: alignedMinutes(30) },
  { id: "hour", name: "Hour Hero", how: "Sit comfy for an hour in total", acorns: 20, progress: alignedMinutes(60) },
  { id: "bloom", name: "First Bloom", how: "Grow a plant to 100%", acorns: 10, progress: (s) => ({ have: grown(s), need: 1 }) },
  { id: "thumb", name: "Green Thumb", how: "Grow 3 plants to 100%", acorns: 25, progress: (s) => ({ have: grown(s), need: 3 }) },
  {
    id: "steady",
    name: "Steady Shoulders",
    how: "Finish a sprint of 5+ minutes, comfy for 80% of it",
    acorns: 15,
    progress: (s) => {
      const r = s.sprint.last;
      return { have: r && r.minutes >= STEADY.minutes && (r.alignedPct ?? 0) >= STEADY.pct ? 1 : 0, need: 1 };
    },
  },
  { id: "resetter", name: "Desk Resetter", how: "Finish 3 Desk Resets", acorns: 10, progress: (s) => ({ have: s.deskReset.done, need: 3 }) },
  { id: "habit", name: "Check-In Habit", how: "Check in with Hugo 3 days in a row", acorns: 10, progress: (s) => ({ have: s.streak.best, need: 3 }) },
  { id: "star", name: "Botanical Star", how: "Grow all 8 plants to 100%", acorns: 50, progress: (s) => ({ have: grown(s), need: PLANT_IDS.length }) },
];

/** Hands out every badge whose goal is met and that wasn't earned before. Badges are never taken away. */
export function awardBadges(s: AppState, now: number): Outcome {
  const events: GameEvent[] = [];
  const badges = { ...s.badges };
  let acorns = s.acorns;
  for (const b of BADGES) {
    if (badges[b.id] !== undefined) continue;
    const { have, need } = b.progress(s);
    if (have < need) continue;
    badges[b.id] = now;
    acorns += b.acorns;
    events.push({ type: "badge", badge: b.id, acorns: b.acorns });
  }
  return events.length ? { state: { ...s, badges, acorns }, events } : { state: s, events };
}
