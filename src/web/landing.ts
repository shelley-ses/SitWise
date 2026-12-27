import { PLANTS } from "../core/economy.ts";
import { PLANT_IDS, type PlantId } from "../core/state.ts";
import { hydrateArt } from "./art.ts";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

// The collection: the game's own plants and prices. Tapping one lets Hugo introduce it.
const collection = $("#collection");
collection.innerHTML = PLANT_IDS.map((id) => {
  const { name, cost } = PLANTS[id];
  return `<button class="pick" type="button" data-plant="${id}" aria-pressed="false"><span data-art="${id}"></span><span class="plank"></span><b>${name}</b><small>${cost ? `${cost} acorns` : "Yours to start"}</small></button>`;
}).join("");
collection.addEventListener("click", (e) => {
  const pick = (e.target as HTMLElement).closest<HTMLElement>(".pick");
  if (!pick) return;
  collection.querySelectorAll(".pick").forEach((p) => p.setAttribute("aria-pressed", String(p === pick)));
  const { name, note } = PLANTS[pick.dataset.plant as PlantId];
  $("#plant-line").textContent = `${name}. ${note}.`;
});

hydrateArt();

// Hero: the slider sets --slouch (0 to 1), and the CSS slumps Hugo, droops the plants and dims the sky with it.
const hero = $("#hero");
const posture = $<HTMLInputElement>("#posture");
const heroLine = $("#hero-line");
const calmMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const INVITE = "Your turn. Drag the slider!";
let slouched = false;

function say(text: string) {
  if (heroLine.textContent !== text) heroLine.textContent = text;
}

function renderPosture() {
  const slouch = Number(posture.value) / 100;
  hero.style.setProperty("--slouch", String(slouch));
  if (slouch > 0.65) {
    slouched = true;
    say("Oof. My plants felt that.");
  } else if (slouch > 0.2) {
    say(slouched ? "Almost there..." : "Uh-oh, I'm sinking.");
  } else {
    say(slouched ? "Much better. Look at them perk up!" : INVITE);
  }
}

/** Hugo slouches once by himself, so it's clear what the slider does. Touching it takes over. */
function showOff() {
  const start = performance.now();
  let playing = true;
  const stop = () => (playing = false);
  for (const type of ["pointerdown", "keydown"]) posture.addEventListener(type, stop, { once: true });
  const step = (now: number) => {
    if (!playing) return;
    const t = Math.min(1, (now - start) / 3600);
    posture.value = String(Math.round(50 - 50 * Math.cos(t * 2 * Math.PI)));
    renderPosture();
    if (t < 1) return void requestAnimationFrame(step);
    slouched = false;
    setTimeout(() => playing && say(INVITE), 1800);
  };
  requestAnimationFrame(step);
}

posture.addEventListener("input", renderPosture);
if (posture.value !== "0" || calmMotion) renderPosture(); // the browser may restore an old slider position
else setTimeout(() => posture.value === "0" && !slouched && showOff(), 1200);

// Header tabs: the one you clicked, or whose section you've scrolled to, is green.
const tabs = [...document.querySelectorAll<HTMLAnchorElement>(".nav-link")];
let jumping = false;

function markTab(id: string) {
  for (const tab of tabs) {
    if (tab.hash === `#${id}`) tab.setAttribute("aria-current", "true");
    else tab.removeAttribute("aria-current");
  }
}

function sectionInView() {
  const middle = innerHeight / 2;
  const at = [...document.querySelectorAll("main > section")].find((s) => s.getBoundingClientRect().bottom > middle);
  markTab(at?.id ?? "");
}

// Links within the page scroll there without adding #try and the like to the address.
// While a click is scrolling the page, the sections it passes don't light up.
document.addEventListener("click", (e) => {
  const link = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return; // those open a new tab or window
  e.preventDefault();
  const id = link.hash.slice(1);
  const section = document.getElementById(id)!;
  jumping = true;
  markTab(id);
  if (id === "top") scrollTo(0, 0);
  else section.scrollIntoView();
  section.tabIndex = -1; // so the Tab key carries on from here
  section.focus({ preventScroll: true });
  setTimeout(() => (jumping = false), 1200); // in case there was nothing to scroll
});
addEventListener("scrollend", () => {
  jumping = false;
  sectionInView();
});
addEventListener("scroll", () => jumping || sectionInView(), { passive: true });
sectionInView();

// Arriving on a shared link such as #try: the browser goes to the section first, then the address is tidied.
addEventListener("load", () => setTimeout(() => location.hash && history.replaceState(null, "", location.pathname + location.search), 500));

// Features rise in when they scroll into view. Without this script, or with reduced motion, they're simply there.
if (!calmMotion) {
  $("#features").classList.add("will-reveal");
  const seen = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("seen");
        seen.unobserve(e.target);
      }
    },
    { threshold: 0.25 },
  );
  document.querySelectorAll(".feature").forEach((f) => seen.observe(f));
}

// The panel's frame is as tall as its content, up to a point (the long tabs scroll). "Start over" shows once there's something to undo.
const frame = $<HTMLIFrameElement>("#demo-frame");
const reset = $<HTMLButtonElement>("#demo-reset");
let watching: ResizeObserver | undefined;

function fitFrame() {
  watching?.disconnect();
  const app = frame.contentDocument?.querySelector<HTMLElement>(".app");
  if (!app) return;
  const sync = () => {
    frame.style.height = `${Math.min(app.offsetHeight, Math.max(760, innerHeight - 190))}px`;
    reset.hidden = app.classList.contains("first-run") && !app.querySelector(".cam-card.live");
  };
  watching = new ResizeObserver(sync);
  watching.observe(app);
  sync();
}
frame.addEventListener("load", fitFrame);
if (frame.contentDocument?.readyState === "complete") fitFrame();

// The panel saves nothing on the web, so reloading it starts over (and turns the camera off).
reset.addEventListener("click", () => frame.contentWindow?.location.reload());

// Web pages can't link to chrome:// or edge:// addresses, so these buttons copy them instead.
document.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const address = btn.dataset.copy!;
    let copied = true;
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      copied = false;
      getSelection()?.selectAllChildren(btn.previousElementSibling!); // ready for Ctrl+C
    }
    btn.textContent = copied ? "Copied" : "Ctrl+C";
    $("#copy-note").textContent = copied ? `Copied ${address}` : `Couldn't copy. Type ${address} into your address bar.`;
    setTimeout(() => (btn.textContent = "Copy"), 2500);
  });
});
