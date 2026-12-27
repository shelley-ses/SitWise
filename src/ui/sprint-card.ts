// Home → Focus Sprint: presets or a custom label, 1–120 minutes, Start / Reset / Customize.
// The service worker owns the timer (an alarm), so a sprint finishes on time even with this panel closed.

import { SPRINT_MAX, SPRINT_MIN, SPRINT_PRESETS, type GameAction } from "../core/economy.ts";
import type { AppState } from "../core/state.ts";
import { replay } from "./hugo.ts";

const fmt = (ms: number) => {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};

/** `onTimeUp`: the countdown hit zero here; ask the worker to settle it now rather than wait for the alarm. */
export function mountSprintCard(act: (a: GameAction) => void, onTimeUp: () => void) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const card = $("sprint-card");
  const els = {
    label: $("sprint-label"),
    time: $("sprint-time"),
    fill: $("sprint-fill"),
    start: $<HTMLButtonElement>("sprint-start"),
    reset: $<HTMLButtonElement>("sprint-reset"),
    custom: $<HTMLButtonElement>("sprint-custom"),
    form: $("sprint-form"),
    presets: $("sprint-presets"),
    name: $<HTMLInputElement>("sprint-name"),
    min: $<HTMLInputElement>("sprint-min"),
    minVal: $("sprint-min-val"),
    save: $<HTMLButtonElement>("sprint-save"),
    last: $("sprint-last"),
  };
  els.min.min = String(SPRINT_MIN);
  els.min.max = String(SPRINT_MAX);

  let s: AppState | null = null;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let askedFor: number | null = null; // the endsAt we already nudged the worker about
  let preset: string | null = null;

  els.presets.innerHTML = SPRINT_PRESETS.map((p) => `<button class="chip" type="button" data-preset="${p}" aria-pressed="false">${p}</button>`).join("");
  const pressChips = () =>
    els.presets.querySelectorAll<HTMLButtonElement>(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.preset === preset)));
  els.presets.addEventListener("click", (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLButtonElement>(".chip");
    if (!chip) return;
    preset = chip.dataset.preset!;
    els.name.value = "";
    pressChips();
  });
  els.name.addEventListener("input", () => {
    preset = null;
    pressChips();
  });
  els.min.addEventListener("input", () => (els.minVal.textContent = els.min.value));

  const openForm = () => {
    if (!s) return;
    const label = s.sprint.label;
    preset = (SPRINT_PRESETS as readonly string[]).includes(label) ? label : null;
    els.name.value = preset ? "" : label;
    els.min.value = String(s.sprint.minutes);
    els.minVal.textContent = els.min.value;
    pressChips();
    els.form.hidden = false;
    els.custom.setAttribute("aria-expanded", "true");
  };
  const closeForm = () => {
    els.form.hidden = true;
    els.custom.setAttribute("aria-expanded", "false");
  };

  els.custom.addEventListener("click", () => (els.form.hidden ? openForm() : closeForm()));
  els.save.addEventListener("click", () => {
    act({ type: "sprint:config", label: els.name.value.trim() || preset || "Focus", minutes: Number(els.min.value) });
    closeForm();
  });
  els.start.addEventListener("click", () => {
    closeForm();
    act({ type: "sprint:start" });
  });
  els.reset.addEventListener("click", () => act({ type: "sprint:reset" }));

  function tick() {
    if (!s) return;
    const sp = s.sprint;
    if (sp.endsAt === null || sp.startedAt === null) {
      els.time.textContent = fmt(sp.minutes * 60_000);
      els.fill.style.transform = "scaleX(0)";
      return;
    }
    const left = sp.endsAt - Date.now();
    els.time.textContent = fmt(left);
    els.fill.style.transform = `scaleX(${Math.min(1, 1 - left / (sp.endsAt - sp.startedAt))})`;
    if (left <= 0 && askedFor !== sp.endsAt) {
      askedFor = sp.endsAt;
      onTimeUp();
    }
  }

  return {
    render(next: AppState) {
      s = next;
      const sp = next.sprint;
      const running = sp.endsAt !== null;
      card.classList.toggle("running", running);
      els.label.textContent = sp.label;
      els.start.hidden = running;
      els.reset.hidden = !running;
      els.custom.disabled = running;
      if (running) els.form.hidden = true;
      els.custom.setAttribute("aria-expanded", String(!els.form.hidden));

      const r = sp.last;
      els.last.textContent = r
        ? `Last: ${r.label}, ${r.minutes} min${r.alignedPct !== null ? `, comfy ${Math.round(r.alignedPct * 100)}% of it` : ""} · +${r.drops} Drops, +${r.acorns} Acorns`
        : "Finish a sprint for bonus Drops and Acorns. Sitting comfy through it earns extra.";

      clearInterval(ticker);
      ticker = running ? setInterval(tick, 1000) : undefined;
      tick();
    },

    done() {
      replay(card, "done");
    },
  };
}
