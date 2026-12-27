// SitWise icon set: hand-drawn-style SVGs with ink outlines and palette fills (CSS variables).
// Use in HTML as <span class="i" data-icon="drop"></span>, then call hydrateIcons(); or in TS with icon("drop").

const S = `stroke="var(--ink)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"`;

/** A small clay pot that every plant icon sits in, so the garden reads as one family. */
const pot = `<path d="M7.5 16.5h9l-1.2 5h-6.6z" fill="var(--clay)" ${S}/><path d="M6.8 15h10.4v2H6.8z" fill="var(--bark)" ${S}/>`;

const ICONS = {
  // ---- currencies & header ----
  drop: `<path d="M12 3.2C12 3.2 5.5 10.6 5.5 15a6.5 6.5 0 0 0 13 0C18.5 10.6 12 3.2 12 3.2z" fill="var(--sky-deep)" ${S}/><path d="M9.2 15.2a2.8 2.8 0 0 0 2.4 2.7" fill="none" stroke="var(--paper)" stroke-width="1.8" stroke-linecap="round"/>`,
  acorn: `<path d="M12.5 4.6l1.3-2" ${S} fill="none"/><path d="M6.8 11.2h10.4c0 5.2-2.6 8.8-5.2 10-2.6-1.2-5.2-4.8-5.2-10z" fill="var(--clay)" ${S}/><path d="M4.8 11.4c0-4 3.2-6.6 7.2-6.6s7.2 2.6 7.2 6.6z" fill="var(--bark)" ${S}/><path d="M8.5 8.4h1.2M12 7.6h1.2M15 8.6h.8" stroke="var(--paper)" stroke-width="1.4" stroke-linecap="round" opacity=".6"/>`,
  lock: `<path d="M8.2 11V8.2a3.8 3.8 0 0 1 7.6 0V11" fill="none" ${S}/><rect x="5.2" y="10.6" width="13.6" height="10.2" rx="3" fill="var(--sun)" ${S}/><circle cx="12" cy="15.2" r="1.3" fill="var(--ink)"/><path d="M12 15.8v1.8" ${S}/>`,
  crown: `<path d="M4.2 17.2L3 7.8l4.8 3.8L12 4.6l4.2 7 4.8-3.8-1.2 9.4z" fill="var(--sun)" ${S}/><path d="M4.4 17.2h15.2v2.6H4.4z" fill="var(--clay)" ${S}/><circle cx="12" cy="13.6" r="1.3" fill="var(--rose-deep)" stroke="var(--ink)" stroke-width="1.1"/>`,
  flame: `<path d="M12 21.2c-3.9 0-6.6-2.7-6.6-6.3 0-3.6 2.7-5.3 3.7-8.8 1.6 1.4 2.3 3 2.3 4.6 1.2-.8 1.9-2.4 1.9-4.6 3.1 2.1 5.3 5.3 5.3 8.8 0 3.6-2.7 6.3-6.6 6.3z" fill="var(--clay)" ${S}/><path d="M12 21.2c-1.7 0-2.9-1.2-2.9-2.8 0-1.7 1.5-2.6 2.9-4.5 1.4 1.9 2.9 2.8 2.9 4.5 0 1.6-1.2 2.8-2.9 2.8z" fill="var(--sun)" ${S}/>`,
  can: `<path d="M4.4 10.2h10.2v8.4a2.2 2.2 0 0 1-2.2 2.2H6.6a2.2 2.2 0 0 1-2.2-2.2z" fill="var(--sky-deep)" ${S}/><path d="M14.6 13.2l4.8-4.6 1.6 1.5-6.4 5.8" fill="var(--sky-deep)" ${S}/><path d="M6.8 10.2V8.6a2.7 2.7 0 0 1 5.4 0v1.6" fill="none" ${S}/><path d="M7 14.2h5" stroke="var(--paper)" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>`,
  check: `<circle cx="12" cy="12" r="9" fill="var(--green)" ${S}/><path d="M8 12.4l2.8 2.8L16.2 9.6" fill="none" ${S} stroke-width="2.2"/>`,

  // ---- tabs ----
  home: `<path d="M3.8 11.2L12 4l8.2 7.2" fill="none" ${S}/><path d="M5.8 9.8V20h12.4V9.8L12 4.6z" fill="var(--peach)" ${S}/><path d="M10 20v-5.2a2 2 0 0 1 4 0V20z" fill="var(--green)" ${S}/>`,
  leaf: `<path d="M4.5 19.5C4.5 10.5 10 4.5 19.8 4.2c-.3 9.8-6.3 15.3-15.3 15.3z" fill="var(--green)" ${S}/><path d="M4.5 19.5l9.5-9.5M9.2 14.8V11M9.2 14.8H13" fill="none" ${S}/>`,
  medal: `<path d="M7.5 2.8l3.2 7M16.5 2.8l-3.2 7" fill="none" ${S}/><path d="M6.2 2.8h3l2.8 6.3-2.6 1.4zM17.8 2.8h-3L12 9.1l2.6 1.4z" fill="var(--rose)" ${S}/><circle cx="12" cy="15.2" r="5.8" fill="var(--sun)" ${S}/><path d="M12 12.3l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z" fill="var(--paper)" stroke="var(--ink)" stroke-width="1" stroke-linejoin="round"/>`,
  chart: `<path d="M3.5 20.5h17" fill="none" ${S}/><rect x="5" y="12" width="3.6" height="8.5" rx="1" fill="var(--sky-deep)" ${S}/><rect x="10.2" y="6.5" width="3.6" height="14" rx="1" fill="var(--green)" ${S}/><rect x="15.4" y="9.5" width="3.6" height="11" rx="1" fill="var(--lav-deep)" ${S}/>`,
  gear: `<g stroke="var(--ink)" stroke-width="3.6" stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315]
    .map((a) => {
      const r = (a * Math.PI) / 180;
      return `<path d="M${(12 + Math.cos(r) * 6).toFixed(2)} ${(12 + Math.sin(r) * 6).toFixed(2)}L${(12 + Math.cos(r) * 8.6).toFixed(2)} ${(12 + Math.sin(r) * 8.6).toFixed(2)}"/>`;
    })
    .join("")}</g><circle cx="12" cy="12" r="6.6" fill="var(--lav)" ${S}/><circle cx="12" cy="12" r="2.4" fill="var(--paper)" ${S}/>`,

  // ---- controls ----
  play: `<path d="M8 5.2l11 6.8-11 6.8z" fill="var(--green)" ${S}/>`,
  stop: `<rect x="6" y="6" width="12" height="12" rx="2.5" fill="var(--rose-deep)" ${S}/>`,
  target: `<circle cx="12" cy="12" r="9" fill="var(--paper)" ${S}/><circle cx="12" cy="12" r="5.6" fill="var(--rose)" ${S}/><circle cx="12" cy="12" r="2.2" fill="var(--rose-deep)" ${S}/>`,
  camera: `<path d="M8.2 7.2l1.4-2.6h4.8l1.4 2.6" fill="var(--paper)" ${S}/><rect x="3" y="7" width="18" height="13" rx="3.2" fill="var(--sky)" ${S}/><circle cx="12" cy="13.5" r="3.6" fill="var(--paper)" ${S}/><circle cx="12" cy="13.5" r="1.4" fill="var(--sky-deep)"/><circle cx="17.6" cy="10" r=".9" fill="var(--ink)"/>`,
  pin: `<path d="M12 12.5V21" fill="none" ${S}/><circle cx="12" cy="8" r="4.8" fill="var(--rose-deep)" ${S}/><circle cx="10.4" cy="6.6" r="1.2" fill="var(--paper)" opacity=".8"/>`,
  book: `<path d="M12 6.2C9.4 4.4 6.4 4.2 3 5v14c3.4-.8 6.4-.6 9 1.2z" fill="var(--sky)" ${S}/><path d="M12 6.2c2.6-1.8 5.6-2 9-1.2v14c-3.4-.8-6.4-.6-9 1.2z" fill="var(--paper)" ${S}/><path d="M15 9.2c1.4-.4 2.6-.5 3.8-.3M15 12.4c1.4-.4 2.6-.5 3.8-.3" fill="none" stroke="var(--ink-soft)" stroke-width="1.4" stroke-linecap="round"/>`,
  reset: `<circle cx="12" cy="12" r="9.6" fill="var(--peach)" ${S}/><path d="M16.6 12a4.6 4.6 0 1 1-1.4-3.3" fill="none" ${S} stroke-width="2"/><path d="M15.8 5.6v3.4h-3.4" fill="none" ${S} stroke-width="2"/>`,
  help: `<circle cx="12" cy="12" r="9.2" fill="var(--paper)" ${S}/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.6" fill="none" ${S} stroke-width="2"/><circle cx="12" cy="17" r="1.1" fill="var(--ink)"/>`,

  // ---- Hugo & friends ----
  owl: `<rect x="3" y="3.5" width="18" height="17" rx="5.5" fill="var(--hugo)" ${S}/><circle cx="8.8" cy="10.6" r="3.2" fill="var(--paper)" ${S}/><circle cx="15.2" cy="10.6" r="3.2" fill="var(--paper)" ${S}/><circle cx="8.8" cy="10.6" r="1.3" fill="var(--ink)"/><circle cx="15.2" cy="10.6" r="1.3" fill="var(--ink)"/><path d="M10.8 14.6h2.4L12 16.8z" fill="var(--sun)" stroke="var(--ink)" stroke-width="1.2" stroke-linejoin="round"/>`,
  chat: `<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5h-9l-4.5 3.5V17H4a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 4 5.5z" fill="var(--paper)" ${S}/><circle cx="8" cy="11.2" r="1.1" fill="var(--ink)"/><circle cx="12" cy="11.2" r="1.1" fill="var(--ink)"/><circle cx="16" cy="11.2" r="1.1" fill="var(--ink)"/>`,
  sparkle: `<path d="M12 2.8l2 7.2 7.2 2-7.2 2-2 7.2-2-7.2-7.2-2 7.2-2z" fill="var(--sun)" ${S}/>`,
  sun: `<circle cx="12" cy="12" r="4.6" fill="var(--sun)" ${S}/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" fill="none" ${S}/>`,
  butterfly: `<path d="M12 9.5c-2-4-7.5-4.5-7.5-.5 0 2.5 2.5 4 5.5 3.5-2.5 1-3.5 3.5-2 5 1.5 1.5 3.5-.5 4-3.5.5 3 2.5 5 4 3.5 1.5-1.5.5-4-2-5 3 .5 5.5-1 5.5-3.5 0-4-5.5-3.5-7.5.5z" fill="var(--sun)" ${S}/><path d="M12 8v8.5" fill="none" ${S}/>`,
  bird: `<path d="M5 14c1.5-4 5-6 9-5.5 2 .3 3.6 1.5 4.5 3.2l2-.2-1.4 1.6c-.4 3.2-3 5.4-6.6 5.4-3 0-5.2-1.5-6.5-3.5l-2.5 1 .5-2z" fill="var(--sky-deep)" ${S}/><circle cx="15.4" cy="11.4" r=".9" fill="var(--ink)"/>`,
  moon: `<path d="M15.8 4.4a7.8 7.8 0 1 0 3.8 14.4 6.4 6.4 0 0 1-3.8-14.4z" fill="var(--sun)" ${S}/>`,
  sunset: `<path d="M4 17.5h16" fill="none" ${S}/><path d="M6.5 17.5a5.5 5.5 0 0 1 11 0z" fill="var(--clay)" ${S}/><path d="M12 7v2M6.2 9.8l1.4 1.4M17.8 9.8l-1.4 1.4" fill="none" ${S}/>`,
  mist: `<path d="M7.5 10.5c0-2.4 2-4.2 4.5-4.2 2.2 0 4 1.4 4.4 3.4a3.2 3.2 0 0 1-.4 6.3H8a3 3 0 0 1-.5-5.5z" fill="var(--sky)" ${S}/><path d="M8.5 18.5v1.6M12 18.5v2.2M15.5 18.5v1.6" fill="none" stroke="var(--sky-deep)" stroke-width="1.8" stroke-linecap="round"/>`,
  lantern: `<path d="M12 3v3" fill="none" ${S}/><rect x="7" y="6" width="10" height="12" rx="4.5" fill="var(--peach)" ${S}/><path d="M8.5 9.5h7M8.5 14.5h7" fill="none" stroke="var(--clay)" stroke-width="1.4"/><path d="M10 18h4v2h-4z" fill="var(--bark)" ${S}/>`,
  chime: `<path d="M5 6h14" fill="none" ${S}/><path d="M8 6v8M12 6v10M16 6v7" fill="none" ${S}/><circle cx="8" cy="15.5" r="1.4" fill="var(--sun)" ${S}/><circle cx="12" cy="17.5" r="1.4" fill="var(--rose)" ${S}/><circle cx="16" cy="14.5" r="1.4" fill="var(--mint-deep)" ${S}/>`,
  birdbath: `<ellipse cx="12" cy="8.5" rx="7.5" ry="2.6" fill="var(--sky)" ${S}/><path d="M9.6 11v7.5h4.8V11" fill="var(--paper)" ${S}/><path d="M7.5 18.5h9v2h-9z" fill="var(--hair)" ${S}/>`,
  cat: `<path d="M7 18.5c-1.8 0-3-1.3-3-3 0-2.2 1.8-3.5 4.2-3.5 1.8 0 3.2.8 4 2.1.6-2.4 2.4-4.1 4.6-4.1l.4-2.8 2 1.8 2-1.8.4 2.8c1.2.9 1.4 2.6.8 4.2-.6 1.6-2.2 2.3-4.2 2.3z" fill="var(--peach)" ${S}/><path d="M16.2 12.6c.6.4 1.2.4 1.8 0M19.4 12.6c.6.4 1.2.4 1.8 0" fill="none" ${S}/>`,
  clock: `<circle cx="12" cy="12.5" r="8.4" fill="var(--sky)" ${S}/><path d="M12 8v4.6l3 1.8" fill="none" ${S} stroke-width="2"/><path d="M5 4.6l2.2-1.6M19 4.6l-2.2-1.6" fill="none" ${S}/>`,
  wave: `<circle cx="12" cy="12" r="9.2" fill="var(--mint)" ${S}/><path d="M5.6 10.4c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0 2.4-1.2 3.2-.4M5.6 14.4c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0 2.4-1.2 3.2-.4" fill="none" stroke="var(--green-deep)" stroke-width="1.8" stroke-linecap="round"/>`,
  shield: `<path d="M12 3l7.5 3v5.6c0 4.6-3.2 8.2-7.5 9.4-4.3-1.2-7.5-4.8-7.5-9.4V6z" fill="var(--mint)" ${S}/><path d="M8.6 12.2l2.4 2.4 4.4-4.6" fill="none" ${S} stroke-width="2"/>`,

  // ---- comfort check-in ----
  great: `<circle cx="12" cy="12" r="9.2" fill="var(--mint-deep)" ${S}/><path d="M8 9.6v.8M16 9.6v.8" fill="none" ${S} stroke-width="2.2"/><path d="M7.6 13.4a4.6 4.6 0 0 0 8.8 0z" fill="var(--paper)" ${S}/>`,
  okay: `<circle cx="12" cy="12" r="9.2" fill="var(--sun)" ${S}/><path d="M8 9.6v.8M16 9.6v.8" fill="none" ${S} stroke-width="2.2"/><path d="M8.4 15h7.2" fill="none" ${S}/>`,
  tense: `<circle cx="12" cy="12" r="9.2" fill="var(--rose)" ${S}/><path d="M7 9l2.4 1.2L7 11.4M17 9l-2.4 1.2 2.4 1.2" fill="none" ${S}/><path d="M7.6 15.8l1.5-1.4 1.5 1.4 1.4-1.4 1.4 1.4 1.5-1.4 1.5 1.4" fill="none" ${S}/>`,

  // ---- plants (each in the same clay pot) ----
  sprout: `<path d="M12 15V9.5" fill="none" ${S}/><path d="M12 11c-3.4 0-5.6-2.2-5.6-5.4 3.4 0 5.6 2.2 5.6 5.4z" fill="var(--green)" ${S}/><path d="M12 9.6c0-3 2-5 5.2-5 0 3-2 5-5.2 5z" fill="var(--mint-deep)" ${S}/>${pot}`,
  succulent: `<path d="M12 15c-1.6-2.8-1.6-6.2 0-9 1.6 2.8 1.6 6.2 0 9z" fill="var(--green)" ${S}/><path d="M11.4 15c-3.2-.6-5.2-3-5.4-6.2 3 .4 5.2 3 5.4 6.2zM12.6 15c3.2-.6 5.2-3 5.4-6.2-3 .4-5.2 3-5.4 6.2z" fill="var(--mint-deep)" ${S}/>${pot}`,
  lavender: `<path d="M9 15l.6-8M12 15V5M15 15l-.6-8" fill="none" ${S}/>${[
    [9.6, 6.6], [9.4, 9], [12, 4.6], [12, 7], [12, 9.4], [14.4, 6.6], [14.6, 9],
  ]
    .map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.3" ry="1.1" fill="var(--lav-deep)" stroke="var(--ink)" stroke-width="1"/>`)
    .join("")}${pot}`,
  monstera: `<path d="M12 15v-2.4" fill="none" ${S}/><path d="M12 12.8C6.6 12.2 4.2 8.6 5 5.4 5.8 3 9 2.8 12 5.2c3-2.4 6.2-2.2 7 .2.8 3.2-1.6 6.8-7 7.4z" fill="var(--green)" ${S}/><path d="M12 5.4v7.2" fill="none" stroke="var(--green-deep)" stroke-width="1.4" stroke-linecap="round"/><path d="M5.6 7.6l3.2 1M18.4 7.6l-3.2 1M7.4 10.8l2.6-.2M16.6 10.8l-2.6-.2" fill="none" stroke="var(--paper)" stroke-width="1.5" stroke-linecap="round"/>${pot}`,
  bonsai: `<path d="M12 15c0-2.6-1.8-3.4-1.8-5.4M11.4 11.4c1.6-.4 2.6-1.4 3-2.6" fill="none" stroke="var(--bark)" stroke-width="2.2" stroke-linecap="round"/><path d="M5 8.4a2.6 2.6 0 0 1 2.8-2.6 3.2 3.2 0 0 1 5.8-.8 2.6 2.6 0 0 1 4.4 1.8 2.2 2.2 0 0 1-1.2 4H7.6A2.4 2.4 0 0 1 5 8.4z" fill="var(--green)" ${S}/>${pot}`,
  fern: `<path d="M12 15c0-4 .8-7.4 3.4-10.4" fill="none" ${S}/>${[
    [12.1, 12.6, -1], [12.4, 10.2, -1], [13.2, 7.8, -1], [12.1, 12.6, 1], [12.4, 10.2, 1], [13.2, 7.8, 1],
  ]
    .map(([x, y, d]) => `<ellipse cx="${x + d * 2.2}" cy="${y - 1}" rx="2" ry=".95" transform="rotate(${d * -25} ${x + d * 2.2} ${y - 1})" fill="var(--green)" stroke="var(--ink)" stroke-width="1.1"/>`)
    .join("")}${pot}`,
  sakura: `<path d="M12 15v-3" fill="none" ${S}/>${[0, 72, 144, 216, 288]
    .map((a) => `<ellipse cx="12" cy="4.6" rx="2.3" ry="3" transform="rotate(${a} 12 8.4)" fill="var(--rose)" stroke="var(--ink)" stroke-width="1.3"/>`)
    .join("")}<circle cx="12" cy="8.4" r="1.6" fill="var(--sun)" stroke="var(--ink)" stroke-width="1.2"/>${pot}`,
  cactus: `<path d="M10 15V7.4a2 2 0 0 1 4 0V15z" fill="var(--green)" ${S}/><path d="M10 11.6H8.2a1.4 1.4 0 0 1-1.4-1.4V8.6M14 10.4h1.8a1.4 1.4 0 0 0 1.4-1.4V7.6" fill="none" ${S}/><path d="M14.2 4.2a2.4 2.4 0 1 0 2.6 2.6 2 2 0 1 1-2.6-2.6z" fill="var(--sun)" stroke="var(--ink)" stroke-width="1.2" stroke-linejoin="round"/>${pot}`,
  pot: `<path d="M12 11V7" fill="none" ${S}/><path d="M12 9c-2.6 0-4.4-1.8-4.4-4.4 2.6 0 4.4 1.8 4.4 4.4zM12 8.2c0-2.4 1.6-4 4-4 0 2.4-1.6 4-4 4z" fill="var(--green)" ${S}/><path d="M6.2 13h11.6l-1.6 8H7.8z" fill="var(--clay)" ${S}/><path d="M5.2 10.8h13.6V13H5.2z" fill="var(--bark)" ${S}/>`,
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, label?: string): string {
  const a11y = label ? `role="img" aria-label="${label}"` : `aria-hidden="true"`;
  return `<svg class="svg-i" viewBox="0 0 24 24" ${a11y}>${ICONS[name]}</svg>`;
}

/** Fill every <span data-icon="name"> inside root with its SVG. */
export function hydrateIcons(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>("[data-icon]").forEach((el) => {
    const name = el.dataset.icon as IconName;
    if (ICONS[name]) el.innerHTML = icon(name, el.dataset.label);
  });
}
