// Hugo the owl: his portrait (which moves with his mood), and a speech bubble that doesn't nag.

import type { Reason } from "../core/metrics.ts";

export type Mood = "happy" | "calm" | "concerned" | "sleepy" | "cheer";

/** Hugo's portrait (art/hugo-source.png → public/hugo/hugo.png). His mood shows through motion and the backdrop tint in styles.css. */
export const HUGO_IMG = "/hugo/hugo.png";

export function faceHtml(_mood?: Mood): string {
  return `<img class="hugo-img" src="${HUGO_IMG}" alt="" draggable="false" />`;
}

export const LINES = {
  idle: "Hoo! Start the camera and I'll keep you company.",
  loading: "Waking up my owl eyes… (the first load takes a few seconds)",
  noPose: "I can't quite see your shoulders. Is the camera at eye level?",
  needBaseline: "Get comfy, then tap Calibrate Baseline so I learn your normal.",
  calibrated: "Got it! That's your comfy normal. If you move your screen or chair, recalibrate.",
  aligned: ["Looking settled. Your plant likes this.", "Nice and easy. Keep it relaxed.", "Comfy and upright. Perfect."],
  recovered: ["Nice reset! Your plant perked right up.", "There you are. Lovely.", "Back to comfy. Hoo-ray!"],
  reasons: {
    close: "Leaning close to the screen? Ease your chin gently back.",
    drop: "Head drifting down? Let it float back up over your shoulders.",
    tilt: "One shoulder's dipping. Let both settle evenly.",
    slump: "Sliding down in your seat? Scoot your hips back and sit tall.",
    hunch: "Shoulders creeping up toward your ears? Let them soften down.",
    forward: "Head drifting ahead of your shoulders? Glide it gently back.",
  } satisfies Record<Reason, string>,
  tips: [
    "Try a slow shoulder roll: up, back, down. Three times.",
    "Feet flat on the floor makes sitting upright easier.",
    "Every 20 minutes, look at something 20 feet away for 20 seconds.",
    "A tiny pillow behind your lower back can make upright feel lazy.",
    "Bring the screen to you, not you to the screen.",
    "Unclench your jaw and drop your shoulders. Better?",
  ],
};

export const pick = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

export class Hugo {
  private lastSaid = 0;
  private tipIndex = Math.floor(Math.random() * LINES.tips.length);

  private face: HTMLElement;
  private msg: HTMLElement;

  constructor(face: HTMLElement, msg: HTMLElement) {
    this.face = face;
    this.msg = msg;
    this.mood("calm");
  }

  mood(m: Mood) {
    if (this.face.dataset.mood === m) return;
    this.face.dataset.mood = m;
    if (!this.face.querySelector(".hugo-img")) this.face.innerHTML = faceHtml(m);
  }

  /** Say something now (for user-triggered or important moments). */
  say(text: string | readonly string[], mood?: Mood) {
    const line = typeof text === "string" ? text : pick(text);
    if (mood) this.mood(mood);
    this.lastSaid = Date.now();
    if (this.msg.textContent === line) return;
    this.msg.textContent = line;
    replay(this.msg.closest(".bubble"), "pop");
  }

  /** Say something only if Hugo hasn't spoken recently, so he never nags. */
  maybeSay(text: string | readonly string[], mood?: Mood, quietMs = 8000) {
    if (Date.now() - this.lastSaid < quietMs) {
      if (mood) this.mood(mood);
      return;
    }
    this.say(text, mood);
  }

  tip() {
    this.tipIndex = (this.tipIndex + 1) % LINES.tips.length;
    this.say(LINES.tips[this.tipIndex], "happy");
    replay(this.face, "wiggle");
  }
}

/** Restart a one-shot CSS animation class on an element. */
export function replay(el: Element | null, cls: string) {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth; // force reflow so the animation restarts
  el.classList.add(cls);
  el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
}
