// The landing page's soft-shaded drawings, made to sit next to Hugo's 3D art. Usage: <span data-art="lavender"></span>.
// The foliage is its own group (.foliage), so CSS can droop it while the pot stays put.

const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="a-pot" x1="0" x2="1"><stop offset="0" stop-color="#f3c795"/><stop offset=".45" stop-color="#e0a46c"/><stop offset="1" stop-color="#b97a48"/></linearGradient>
  <linearGradient id="a-pot2" x1="0" x2="1"><stop offset="0" stop-color="#fffbf4"/><stop offset=".5" stop-color="#f3e6d0"/><stop offset="1" stop-color="#d3bd9b"/></linearGradient>
  <linearGradient id="a-pot3" x1="0" x2="1"><stop offset="0" stop-color="#bd8b66"/><stop offset=".5" stop-color="#9a6a48"/><stop offset="1" stop-color="#6f4a31"/></linearGradient>
  <linearGradient id="a-leaf" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#9be3b0"/><stop offset=".55" stop-color="#55b87a"/><stop offset="1" stop-color="#2f8d57"/></linearGradient>
  <linearGradient id="a-leaf2" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#6fcb8f"/><stop offset=".6" stop-color="#35935d"/><stop offset="1" stop-color="#1f6d43"/></linearGradient>
  <radialGradient id="a-lav" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#dccfff"/><stop offset=".6" stop-color="#a98be8"/><stop offset="1" stop-color="#7c5fc4"/></radialGradient>
  <radialGradient id="a-petal" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="#ffeef0"/><stop offset=".6" stop-color="#f9bfc6"/><stop offset="1" stop-color="#e58f9d"/></radialGradient>
  <radialGradient id="a-sun" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffe9a3"/><stop offset="1" stop-color="#eda928"/></radialGradient>
  <linearGradient id="a-cactus" x1="0" x2="1"><stop offset="0" stop-color="#93dcae"/><stop offset=".5" stop-color="#4fae76"/><stop offset="1" stop-color="#2b8054"/></linearGradient>
  <linearGradient id="a-gold" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#f7dc7c"/><stop offset=".55" stop-color="#d9ae3c"/><stop offset="1" stop-color="#a67a1e"/></linearGradient>
  <mask id="a-slits" maskUnits="userSpaceOnUse" x="-60" y="-110" width="120" height="130"><rect x="-60" y="-110" width="120" height="130" fill="#fff"/><path d="M-60-30L-16-36M-60-58L-16-56M60-30L16-36M60-58L16-56" stroke="#000" stroke-width="7" stroke-linecap="round"/></mask>
  <radialGradient id="a-drop" cx=".35" cy=".55" r=".75"><stop offset="0" stop-color="#d9f0ff"/><stop offset=".5" stop-color="#7fbdf3"/><stop offset="1" stop-color="#3f7fe0"/></radialGradient>
  <linearGradient id="a-lock" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#86e0a2"/><stop offset=".6" stop-color="#3fae6b"/><stop offset="1" stop-color="#23784a"/></linearGradient>
