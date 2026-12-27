// Garden: your Living Garden sanctuary (diorama + Garden Life + Decor + Skies), Nursery, Mist, and Golden Re-blooms.

import type { Status } from "../core/drift.ts";
import {
  DECOR,
  gardenTier,
  masteryLabel,
  MIST_COST,
  plantBlooms,
  PLANTS,
  plantStage,
  rebloomReward,
  SKIES,
  type GameAction,
} from "../core/economy.ts";
import { DECOR_IDS, PLANT_IDS, SKY_IDS, type AppState, type DecorId, type PlantId, type SkyId } from "../core/state.ts";
import { replay } from "./hugo.ts";
import { hydrateIcons, icon, type IconName } from "./icons.ts";
import { PLANT_ICON } from "./plant-card.ts";

const SKY_ICON: Record<SkyId, IconName> = { morning: "sun", sunset: "sunset", starry: "moon" };

export function mountGardenTab(act: (a: GameAction) => void) {
  const $ = (id: string) => document.getElementById(id)!;
  const els = {
    grid: $("garden-grid"),
    shelf: $("shelf"),
    count: $("shelf-count"),
    diorama: $("garden-diorama"),
    sky: $("diorama-sky"),
    life: $("diorama-life"),
    mistLayer: $("diorama-mist"),
    mistBtn: $("mist-btn") as HTMLButtonElement,
    caption: $("garden-caption"),
    lifeNext: $("garden-life-next"),
    masteryCard: $("mastery-card"),
    masteryGrid: $("mastery-grid"),
    skies: $("garden-skies"),
    decor: $("garden-decor"),
  };
  let drawn = "";
  let currentState: AppState | null = null;

  els.grid.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (btn) act({ type: btn.dataset.act as "select" | "unlock", plant: btn.dataset.plant as PlantId });
  });

  els.mistBtn.addEventListener("click", () => act({ type: "mist" }));

  els.masteryGrid.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-rebloom]");
    if (!btn) return;
    const plant = btn.dataset.rebloom as PlantId;
    const mode = btn.dataset.mode;
    act({ type: mode === "select" ? "select" : "rebloom", plant });
  });

  els.skies.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-sky]");
    if (!btn || !currentState) return;
    const sky = btn.dataset.sky as SkyId;
    const owned = currentState.unlockedSkies.includes(sky);
    act(owned ? { type: "sky:select", sky } : { type: "sky:buy", sky });
  });

  els.decor.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-decor]");
    if (btn) act({ type: "decor:buy", item: btn.dataset.decor as DecorId });
  });

  // Tap any plant in the Living Garden to make it bounce and show its story.
  els.shelf.addEventListener("click", (e) => {
    const spot = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-garden-plant]");
    if (!spot || !currentState) return;
    const id = spot.dataset.gardenPlant as PlantId;
    const info = PLANTS[id];
    const p = currentState.plants[id];
    const blooms = plantBlooms(p);
    replay(spot, "cheer");
    if (blooms >= 1 && p.growth >= 99.9) {
      const m = masteryLabel(blooms);
      els.caption.textContent = `${m ? `${m} ` : ""}${info.name} · ${info.note}!`;
    } else if (id === currentState.activePlant) {
      els.caption.textContent = `${info.name} is ${Math.floor(p.growth)}% grown (${plantStage(p.growth).label}).`;
    } else if (p.unlocked) {
      els.caption.textContent = `${info.name} is waiting in the nursery (${Math.floor(p.growth)}%).`;
    } else {
      const short = info.cost - currentState.acorns;
      els.caption.textContent =
        short <= 0 ? `${info.name} is ready to unlock below!` : `Empty pot for ${info.name} · needs ${short} more Acorns.`;
    }
  });

  const card = (s: AppState, id: PlantId) => {
    const info = PLANTS[id];
    const p = s.plants[id];
    const active = s.activePlant === id;
    const short = info.cost - s.acorns;
    const ready = !p.unlocked && short <= 0;
    const foot = !p.unlocked
      ? `<button class="btn block${ready ? " go" : ""}" data-act="unlock" data-plant="${id}" ${short > 0 ? "disabled" : ""}
           aria-label="Unlock ${info.name} for ${info.cost} Acorns"><span class="i sm" data-icon="acorn"></span>Unlock · ${info.cost}</button>`
      : active
        ? `<span class="growing"><span class="i sm" data-icon="check"></span>Growing now</span>`
        : `<button class="btn block" data-act="select" data-plant="${id}" aria-label="Grow ${info.name}">Grow this</button>`;
    const stage = plantStage(p.growth);
    const sub = p.unlocked
      ? `${stage.label} · ${Math.floor(p.growth)}%`
      : ready
        ? `Ready! +${info.reward} on bloom`
        : `${short} more Acorn${short === 1 ? "" : "s"}`;
    return `<div class="card g-card${active ? " active" : ""}${p.unlocked ? "" : " locked"}${ready ? " unlockable" : ""}" role="listitem">
      <div class="g-art">${icon(PLANT_ICON[id])}${p.unlocked ? "" : `<span class="g-lock">${icon("lock")}</span>`}</div>
      <h3>${info.name}</h3>
      <div class="muted">${sub}</div>
      ${p.unlocked ? `<div class="growth" aria-hidden="true"><div style="transform: scaleX(${p.growth / 100})"></div></div>` : ""}
      ${foot}
    </div>`;
  };

  function renderDiorama(s: AppState, doneCount: number) {
    const tier = gardenTier(s);
    els.diorama.dataset.blooms = String(doneCount);
    els.diorama.dataset.sky = s.gardenSky;

    const skyMain = s.gardenSky === "starry" ? `<span class="sky-sun sky-moon">${icon("moon")}</span>` : `<span class="sky-sun">${icon("sun")}</span>`;
    const skyStars = s.gardenSky === "starry" ? `<span class="night-stars"><i></i><i></i><i></i><i></i><i></i></span>` : "";
    els.sky.innerHTML = `
      ${skyMain}
      ${skyStars}
      <span class="sky-beam" aria-hidden="true"></span>
      <span class="sky-cloud c1"></span>
      <span class="sky-cloud c2"></span>
      <span class="sky-drizzle" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    `;

    // Garden Life visitors + bought Decor rendered live inside the diorama!
    const life: string[] = [];
    if (doneCount >= 1) life.push(`<span class="visitor butterfly">${icon("butterfly")}</span>`);
    if (doneCount >= 2) life.push(`<span class="visitor clover-row"><i></i><i></i><i></i></span>`);
    if (doneCount >= 4) life.push(`<span class="visitor fairy-lights">${"<i></i>".repeat(7)}</span>`);
    if (doneCount >= 6) life.push(`<span class="visitor bird">${icon("bird")}</span>`);
    if (doneCount >= 8) life.push(`<span class="visitor stars">${`<span class="st">${icon("sparkle")}</span>`.repeat(3)}</span>`);
    if (s.decor.includes("lantern")) life.push(`<span class="decor-prop p-lantern">${icon("lantern")}</span>`);
    if (s.decor.includes("chime")) life.push(`<span class="decor-prop p-chime">${icon("chime")}</span>`);
    if (s.decor.includes("birdbath")) life.push(`<span class="decor-prop p-birdbath">${icon("birdbath")}</span>`);
    if (s.decor.includes("cat")) life.push(`<span class="decor-prop p-cat">${icon("cat")}</span>`);
    els.life.innerHTML = life.join("");

    // Tiered windowsill slots for all 8 plants
    const slots = PLANT_IDS.map((id) => {
      const p = s.plants[id];
      const info = PLANTS[id];
      const blooms = plantBlooms(p);
      if (blooms >= 1) {
        const tierCls = blooms >= 3 ? " starlit" : blooms >= 2 ? " golden" : "";
        const regrowCls = p.growth < 99.9 && id === s.activePlant ? " regrowing" : "";
        const mLabel = masteryLabel(blooms);
        return `<button type="button" class="shelf-plant bloomed${tierCls}${regrowCls}" data-garden-plant="${id}" title="${mLabel ? `${mLabel} ` : ""}${info.name} (${info.note})">
          <span class="shelf-crown">${icon("crown")}</span>
          ${icon(PLANT_ICON[id], info.name)}
        </button>`;
      }
      if (id === s.activePlant) {
        const scale = (0.58 + (0.42 * p.growth) / 100).toFixed(2);
        return `<button type="button" class="shelf-plant growing" data-garden-plant="${id}" title="${info.name} · ${Math.floor(p.growth)}% grown" style="--spot-grow: ${scale}">
          <span class="spot-ring" aria-hidden="true"></span>
          ${icon(PLANT_ICON[id], info.name)}
        </button>`;
      }
      if (p.unlocked) {
        return `<button type="button" class="shelf-plant waiting" data-garden-plant="${id}" title="${info.name} · ${Math.floor(p.growth)}% grown">
          ${icon(PLANT_ICON[id], info.name)}
        </button>`;
      }
      return `<button type="button" class="shelf-plant empty" data-garden-plant="${id}" title="${info.name} · unlock for ${info.cost} Acorns">
        ${icon("pot")}
      </button>`;
    });
    els.shelf.innerHTML = slots.join("");

    if (doneCount === 0) {
      els.caption.textContent = "Water your active plant to 100% so it blooms into your garden.";
    } else if (doneCount === PLANT_IDS.length) {
      els.caption.textContent = "All 8 plants in bloom! Re-grow Golden editions or Mist your garden.";
    } else {
      els.caption.textContent = `${doneCount} plant${doneCount === 1 ? "" : "s"} thriving here. Tap any plant to say hi!`;
    }

    if (tier.next) {
      const need = tier.next.blooms - doneCount;
      els.lifeNext.innerHTML = `<span class="i sm" data-icon="sparkle"></span> <b>${tier.current ? tier.current.name : "Quiet Sill"}</b> · ${need} more bloom${need === 1 ? "" : "s"} for ${tier.next.unlock}`;
    } else {
      els.lifeNext.innerHTML = `<span class="i sm" data-icon="crown"></span> <b>${tier.current?.name ?? "Starlight Sanctuary"}</b> · All Garden Life unlocked!`;
    }
    hydrateIcons(els.lifeNext);

    els.mistBtn.hidden = doneCount === 0;
    els.mistBtn.disabled = s.drops < MIST_COST;
  }

  function renderMastery(s: AppState, done: PlantId[]) {
    els.masteryCard.hidden = done.length === 0;
    if (done.length === 0) return;
    els.masteryGrid.innerHTML = done
      .map((id) => {
        const p = s.plants[id];
        const info = PLANTS[id];
        const blooms = plantBlooms(p);
        const active = s.activePlant === id && p.growth < 99.9;
        const nextTier = blooms + 1;
        const nextLabel = masteryLabel(nextTier);
        const reward = rebloomReward(id, nextTier);
        const label = masteryLabel(blooms) || "Classic";
        const btn = active
          ? `<span class="growing"><span class="i sm" data-icon="check"></span>Growing (${Math.floor(p.growth)}%)</span>`
          : p.growth < 99.9
            ? `<button class="btn block" data-rebloom="${id}" data-mode="select">Resume (${Math.floor(p.growth)}%)</button>`
            : `<button class="btn block warm" data-rebloom="${id}" data-mode="rebloom">Grow ${nextLabel} · +${reward} <span class="i sm" data-icon="acorn"></span></button>`;
        return `<div class="mastery-item${active ? " active" : ""}">
          <div class="row">
            <span class="m-art">${icon(PLANT_ICON[id])}</span>
            <div class="m-info">
              <div class="m-name">${info.name}</div>
              <div class="muted">${label} · ${blooms}× bloomed</div>
            </div>
          </div>
          ${btn}
        </div>`;
      })
      .join("");
    hydrateIcons(els.masteryGrid);
  }

  function renderShop(s: AppState) {
    els.skies.innerHTML = SKY_IDS.map((sky) => {
      const info = SKIES[sky];
      const owned = s.unlockedSkies.includes(sky);
      const active = s.gardenSky === sky;
      const canBuy = !owned && s.acorns >= info.cost;
      const label = active ? `${info.name} ✓` : owned ? info.name : `${info.name} · ${info.cost}`;
      return `<button class="chip sky-chip${canBuy ? " ready" : ""}" data-sky="${sky}" aria-pressed="${active}" ${!owned && !canBuy ? "disabled" : ""} title="${info.note}">
        <span class="i sm" data-icon="${SKY_ICON[sky]}"></span>${label}${owned ? "" : ` <span class="i sm" data-icon="acorn"></span>`}
      </button>`;
    }).join("");
    hydrateIcons(els.skies);

    els.decor.innerHTML = DECOR_IDS.map((item) => {
      const info = DECOR[item];
      const owned = s.decor.includes(item);
      const canBuy = !owned && s.acorns >= info.cost;
      return `<div class="decor-item${owned ? " owned" : ""}${canBuy ? " ready" : ""}">
        <div class="row">
          <span class="d-art">${icon(item)}</span>
          <div class="d-info">
            <div class="d-name">${info.name}</div>
            <div class="muted">${info.note}</div>
          </div>
        </div>
        ${
          owned
            ? `<span class="decor-owned muted"><span class="i sm" data-icon="check"></span>In garden</span>`
            : `<button class="btn block${canBuy ? " go" : ""}" data-decor="${item}" ${canBuy ? "" : "disabled"}><span class="i sm" data-icon="acorn"></span>Add · ${info.cost}</button>`
        }
      </div>`;
    }).join("");
    hydrateIcons(els.decor);
  }

  return {
    setPosture(status: Status | "idle") {
      if (els.diorama.dataset.posture === status) return;
      els.diorama.dataset.posture = status;
    },

    mist() {
      for (let i = 0; i < 6; i++) {
        const d = document.createElement("span");
        d.className = "mist-drop";
        d.innerHTML = icon("drop");
        d.style.left = `${12 + i * 15}%`;
        d.style.animationDelay = `${(i % 3) * 0.1}s`;
        els.mistLayer.append(d);
        setTimeout(() => d.remove(), 1100);
      }
      replay(els.diorama, "misted");
    },

    render(s: AppState) {
      currentState = s;
      // The state changes every few seconds while tracking; only redraw when the garden itself did, so focus stays put.
      const key = JSON.stringify([s.plants, s.activePlant, s.acorns, s.drops, s.decor, s.gardenSky, s.unlockedSkies]);
      if (key === drawn) return;
      drawn = key;
      const focused = (document.activeElement as HTMLElement | null)?.dataset.plant;

      const done = PLANT_IDS.filter((id) => plantBlooms(s.plants[id]) >= 1);
      const growing = PLANT_IDS.filter((id) => plantBlooms(s.plants[id]) === 0);
      els.grid.innerHTML = growing.length
        ? growing.map((id) => card(s, id)).join("")
        : `<p class="muted all-done">Every plant has bloomed! Grow Golden editions or decorate below.</p>`;
      hydrateIcons(els.grid);
      if (focused) els.grid.querySelector<HTMLElement>(`button[data-plant="${focused}"]`)?.focus();

      els.count.textContent = `${done.length} of ${PLANT_IDS.length}`;
      renderDiorama(s, done.length);
      renderMastery(s, done);
      renderShop(s);
    },
  };
}
