// You: today's numbers, the Comfort Check-In, Ask Hugo, and badges.

import { BADGES } from "../core/badges.ts";
import { dayKey, PLANTS, type GameAction } from "../core/economy.ts";
import { todayStats, type AppState, type BadgeId, type Feel } from "../core/state.ts";
import { replay } from "./hugo.ts";
import { icon, type IconName } from "./icons.ts";

export const BADGE_ICON: Record<BadgeId, IconName> = {
  calibration: "target",
  spark: "sparkle",
  flow: "wave",
  hour: "clock",
  bloom: "sprout",
  thumb: "leaf",
  steady: "medal",
  resetter: "reset",
  habit: "owl",
  star: "crown",
};

const FEELS: { feel: Feel; label: string; icon: IconName }[] = [
  { feel: "great", label: "Great", icon: "great" },
  { feel: "okay", label: "Okay", icon: "okay" },
  { feel: "tense", label: "Tense", icon: "tense" },
];

const time = (ms: number) => {
  const m = Math.floor(ms / 60_000);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
};

/** Hugo's answers are written here and filled in from your own numbers. Nothing is sent anywhere. */
const QUESTIONS: { q: string; a: (s: AppState) => string }[] = [
  {
    q: "How am I doing?",
    a: (s) => {
      const t = todayStats(s, dayKey(new Date()));
      if (t.trackedMs < 60_000) return "It's early days. Start the camera, sit for a few minutes, and ask me again.";
      const pct = Math.round((t.alignedMs / t.trackedMs) * 100);
      const tone = pct >= 75 ? "Lovely and settled." : pct >= 50 ? "A nice mix of settled and wiggly." : "A wiggly day, and that's fine. A Desk Reset might feel good.";
      return `Comfy for ${pct}% of ${time(t.trackedMs)} today. ${tone}`;
    },
  },
  {
    q: "What should I grow next?",
    a: (s) => {
      const p = s.plants[s.activePlant];
      const info = PLANTS[s.activePlant];
      if (p.completedAt === null) {
        const left = Math.ceil(((100 - p.growth) * info.waters) / 100 - 1e-6);
        return `${info.name} needs ${left} more Drop${left === 1 ? "" : "s"} to bloom. Let's finish that one first!`;
      }
      const next = Object.values(PLANTS).find((x) => !s.plants[x.id].unlocked);
      if (!next) return "You've opened every plant there is. I'm one proud owl.";
      const short = next.cost - s.acorns;
      return short > 0 ? `${next.name} is next. You need ${short} more Acorns: a sprint or a Desk Reset helps.` : `You can unlock ${next.name} right now in the Garden.`;
    },
  },
  { q: "Why does my plant droop?", a: (s) => `It copies you. If you slouch for longer than ${s.settings.graceSec} seconds it droops too, and it perks up as soon as you do. It never loses growth.` },
  { q: "How do I earn Acorns?", a: () => "Stay in Posture Flow (5m+ steady sitting), finish Today's Goals, run Focus Sprints, do Desk Resets, check in daily, and bloom plants!" },
  { q: "A comfier desk?", a: () => "Try the top of your screen near eye level, feet flat on the floor, and elbows resting easy. Small changes, one at a time." },
  { q: "Who sees my camera?", a: () => "Only me, right here on this computer. Nothing is recorded, and nothing is sent anywhere." },
];