</defs></svg>`;

const pot = (fill: string) => `<path d="M54 180h92l-10 58q-2 12-14 12H78q-12 0-14-12z" fill="url(#${fill})"/>
  <path d="M56 188h88l-1.5 9H57.500z" fill="#3b2f28" opacity=".14"/><rect x="44" y="164" width="112" height="26" rx="13" fill="url(#${fill})"/>
  <rect x="56" y="169" width="42" height="6" rx="3" fill="#fff" opacity=".45"/>`;

/** One leaf growing up from (x, y), turned by `deg`. */
const leaf = (x: number, y: number, len: number, w: number, deg: number, fill = "a-leaf") =>
  `<g transform="translate(${x} ${y}) rotate(${deg})"><path d="M0 0C${w} ${-len * 0.2} ${w} ${-len * 0.75} 0 ${-len}C${-w} ${-len * 0.75} ${-w} ${-len * 0.2} 0 0z" fill="url(#${fill})"/>
  <path d="M0 ${-len * 0.12}V${-len * 0.82}" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".35"/></g>`;

const stem = (d: string, w = 7) => `<path d="${d}" fill="none" stroke="#459f69" stroke-width="${w}" stroke-linecap="round"/>`;

const plant = (potFill: string, foliage: string) =>
  `<svg viewBox="0 0 200 252" aria-hidden="true"><g class="foliage">${foliage}</g>${pot(potFill)}</svg>`;

const spike = (x: number, y: number, tilt: number) =>
  `<g transform="translate(${x} ${y}) rotate(${tilt})">${[0, 1, 2, 3, 4]
    .map((i) => `<circle cx="${-6 + i * 0.5}" cy="${i * 13}" r="${6.5 + i * 0.7}" fill="url(#a-lav)"/><circle cx="${6 - i * 0.5}" cy="${i * 13 + 5}" r="${6.5 + i * 0.7}" fill="url(#a-lav)"/>`)
    .join("")}<circle cy="-8" r="6" fill="url(#a-lav)"/></g>`;

/** A split monstera leaf, with its stalk end at (x, y). */
const split = (x: number, y: number, size: number, deg: number, fill = "a-leaf") =>
  `<g transform="translate(${x} ${y}) rotate(${deg}) scale(${size})"><g mask="url(#a-slits)"><path d="M0-8C-14 10-46 0-46-34C-46-70-18-88 0-104C18-88 46-70 46-34C46 0 14 10 0-8z" fill="url(#${fill})"/></g>
  <path d="M0-10V-86" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".35"/></g>`;

/** One fern frond: pairs of small leaves that shrink towards the tip. */
const frond = (deg: number, size = 1) =>
  `<g transform="translate(100 172) rotate(${deg}) scale(${size})"><path d="M0 0V-138" stroke="#a67a1e" stroke-width="4" stroke-linecap="round"/>${[0, 1, 2, 3, 4, 5, 6]
    .map((i) => leaf(0, -34 - i * 15, 34 - i * 3, 9 - i * 0.6, -62, "a-gold") + leaf(0, -34 - i * 15, 34 - i * 3, 9 - i * 0.6, 62, "a-gold"))
    .join("")}${leaf(0, -132, 22, 7, 0, "a-gold")}</g>`;

const blossom = (x: number, y: number, size = 1) =>
  `<g transform="translate(${x} ${y}) scale(${size})">${[0, 72, 144, 216, 288].map((a) => `<ellipse cy="-11" rx="9" ry="12" fill="url(#a-petal)" transform="rotate(${a})"/>`).join("")}<circle r="5" fill="url(#a-sun)"/></g>`;

const bark = (d: string, w: number) => `<path d="${d}" fill="none" stroke="#8a5a3a" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const cloud = (x: number, y: number, size: number, fill: string) =>
  `<g transform="translate(${x} ${y}) scale(${size})" fill="url(#${fill})"><circle cx="-28" cy="4" r="20"/><circle cx="28" cy="4" r="20"/><circle cy="-10" r="28"/><rect x="-46" y="2" width="92" height="22" rx="11"/></g>`;

