// Home → Buddy Streak: a daily check-in with Hugo, and the days in a row.

import { dayKey, daysBefore, streakNow, type GameAction } from "../core/economy.ts";
import type { AppState } from "../core/state.ts";
import { icon } from "./icons.ts";
import { replay } from "./hugo.ts";

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function mountStreakCard(act: (a: GameAction) => void) {
  const $ = (id: string) => document.getElementById(id)!;
  const card = $("streak-card");
  const els = {
    count: $("streak-count"),
    unit: $("streak-unit"),
    week: $("streak-week"),
    btn: $("checkin") as HTMLButtonElement,
  };

  els.btn.addEventListener("click", () => act({ type: "checkin" }));

  return {
    render(s: AppState) {
      const today = dayKey(new Date());
      const n = streakNow(s.streak, today);
      els.count.textContent = String(n);
      els.unit.textContent = n === 1 ? "day" : "days";
      card.title = `${n} ${n === 1 ? "day" : "days"} in a row${s.streak.best > 1 ? ` · best ${s.streak.best}` : ""}`;

      const days = new Set(s.streak.days);
      els.week.innerHTML = [6, 5, 4, 3, 2, 1, 0]
        .map((back) => {
          const key = daysBefore(today, back);
          const [y, m, d] = key.split("-").map(Number);
          const cls = `day${days.has(key) ? " on" : ""}${back === 0 ? " today" : ""}`;
          const name = WEEKDAY[new Date(y, m - 1, d).getDay()];
          return `<span class="${cls}" title="${back === 0 ? "Today" : name}${days.has(key) ? ", checked in" : ""}"><i></i></span>`;
        })
        .join("");

      const done = s.streak.lastDay === today;
      // Once today's check-in is done the button steps aside; the lit dot says it all.
      els.btn.hidden = done;
      els.btn.innerHTML = `<span class="i sm">${icon("owl")}</span>Check in`;
    },

    lit() {
      replay(card, "lit");
    },
  };
}