export function mountYouTab(act: (a: GameAction) => void) {
  const $ = (id: string) => document.getElementById(id)!;
  const els = {
    aligned: $("in-aligned"),
    filtered: $("in-filtered"),
    focus: $("in-focus"),
    total: $("in-total"),
    feels: $("feels"),
    feelLast: $("feel-last"),
    asks: $("asks"),
    answer: $("answer"),
    grid: $("badge-grid"),
    count: $("badge-count"),
    detail: $("badge-detail"),
  };
  let s: AppState | null = null;
  let picked: BadgeId | null = null;
  let badgesDrawn = "";

  els.feels.innerHTML = FEELS.map((f) => `<button class="feel" data-feel="${f.feel}"><span class="i lg">${icon(f.icon)}</span>${f.label}</button>`).join("");
  els.feels.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-feel]");
    if (!btn) return;
    act({ type: "comfort", feel: btn.dataset.feel as Feel });
    replay(btn, "bump");
  });

  els.asks.innerHTML = QUESTIONS.map((x, i) => `<button class="chip" data-q="${i}" aria-pressed="false">${x.q}</button>`).join("");
  els.asks.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-q]");
    if (!btn || !s) return;
    els.asks.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === btn)));
    els.answer.textContent = QUESTIONS[Number(btn.dataset.q)].a(s);
    els.answer.parentElement!.hidden = false;
    replay(els.answer, "pop");
  });

  els.grid.innerHTML = BADGES.map((b) => `<button class="badge" data-badge="${b.id}"><span class="i">${icon(BADGE_ICON[b.id])}</span></button>`).join("");
  els.grid.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-badge]");
    if (!btn) return;
    const id = btn.dataset.badge as BadgeId;
    picked = picked === id ? null : id;
    renderBadges();
  });

  function renderBadges() {
    if (!s) return;
    const st = s;
    const earned = BADGES.filter((b) => st.badges[b.id] !== undefined).length;
    els.count.textContent = `${earned} of ${BADGES.length}`;
    const key = JSON.stringify([st.badges, picked]);
    if (key !== badgesDrawn) {
      badgesDrawn = key;
      for (const b of BADGES) {
        const btn = els.grid.querySelector<HTMLElement>(`[data-badge="${b.id}"]`)!;
        const got = st.badges[b.id] !== undefined;
        btn.classList.toggle("earned", got);
        btn.setAttribute("aria-pressed", String(picked === b.id));
        btn.setAttribute("aria-label", `${b.name}, ${got ? "earned" : "locked"}`);
        btn.title = b.name;
      }
    }
    // Tapped badge: what it's for. Otherwise the closest one still to earn.
    const share = (b: (typeof BADGES)[number]) => b.progress(st).have / b.progress(st).need;
    const show = BADGES.find((b) => b.id === picked) ?? BADGES.filter((b) => st.badges[b.id] === undefined).sort((a, b) => share(b) - share(a))[0];
    if (!show) {
      els.detail.textContent = "Every badge earned. Hoo-ray!";
      return;
    }
    const { have, need } = show.progress(st);
    const got = st.badges[show.id] !== undefined;
    const tail = got ? "Earned" : need > 1 ? `${Math.floor(Math.min(have, need))} of ${need}` : `+${show.acorns} Acorns`;
    els.detail.textContent = `${picked ? "" : "Next up: "}${show.name}. ${show.how} · ${tail}`;
  }

  return {
    render(next: AppState) {
      s = next;
      const t = todayStats(s, dayKey(new Date()));
      els.aligned.textContent = t.trackedMs > 0 ? `${Math.round((t.alignedMs / t.trackedMs) * 100)}%` : "–";
      els.filtered.textContent = String(t.filtered);
      els.focus.textContent = `${Math.round(t.focusMin)}m`;
      els.total.textContent = s.stats.trackedMs > 0 ? `All time: ${time(s.stats.alignedMs)} comfy, ${time(s.stats.focusMin * 60_000)} focused` : "Your numbers appear once the camera is on.";

      const last = s.comfort.at(-1);
      const today = last && dayKey(new Date(last.at)) === dayKey(new Date());
      els.feelLast.textContent = last && today
        ? `Last: ${FEELS.find((f) => f.feel === last.feel)?.label ?? ""} at ${new Date(last.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
        : "";
      els.feels.querySelectorAll<HTMLElement>("[data-feel]").forEach((b) => b.setAttribute("aria-pressed", String(!!today && b.dataset.feel === last?.feel)));
      renderBadges();
    },
  };
}