const ART: Record<string, string> = {
  leafy: plant(
    "a-pot",
    [leaf(100, 172, 112, 34, -62, "a-leaf2"), leaf(100, 172, 112, 34, 62, "a-leaf2"), leaf(100, 172, 136, 36, -32), leaf(100, 172, 136, 36, 32), leaf(100, 172, 160, 38, 0, "a-leaf2")].join(""),
  ),
  lavender: plant(
    "a-pot2",
    stem("M100 172Q92 110 58 82", 5) + stem("M100 172Q108 110 142 82", 5) + stem("M100 172Q98 110 80 60", 5) + stem("M100 172Q102 110 120 60", 5) + stem("M100 172V50", 5) +
      leaf(98, 172, 62, 13, -48) + leaf(102, 172, 62, 13, 48) + spike(50, 58, -24) + spike(150, 58, 24) + spike(76, 30, -10) + spike(124, 30, 10) + spike(100, 14, 0),
  ),
  flower: plant(
    "a-pot3",
    stem("M100 172V74") + leaf(100, 158, 74, 21, -56) + leaf(100, 146, 70, 20, 56, "a-leaf2") +
      `<g transform="translate(100 60)">${[0, 60, 120, 180, 240, 300].map((a) => `<ellipse cy="-28" rx="19" ry="26" fill="url(#a-petal)" transform="rotate(${a})"/>`).join("")}<circle r="15" fill="url(#a-sun)"/></g>`,
  ),
  cactus: plant(
    "a-pot2",
    `<path d="M76 132H62q-12 0-12-14v-14" fill="none" stroke="url(#a-cactus)" stroke-width="23" stroke-linecap="round" stroke-linejoin="round"/>
     <path d="M124 116h12q12 0 12-14V90" fill="none" stroke="#3c9a68" stroke-width="21" stroke-linecap="round" stroke-linejoin="round"/>
     <rect x="70" y="52" width="60" height="130" rx="30" fill="url(#a-cactus)"/>
     <path d="M88 80v84M112 80v84" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 13" opacity=".7"/>
     <g transform="translate(100 50)">${[0, 72, 144, 216, 288].map((a) => `<ellipse cy="-9" rx="7.5" ry="10" fill="url(#a-petal)" transform="rotate(${a})"/>`).join("")}<circle r="5" fill="url(#a-sun)"/></g>`,
  ),
  succulent: plant(
    "a-pot3",
    [-78, 78].map((d) => leaf(100, 174, 76, 24, d, "a-leaf2")).join("") + [-50, 50].map((d) => leaf(100, 174, 92, 27, d)).join("") + [-24, 24].map((d) => leaf(100, 174, 100, 27, d, "a-leaf2")).join("") + leaf(100, 176, 88, 27, 0),
  ),
  monstera: plant(
    "a-pot",
    stem("M100 172Q92 140 62 118", 6) + stem("M100 172Q110 140 142 124", 6) + stem("M100 172V92", 6) + split(64, 124, 0.78, -42, "a-leaf2") + split(138, 130, 0.72, 44, "a-leaf2") + split(100, 104, 0.92, 2),
  ),
  bonsai: plant("a-pot3", bark("M96 174Q86 144 106 126T104 84", 15) + bark("M104 128Q128 122 142 108", 9) + bark("M98 140Q76 132 62 122", 8) + cloud(54, 110, 0.72, "a-leaf2") + cloud(148, 96, 0.76, "a-leaf2") + cloud(102, 62, 1.1, "a-leaf")),
  fern: plant("a-pot2", frond(-58, 0.8) + frond(58, 0.8) + frond(-30, 0.95) + frond(30, 0.95) + frond(0, 1.04)),
  sakura: plant(
    "a-pot",
    bark("M98 174Q92 130 104 100T126 34", 10) + bark("M100 116Q76 98 56 66", 7) + bark("M108 92Q138 88 152 72", 6) +
      [[126, 30, 1.15], [104, 58, 0.95], [142, 52, 0.8], [54, 60, 1.15], [74, 88, 0.95], [40, 84, 0.75], [156, 74, 1.05], [132, 92, 0.8], [100, 112, 0.8]].map(([x, y, size]) => blossom(x, y, size)).join(""),
  ),
  sunny: plant("a-pot", stem("M100 172Q98 130 100 96", 8) + leaf(100, 104, 92, 32, -50) + leaf(100, 112, 84, 29, 52, "a-leaf2")),
  drop: `<svg viewBox="0 0 40 50" aria-hidden="true"><path d="M20 2C20 2 4 21 4 32a16 16 0 0 0 32 0C36 21 20 2 20 2z" fill="url(#a-drop)"/><ellipse cx="13" cy="31" rx="3" ry="6" fill="#fff" opacity=".7"/></svg>`,
  lock: `<svg viewBox="0 0 100 120" aria-hidden="true"><path class="shackle" d="M28 62V36a22 22 0 0 1 44 0v26" fill="none" stroke="#b8a690" stroke-width="12" stroke-linecap="round"/>
    <rect x="10" y="52" width="80" height="62" rx="18" fill="url(#a-lock)"/><rect x="22" y="60" width="30" height="6" rx="3" fill="#fff" opacity=".45"/>
    <path d="M36 84l10 10 19-20" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  /** The camera's verdict: a tick while upright, a gentle "up" arrow while slouching. */
  badge: `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M8 34V20Q8 8 20 8h14M86 8h14q12 0 12 12v14M112 86v14q0 12-12 12H86M34 112H20q-12 0-12-12V86" fill="none" stroke="#5ccfb0" stroke-width="7" stroke-linecap="round"/>
    <circle cx="60" cy="60" r="36" fill="url(#a-lock)"/><path d="M44 61l11 11 21-23" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
    <g class="nudge"><circle cx="60" cy="60" r="36.5" fill="url(#a-sun)"/><path d="M60 78V44M45 58l15-15 15 15" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`,
  /** Hugo's eyelids, lined up with hugo-head.webp. */
  lids: `<svg viewBox="0 0 645 900" aria-hidden="true"><clipPath id="a-eyes"><ellipse cx="269" cy="245" rx="42" ry="43"/><ellipse cx="434" cy="224" rx="38" ry="41"/></clipPath>
    <g clip-path="url(#a-eyes)"><g class="lid"><rect x="220" y="110" width="98" height="92" fill="#f8d3b8"/><rect x="220" y="198" width="98" height="5" fill="#b98568"/><rect x="390" y="90" width="90" height="92" fill="#f8d3b8"/><rect x="390" y="178" width="90" height="5" fill="#b98568"/></g></g></svg>`,
};

export function hydrateArt() {
  document.body.insertAdjacentHTML("afterbegin", DEFS);
  document.querySelectorAll<HTMLElement>("[data-art]").forEach((el) => (el.innerHTML = ART[el.dataset.art!] ?? ""));
}
