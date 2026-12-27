// Today → Today's Goals: 3 daily posture & garden quests plus a Daily Harvest bonus.

import { DAILY_HARVEST, dayKey, questProgress } from "../core/economy.ts";
import type { AppState } from "../core/state.ts";
import { replay } from "./hugo.ts";
import { hydrateIcons, icon } from "./icons.ts";

export function mountQuestsCard() {
  const $ = (id: string) => document.getElementById(id)!;
  const els = {
    card: $("quests-card"),
    list: $("quests-list"),
    harvest: $("quests-harvest"),
  };
  let drawn = "";

  return {
    render(s: AppState) {
      const today = dayKey(new Date());
      const q = questProgress(s, today);
      const key = JSON.stringify(q);
      if (key === drawn) return;
      drawn = key;

      els.list.innerHTML = q.items
        .map(({ info, have, need, done }) => {
          const pct = Math.min(100, (have / need) * 100);
          const reward = `+${info.acorns} <span class="i sm" data-icon="acorn"></span>${info.drops ? ` +${info.drops} <span class="i sm" data-icon="drop"></span>` : ""}`;
          return `<div class="quest-row${done ? " done" : ""}">
            <span class="quest-check" aria-hidden="true">${done ? icon("check") : ""}</span>
            <div class="quest-main">
              <div class="row between">
                <span class="quest-title">${info.title}</span>
                <span class="quest-reward">${done ? "Done" : reward}</span>
              </div>
              <div class="quest-bar"><div style="transform: scaleX(${pct / 100})"></div></div>
            </div>
            <span class="quest-prog muted">${have}/${need}</span>
          </div>`;
        })
        .join("");
      hydrateIcons(els.list);

      els.card.classList.toggle("harvest-done", q.harvestClaimed);
      els.harvest.innerHTML = q.harvestClaimed
        ? `<span class="i sm" data-icon="check"></span> Harvest claimed`
        : `All 3: +${DAILY_HARVEST.acorns} <span class="i sm" data-icon="acorn"></span> +${DAILY_HARVEST.drops} <span class="i sm" data-icon="drop"></span>`;
      hydrateIcons(els.harvest);
    },

    celebrate() {
      replay(els.card, "done");
    },
  };
}
