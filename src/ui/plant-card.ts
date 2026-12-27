// Home → the active plant: growth, watering, the level bar, Posture Flow, and a plant that mirrors your posture live.

import type { Status } from "../core/drift.ts";
import { DROP_EVERY_MS, levelOf, masteryLabel, nextFlowInfo, plantBlooms, PLANTS, plantStage, type GameAction } from "../core/economy.ts";
import { PLANT_IDS, type AppState, type PlantId } from "../core/state.ts";
import { replay } from "./hugo.ts";
import { hydrateIcons, icon, type IconName } from "./icons.ts";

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

export function mountPlantCard(act: (a: GameAction) => void, onGoGarden?: () => void) {
  const $ = (id: string) => document.getElementById(id)!;
  const card = $("plant-card");
  const els = {
    name: $("plant-name"),
    level: $("level"),
    stageName: $("plant-stage-name"),
    meta: $("plant-meta"),
    stage: $("plant-stage"),
    crown: $("plant-crown"),
    flowPill: $("flow-pill"),
    flowText: $("flow-text"),
    art: $("plant-art"),
    rain: $("plant-rain"),
    burst: $("bloom-burst"),
    mood: $("plant-mood"),
    growthFill: $("growth-fill"),
    growthPct: $("growth-pct"),
    water: $("water") as HTMLButtonElement,
    jarLabel: $("jar-label"),
    nextBtn: $("next-plant-btn") as HTMLButtonElement,
  };
  let shown: PlantId | null = null;
  let nextUnlock: PlantId | null = null;
  let nextRebloom: PlantId | null = null;

  els.water.addEventListener("click", () => act({ type: "water" }));
  els.nextBtn.addEventListener("click", () => {
    if (nextUnlock) act({ type: "unlock", plant: nextUnlock });
    else if (nextRebloom) act({ type: "rebloom", plant: nextRebloom });
    else onGoGarden?.();
  });

  function spawnBurst(kind: "bloom" | "flow" = "bloom") {
    const symbols: IconName[] = kind === "flow" ? ["sun", "sparkle", "acorn"] : ["sparkle", "crown", "acorn", "leaf"];
    for (let i = 0; i < 8; i++) {
      const p = document.createElement("span");
      p.className = "petal";
      p.innerHTML = icon(symbols[i % symbols.length]);
      const angle = (i / 8) * Math.PI * 2;
      const dist = 36 + (i % 3) * 18;
      p.style.setProperty("--tx", `${Math.cos(angle) * dist}px`);
      p.style.setProperty("--ty", `${Math.sin(angle) * dist - 14}px`);
      p.style.animationDelay = `${(i % 4) * 0.04}s`;
      els.burst.append(p);
      setTimeout(() => p.remove(), 1100);
    }
  }

  return {
    render(s: AppState) {
      const id = s.activePlant;
      const info = PLANTS[id];
      const p = s.plants[id];
      const blooms = plantBlooms(p);
      const grown = p.growth >= 99.9 && p.completedAt !== null;
      const activeTierLabel = grown ? masteryLabel(blooms) : masteryLabel(blooms + 1);
      if (shown !== id) {
        shown = id;
        els.art.innerHTML = icon(PLANT_ICON[id], info.name);
      }
      els.name.textContent = activeTierLabel ? `${activeTierLabel} ${info.name}` : info.name;

      const stage = plantStage(p.growth);
      els.stageName.textContent = stage.label;
      els.art.style.setProperty("--grow", String(0.55 + (0.45 * p.growth) / 100));
      els.growthFill.style.transform = `scaleX(${p.growth / 100})`;
      els.growthPct.textContent = `${Math.floor(p.growth)}%`;
      card.classList.toggle("grown", grown);
      els.crown.hidden = !grown;

      const step = 100 / info.waters;
      const left = Math.ceil((100 - p.growth) / step - 1e-6);
      els.water.title = grown ? "Fully grown" : `${left} watering${left === 1 ? "" : "s"} to full bloom`;
      els.water.disabled = grown || s.drops < 1;
      els.water.classList.toggle("ready", !grown && s.drops >= 1);

      const lv = levelOf(s.xp);
      els.level.textContent = `Lv. ${lv.level}`;
      els.meta.title = `Level ${lv.level}: ${lv.into} / ${lv.need} XP to the next`;

      // Posture Flow pill: visible whenever you're building a comfy streak!
      const flowMs = s.flowMs || 0;
      const showFlow = flowMs >= 5000;
      els.flowPill.hidden = !showFlow;
      if (showFlow) {
        const nf = nextFlowInfo(flowMs, s.flowTier || 0);
        const leftMin = Math.ceil(nf.leftMs / 1000);
        const mm = Math.floor(leftMin / 60);
        const ss = String(leftMin % 60).padStart(2, "0");
        els.flowPill.classList.toggle("golden", nf.tier >= 1);
        els.flowText.textContent =
          nf.tier >= 1
            ? `Flow ×${nf.tier + 1} · +${nf.nextAcorns} in ${mm}:${ss}`
            : `Flow · +${nf.nextAcorns} in ${mm}:${ss}`;
        els.flowPill.title = `Uninterrupted comfy sitting! Next bonus: +${nf.nextDrops} Drop, +${nf.nextAcorns} Acorns`;
      }
      els.stage.classList.toggle("in-flow", (s.flowTier || 0) >= 1 && els.stage.dataset.posture === "aligned");

      // The next Drop, as comfy-sitting time still to go (it only fills while aligned).
      const leftSec = Math.max(0, Math.ceil((DROP_EVERY_MS - (s.dropProgressMs || 0)) / 1000));
      els.jarLabel.textContent = grown
        ? "In full bloom! Start a Golden re-bloom or visit the Garden."
        : `Next Drop in ${Math.floor(leftSec / 60)}:${String(leftSec % 60).padStart(2, "0")} of comfy sitting`;

      // Never a dead end: unlock next plant, jump to Garden, or start a Golden/Starlit re-bloom!
      const affordable = PLANT_IDS.find((pid) => !s.plants[pid].unlocked && s.acorns >= PLANTS[pid].cost) ?? null;
      const anyUngrown = PLANT_IDS.some((pid) => s.plants[pid].growth < 99.9);
      nextUnlock = grown ? affordable : null;
      nextRebloom = grown && !affordable && !anyUngrown ? id : null;
      if (grown && affordable) {
        const nextInfo = PLANTS[affordable];
        els.nextBtn.hidden = false;
        els.nextBtn.innerHTML = `<span class="i sm" data-icon="acorn"></span>Unlock ${nextInfo.name} · ${nextInfo.cost}`;
        hydrateIcons(els.nextBtn);
      } else if (grown && anyUngrown) {
        els.nextBtn.hidden = false;
        els.nextBtn.innerHTML = `<span class="i sm" data-icon="leaf"></span>Pick next plant in Garden`;
        hydrateIcons(els.nextBtn);
      } else if (grown) {
        const tierLabel = masteryLabel(blooms + 1);
        els.nextBtn.hidden = false;
        els.nextBtn.innerHTML = `<span class="i sm" data-icon="sparkle"></span>Grow ${tierLabel} ${info.name}`;
        hydrateIcons(els.nextBtn);
      } else {
        els.nextBtn.hidden = true;
      }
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

    celebrate(kind: "bloom" | "flow" = "bloom") {
      spawnBurst(kind);
    },
  };
}
