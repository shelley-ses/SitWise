// Home → the active plant: growth, watering, the level bar, and a plant that mirrors your posture live.

import type { Status } from "../core/drift.ts";
import { DROP_EVERY_MS, levelOf, PLANTS, type GameAction } from "../core/economy.ts";
import type { AppState, PlantId } from "../core/state.ts";
import { replay } from "./hugo.ts";
import { icon, type IconName } from "./icons.ts";

export const PLANT_ICON: Record<PlantId, IconName> = {
  sunny: "sprout",
  succulent: "succulent",
  lavender: "lavender",
  monstera: "monstera",
  bonsai: "bonsai",
  fern: "fern",
  sakura: "sakura",
  cactus: "cactus",
};

const MOOD: Partial<Record<Status, string>> = { aligned: "Perky", drifting: "Wobbly", slouching: "Drooping" };

export function mountPlantCard(act: (a: GameAction) => void) {
  const $ = (id: string) => document.getElementById(id)!;
  const card = $("plant-card");
  const els = {
    name: $("plant-name"),
    level: $("level"),
    xpFill: $("xp-fill"),
    stage: $("plant-stage"),
    crown: $("plant-crown"),
    art: $("plant-art"),
    rain: $("plant-rain"),
    mood: $("plant-mood"),
    growthFill: $("growth-fill"),
    growthPct: $("growth-pct"),
    hint: $("growth-hint"),
    water: $("water") as HTMLButtonElement,
    jarFill: $("jar-fill"),
    jarLabel: $("jar-label"),
  };
  let shown: PlantId | null = null;

  els.water.addEventListener("click", () => act({ type: "water" }));

  return {
    render(s: AppState) {
      const id = s.activePlant;
      const info = PLANTS[id];
      const p = s.plants[id];
      if (shown !== id) {
        shown = id;
        els.art.innerHTML = icon(PLANT_ICON[id], info.name);
        els.name.textContent = info.name;
      }
      const grown = p.completedAt !== null;
      els.art.style.setProperty("--grow", String(0.55 + (0.45 * p.growth) / 100));
      els.growthFill.style.transform = `scaleX(${p.growth / 100})`;
      els.growthPct.textContent = `${Math.floor(p.growth)}%`;
      card.classList.toggle("grown", grown);
      els.crown.hidden = !grown;

      const step = 100 / info.waters;
      const left = Math.ceil((100 - p.growth) / step - 1e-6);
      els.hint.textContent = grown
        ? "Fully grown! New plants open in the Garden."
        : `${left} watering${left === 1 ? "" : "s"} to full bloom`;
      els.water.disabled = grown || s.drops < 1;
      els.water.classList.toggle("ready", !grown && s.drops >= 1);

      const lv = levelOf(s.xp);
      els.level.firstElementChild!.textContent = `Lv. ${lv.level}`;
      els.xpFill.style.transform = `scaleX(${lv.into / lv.need})`;
      els.level.title = `Level ${lv.level}: ${lv.into} / ${lv.need} XP to the next`;

      const jar = Math.min(1, (s.dropProgressMs || 0) / DROP_EVERY_MS);
      els.jarFill.style.transform = `scaleX(${jar})`;
      els.jarLabel.textContent = `Next Drop ${Math.floor(jar * 100)}% · fills while you sit comfy`;
    },

    /** The plant mirrors posture live: perky when aligned, drooping while slouching. */
    setPosture(status: Status | "idle") {
      if (els.stage.dataset.posture === status) return;
      els.stage.dataset.posture = status;
      els.mood.textContent = status === "idle" ? "" : (MOOD[status] ?? "");
    },

    watered() {
      replay(els.art, "watered");
      for (let i = 0; i < 3; i++) {
        const d = document.createElement("span");
        d.className = "fall";
        d.innerHTML = icon("drop");
        d.style.left = `calc(50% + ${(i - 1) * 16}px - 7px)`;
        d.style.animationDelay = `${i * 0.12}s`;
        els.rain.append(d);
        setTimeout(() => d.remove(), 1400);
      }
    },
  };
}
