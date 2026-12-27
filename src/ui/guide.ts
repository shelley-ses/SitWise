// The in-panel guide: how SitWise works, in five short steps. It opens by itself the first time, and from
// Settings → Replay guide. The dialog is built here, not in the HTML, so the extension and the web demo share it.

import { hydrateIcons, type IconName } from "./icons.ts";
import { HUGO_IMG, replay } from "./hugo.ts";

interface Step {
  /** "hugo" shows his portrait instead of an icon. */
  icon: IconName | "hugo";
  title: string;
  points: string[];
}

const STEPS: Step[] = [
  {
    icon: "hugo",
    title: "Hoo! I'm Hugo",
    points: [
      "I keep you company while you sit at your desk.",
      "Your plant grows while you sit comfy, and droops a little when you slouch.",
      "Your camera picture stays on this computer. Nothing is recorded or uploaded.",
    ],
  },
  {
    icon: "chat",
    title: "I only speak up gently",
    points: [
      "Quick leans, like reaching for water, are ignored.",
      "If a slouch lasts, I send a quiet nudge. You can change how in Settings.",
      "You can close this panel. While the icon says \"on\", I'm still watching. The stop button turns the camera off.",
    ],
  },
  {
    icon: "can",
    title: "Grow your garden",
    points: [
      "Each minute of comfy sitting earns a Water Drop. Tap Water to grow your plant.",
      "Focus sprints, daily check-ins and Desk Resets earn Acorns.",
      "Spend Acorns on new plants in the Garden tab.",
    ],
  },
  {
    icon: "camera",
    title: "Set up your camera",
    points: [
      "Put it at eye level, about an arm's length away.",
      "Keep your head and both shoulders in view, with some light on your face.",
      "Leave it in one spot.",
    ],
  },
  {
    icon: "target",
    title: "Calibrate, so I learn your normal",
    points: [
      "Sit in your own comfy upright pose for 2 seconds.",
      "Then show me your usual slouch for 3 seconds. You can skip this part.",
      "If you move your screen, camera or chair, tap Calibrate again.",
    ],
  },
];

export interface GuideOptions {
  /** The last button's text, read when that step shows. */
  finalLabel: () => string;
  /** The guide closed. `finished` = with the last button, not Skip or Escape. */
  onClose: (finished: boolean) => void;
}

export function mountGuide({ finalLabel, onClose }: GuideOptions) {
  const dialog = document.createElement("dialog");
  dialog.className = "guide-dialog";
  dialog.id = "guide-dialog";
  dialog.setAttribute("aria-labelledby", "guide-title");
  dialog.innerHTML = `
    <div class="row between">
      <span class="muted" id="guide-count"></span>
      <button class="link" id="guide-skip">Skip</button>
    </div>
    <div class="guide-step" id="guide-step" aria-live="polite"></div>
    <div class="guide-dots" aria-hidden="true">${STEPS.map(() => "<span></span>").join("")}</div>
    <div class="guide-actions">
      <button class="btn" id="guide-back">Back</button>
      <button class="btn go" id="guide-next"></button>
    </div>
    <p class="fineprint">For everyday desk awareness. Not a medical device.</p>`;
  document.body.append(dialog);

  const $ = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>(`#${id}`)!;
  const step = $("guide-step");
  const back = $<HTMLButtonElement>("guide-back");
  const next = $<HTMLButtonElement>("guide-next");
  let at = 0;
  let open = false;

  function render() {
    const s = STEPS[at];
    step.innerHTML = `
      ${s.icon === "hugo" ? `<img class="guide-hugo" src="${HUGO_IMG}" alt="" />` : `<span class="i xl" data-icon="${s.icon}"></span>`}
      <h2 id="guide-title">${s.title}</h2>
      <ul class="checklist">${s.points.map((p) => `<li>${p}</li>`).join("")}</ul>`;
    hydrateIcons(step);
    replay(step, "pop");
    $("guide-count").textContent = `${at + 1} of ${STEPS.length}`;
    dialog.querySelectorAll(".guide-dots span").forEach((d, i) => d.classList.toggle("on", i === at));
    back.hidden = at === 0;
    next.textContent = at === STEPS.length - 1 ? finalLabel() : "Next";
  }

  // Done right here, not in the dialog's close event, which Chrome can hold back (see desk-reset.ts).
  function end(finished: boolean) {
    if (!open) return;
    open = false;
    dialog.close();
    onClose(finished);
  }

  next.addEventListener("click", () => {
    if (at === STEPS.length - 1) return end(true);
    at++;
    render();
  });
  back.addEventListener("click", () => {
    at = Math.max(0, at - 1);
    render();
    if (at === 0) next.focus(); // Back just disappeared
  });
  $("guide-skip").addEventListener("click", () => end(false));
  // The Escape key. A late close event from last time must not shut a guide that has been opened again.
  dialog.addEventListener("close", () => {
    if (!dialog.open) end(false);
  });

  return {
    open() {
      if (open) return;
      open = true;
      at = 0;
      render();
      dialog.showModal();
      next.focus();
    },
  };
}
