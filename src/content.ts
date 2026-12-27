// On-page Hugo bubble. The side panel injects this into the active tab only when Hugo needs to speak.
// It has no runtime imports, because Chrome runs injected files as classic scripts and they can't load shared chunks.
// It reads nothing from the page and sends nothing anywhere. It only draws a small bubble in a closed shadow root.

import type { PageMessage } from "./core/nudge.ts";

const FLAG = "__sitwiseHugo";
const g = globalThis as typeof globalThis & { [FLAG]?: boolean };

// Injected again on every nudge if the tab was reloaded. Everything lives inside install() so a second injection into
// the same page can't redeclare anything, and the flag means it listens only once per page.
if (!g[FLAG]) {
  g[FLAG] = true;
  install();
}

function install() {
  const SHOW_MS = 9000; // how long a nudge stays up (paused while hovered)
  const RECOVER_MS = 2600; // how long the thank-you stays up

  const CSS = `
  :host { all: initial; }
  .wrap {
    position: fixed; right: 20px; bottom: 20px; z-index: 2147483647;
    display: flex; align-items: flex-end; gap: 10px; max-width: min(340px, calc(100vw - 40px));
    font: 700 14px/1.4 "Nunito Variable", "Nunito", "Segoe UI", system-ui, sans-serif; color: #3b2f28;
    opacity: 0; transform: translateY(12px) scale(0.96); transform-origin: bottom right;
    transition: opacity 0.3s cubic-bezier(0.22, 1, 0.36, 1), transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
    pointer-events: none;
  }
  .wrap.on { opacity: 1; transform: none; pointer-events: auto; }
  .bubble {
    position: relative; background: #fffbf4; border: 2px solid #3b2f28; border-radius: 14px;
    padding: 8px 30px 9px 12px; box-shadow: 3px 3px 0 #3b2f28; cursor: pointer;
  }
  .bubble::after {
    content: ""; position: absolute; right: -8px; bottom: 16px; width: 12px; height: 12px; background: #fffbf4;
    border-right: 2px solid #3b2f28; border-top: 2px solid #3b2f28; transform: rotate(45deg);
  }
  .who { display: block; color: #3f7d4e; font-weight: 900; font-size: 12px; }
  .close {
    all: unset; position: absolute; top: 6px; right: 6px; width: 20px; height: 20px; border-radius: 6px;
    display: grid; place-items: center; cursor: pointer; color: #8a7a6e;
  }
  .close:hover, .close:focus-visible { background: #f7efe1; color: #3b2f28; }
  .close svg { width: 12px; height: 12px; }
  .face {
    flex: none; width: 58px; height: 58px; border: 2px solid #3b2f28; border-radius: 18px; background: #fde2c8;
    display: grid; place-items: center; box-shadow: 3px 3px 0 #3b2f28; overflow: hidden;
  }
  .face img { width: 52px; height: 52px; object-fit: contain; margin-top: 4px; }
  .wrap.on .face { animation: tilt 2.4s ease-in-out infinite; }
  .wrap.happy .face { background: #dcefdf; animation: hop 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) 2; }
  @keyframes tilt { 0%, 100% { transform: rotate(-5deg); } 50% { transform: rotate(-8deg) translateY(1px); } }
  @keyframes hop { 30% { transform: translateY(-9px) rotate(-4deg); } 60% { transform: translateY(0) rotate(3deg); } }
  @media (prefers-reduced-motion: reduce) {
    .wrap { transition: opacity 0.2s; transform: none; }
    .wrap.on .face, .wrap.happy .face { animation: none; }
  }
  `;

  const CLOSE_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';

  let host: HTMLElement | null = null;
  let ui: { wrap: HTMLElement; face: HTMLElement; msg: HTMLElement } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hovered = false;

  function mount() {
    if (host?.isConnected && ui) return ui;
    host = document.createElement("sitwise-hugo");
    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet(); // constructed sheets aren't blocked by the page's style CSP
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];

    const wrap = document.createElement("div");
    wrap.className = "wrap";
    wrap.setAttribute("role", "status");
    wrap.setAttribute("aria-live", "polite");
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.title = "Click to dismiss";
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = "Hugo";
    const msg = document.createElement("span");
    const close = document.createElement("button");
    close.className = "close";
    close.setAttribute("aria-label", "Dismiss Hugo");
    setSvg(close, CLOSE_SVG);
    bubble.append(who, msg, close);
    const face = document.createElement("div");
    face.className = "face";
    const portrait = document.createElement("img"); // listed in web_accessible_resources
    portrait.src = chrome.runtime.getURL("hugo/hugo.png");
    portrait.alt = "";
    portrait.draggable = false;
    face.append(portrait);
    wrap.append(bubble, face);
    root.append(wrap);

    bubble.addEventListener("click", () => hide());
    wrap.addEventListener("mouseenter", () => { hovered = true; clearTimeout(timer); });
    wrap.addEventListener("mouseleave", () => { hovered = false; schedule(2500); });

    document.documentElement.append(host);
    ui = { wrap, face, msg };
    return ui;
  }

  function setSvg(el: Element, svg: string) {
    try {
      el.innerHTML = svg;
    } catch {
      // A strict Trusted Types page may refuse markup. The text still shows without the face.
    }
  }

  function schedule(ms: number) {
    clearTimeout(timer);
    if (!hovered) timer = setTimeout(hide, ms);
  }

  function show(text: string, happy: boolean, ms: number) {
    const u = mount();
    u.msg.textContent = text;
    u.wrap.classList.toggle("happy", happy);
    // A forced reflow (not requestAnimationFrame, which never fires while Chrome is minimised) lets the fade-in run.
    void u.wrap.offsetWidth;
    u.wrap.classList.add("on");
    schedule(ms);
  }

  function hide() {
    clearTimeout(timer);
    hovered = false;
    if (!ui) return;
    const { wrap } = ui;
    wrap.classList.remove("on");
    const gone = host;
    setTimeout(() => {
      if (!wrap.classList.contains("on") && gone === host) {
        host?.remove();
        host = null;
        ui = null;
      }
    }, 400);
  }

  function onMessage(msg: PageMessage) {
    if (msg?.type !== "sitwise:hugo") return;
    if (msg.action === "show") show(msg.text, false, SHOW_MS);
    else if (msg.action === "recover") {
      if (ui?.wrap.classList.contains("on")) show(msg.text, true, RECOVER_MS); // only thank you if Hugo was showing
    } else hide();
  }

    chrome.runtime.onMessage.addListener(onMessage);
}
