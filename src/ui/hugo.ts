// Hugo the owl: his portrait (which moves with his mood), and a speech bubble that doesn't nag.

import type { Reason } from "../core/metrics.ts";
import { CHECKIN_ACORNS, PLANTS, type DenyReason, type GameEvent } from "../core/economy.ts";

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

const DENIED: Record<DenyReason, string | null> = {
  "no-drops": "No Drops yet. Sit comfy for a minute and one will appear.",
  "plant-grown": "This one's fully grown. New plants open in the Garden.",
  locked: "That plant is still locked.",
  "already-unlocked": null,
  "need-acorns": "Not quite enough Acorns yet. Sprints and check-ins earn them.",
  "sprint-running": "A sprint is running. Reset it first if you want to change it.",
  "checked-in": "We already checked in today. See you tomorrow!",
};

/** What Hugo says about a batch of garden events, the most exciting one first. Null = nothing worth a word. */
export function gameLine(events: GameEvent[]): { text: string; mood: Mood } | null {
  const find = <T extends GameEvent["type"]>(t: T) => events.find((e): e is Extract<GameEvent, { type: T }> => e.type === t);
  const level = find("level-up");
  const lv = level ? ` And you reached level ${level.level}: +${level.acorns} Acorns!` : "";

  const grown = find("plant-grown");
  if (grown) {
    const next = grown.next ? ` On to ${PLANTS[grown.next].name}.` : " A new plant awaits in the Garden.";
    return { text: `${PLANTS[grown.plant].name} is fully grown! +${grown.acorns} Acorns.${next}${lv}`, mood: "cheer" };
  }
  const done = find("sprint-done");
  if (done) {
    const r = done.result;
    const comfy = r.alignedPct === null ? "" : r.alignedPct >= 0.7 ? ` Comfy ${Math.round(r.alignedPct * 100)}% of it, nice!` : "";
    return { text: `Sprint done! ${r.minutes} min of ${r.label}. +${r.drops} Drops, +${r.acorns} Acorns.${comfy}${lv}`, mood: "cheer" };
  }
  const ci = find("checked-in");
  if (ci) {
    const head = ci.count === 1 ? "Checked in! That's day one." : `Day ${ci.count} in a row!${ci.best ? " A new best." : ""}`;
    const bonus = ci.acorns > CHECKIN_ACORNS ? ` A whole week together: +${ci.acorns} Acorns!` : ` +${ci.acorns} Acorns.`;
    return { text: head + bonus + lv, mood: "cheer" };
  }
  const watered = find("watered");
  if (watered) {
    const name = PLANTS[watered.plant].name;
    const pct = Math.floor(watered.growth);
    return { text: pick([`Glug glug. ${name} is ${pct}% grown.`, `${name} drank it right up. ${pct}% grown.`]) + lv, mood: "happy" };
  }
  if (level) return { text: `Level ${level.level}! Here are ${level.acorns} Acorns.`, mood: "cheer" };

  const started = find("sprint-started");
  if (started) return { text: `${started.label} sprint, ${started.minutes} min. I'll keep you company.`, mood: "happy" };
  if (find("sprint-reset")) return { text: "Sprint reset. Start a fresh one whenever you like.", mood: "calm" };
  const unlocked = find("unlocked");
  if (unlocked) return { text: `${PLANTS[unlocked.plant].name} is yours! Let's grow it together.`, mood: "cheer" };
  const selected = find("selected");
  if (selected) return { text: `${PLANTS[selected.plant].name} it is.`, mood: "happy" };
  const denied = find("denied");
  if (denied && DENIED[denied.reason]) return { text: DENIED[denied.reason]!, mood: "calm" };
  return null;
}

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
