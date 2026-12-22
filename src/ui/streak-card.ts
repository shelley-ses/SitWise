// Home → Buddy Streak: a daily check-in with Hugo, and the days in a row.

import { dayKey, daysBefore, streakNow, type GameAction } from "../core/economy.ts";
import type { AppState } from "../core/state.ts";
import { icon } from "./icons.ts";
import { replay } from "./hugo.ts";

const WEEKDAY = ["S", "M", "T", "W", "T", "F", "S"];

export function mountStreakCard(act: (a: GameAction) => void) {
  const $ = (id: string) => document.getElementById(id)!;
  const card = $("streak-card");
  const els = {
    count: $("streak-count"),
    unit: $("streak-unit"),
    best: $("streak-best"),
    week: $("streak-week"),
    btn: $("checkin") as HTMLButtonElement,
  };

  els.btn.addEventListener("click", () => act({ type: "checkin" }));

  return {
    render(s: AppState) {
      const today = dayKey(new Date());
      const n = streakNow(s.streak, today);
      els.count.textContent = String(n);
      els.unit.textContent = n === 1 ? "day in a row" : "days in a row";
      els.best.textContent = s.streak.best > 1 ? `Best: ${s.streak.best}` : "";

      const days = new Set(s.streak.days);
      els.week.innerHTML = [6, 5, 4, 3, 2, 1, 0]
        .map((back) => {
          const key = daysBefore(today, back);
          const [y, m, d] = key.split("-").map(Number);
          const cls = `day${days.has(key) ? " on" : ""}${back === 0 ? " today" : ""}`;
          return `<span class="${cls}" title="${key}"><i></i>${WEEKDAY[new Date(y, m - 1, d).getDay()]}</span>`;
        })
        .join("");

      const done = s.streak.lastDay === today;
      els.btn.disabled = done;
      els.btn.innerHTML = done
        ? `<span class="i sm">${icon("check")}</span>Checked in today. See you tomorrow!`
        : `<span class="i sm">${icon("owl")}</span>Check in with Hugo`;
    },

    lit() {
      replay(card, "lit");
    },
  };
}
