// The 30s Desk Reset: a short guided stretch. The worker times it too, so the reward needs the full 30 seconds.

import { RESET_MS, type GameAction } from "../core/economy.ts";
import { replay } from "./hugo.ts";

const STEPS = [
  "Lift your shoulders up… and let them drop.",
  "Roll your shoulders slowly backwards.",
  "Look gently over one shoulder, then the other.",
  "Stretch both arms out in front of you.",
  "One slow breath in… and all the way out.",
];

export function mountDeskReset(act: (a: GameAction) => void) {
  const dialog = document.getElementById("reset-dialog") as HTMLDialogElement;
  const step = document.getElementById("reset-step")!;
  const ring = dialog.querySelector<SVGCircleElement>(".prog")!;
  const count = document.getElementById("reset-count")!;
  let ends = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let shown = -1;

  function tick() {
    const left = ends - Date.now();
    if (left <= 0) return end("reset:finish");
    count.textContent = String(Math.ceil(left / 1000));
    ring.style.strokeDashoffset = String((251.3 * left) / RESET_MS); // 251.3 = the ring's length, see .ring .prog
    const i = Math.min(STEPS.length - 1, Math.floor(((RESET_MS - left) / RESET_MS) * STEPS.length));
    if (i !== shown) {
      shown = i;
      step.textContent = STEPS[i];
      replay(step, "pop");
    }
  }

  // Done right here, not in the dialog's close event: Chrome holds that event back until the panel next draws a frame.
  function end(type: "reset:finish" | "reset:cancel") {
    if (!ends) return;
    ends = 0;
    clearInterval(timer);
    act({ type });
    dialog.close();
  }
  document.getElementById("reset-stop")!.addEventListener("click", () => end("reset:cancel"));
  dialog.addEventListener("close", () => end("reset:cancel")); // the Escape key

  return {
    open() {
      if (dialog.open) return;
      act({ type: "reset:start" });
      ends = Date.now() + RESET_MS;
      shown = -1;
      dialog.showModal();
      tick();
      timer = setInterval(tick, 200);
    },
    get running() {
      return dialog.open;
    },
  };
}
