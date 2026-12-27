# SitWise: architecture

SitWise is a Chrome extension (Manifest V3), written in TypeScript and built with Vite.

## Why it is shaped this way

| Chrome constraint | What we do |
| --- | --- |
| A popup closes when it loses focus, which would kill the camera | The UI lives in the **side panel** (`chrome.sidePanel`). Clicking the toolbar icon opens it. |
| The camera permission prompt is unreliable inside a side panel | A one-time **setup page** (`setup.html`) opens in a normal tab and calls `getUserMedia`. Pressing Start without permission opens it and asks right away. Chrome then remembers the permission for the extension's origin, so the side panel and the offscreen engine can use the camera. |
| MV3 forbids remotely hosted code | MediaPipe WASM files and the `.task` model are **bundled** in `public/` and loaded with `chrome.runtime.getURL`. |
| WASM needs extra CSP permission | `manifest.json` → `content_security_policy.extension_pages` includes `'wasm-unsafe-eval'`. |
| MediaPipe has a built-in usage logger that POSTs to `odml.pa.googleapis.com` every 60 s, and no API turns it off | The CSP sets `connect-src 'self' blob: data:`, so Chrome itself blocks every outbound request from extension pages. This *enforces* the "zero uploads" promise. A console error about the blocked log request is expected and harmless. |
| Hugo should reach you on the page you're reading, but a system popup would break "gentle" | The side panel injects `content.js` into the **active tab only when Hugo speaks** (`scripting` + `host_permissions: <all_urls>`). It draws one bubble in a closed shadow root, reads nothing from the page and sends nothing. Protected pages (`chrome://`, the Web Store) are skipped, and the side panel bubble still speaks. |
| The on-page bubble can't be seen from another app, or on Chrome pages (New Tab, `chrome://`, the Web Store) | The service worker also sends a silent `chrome.notifications` message from Hugo on every nudge, in Chrome or out. It is cleared when you sit back up. Toggle: Settings → Hugo's nudges → Notifications (`settings.osNudges`), with a "Send a test" button, because an extension can't tell when the operating system blocks Chrome's notifications. |
| The service worker cannot use the camera, and closing the side panel would kill tracking | Tracking runs in an **offscreen document** (`offscreen.html`, reason `USER_MEDIA`) that the service worker creates on Start Camera and closes on Stop Camera. The side panel is only a view: its own camera preview, plus landmarks and readings streamed over the `sitwise-live` port. The toolbar badge says "on" while tracking. |
| Hidden documents get no `requestAnimationFrame` and throttled timers | `pose.ts` pulls frames straight from the camera track with `MediaStreamTrackProcessor` (promise-based, so throttling doesn't touch it) and hands MediaPipe an `ImageBitmap`. |
| Offscreen documents only get `chrome.runtime` (no storage, tabs or scripting) | The **service worker owns AppState** and is the only writer to `chrome.storage.local`. The panel sends `state:patch` (settings, baseline), the engine sends `state:add` (stat counters), and the worker broadcasts `state:changed`. It also posts Hugo's page bubble for the engine. Message types are in `core/messages.ts`. |

## File layout

```
manifest.json            MV3 manifest (copied into dist/ by Vite from public/)
public/
  manifest.json
  icons/                 extension icons (generated from Hugo's art by scripts/make-hugo.py)
  hugo/hugo.png          Hugo's portrait (panel, on-page bubble; web-accessible so pages can show it)
  mediapipe/wasm/        copied from node_modules by scripts/copy-assets.mjs (gitignored)
  models/                pose_landmarker_lite.task, downloaded by scripts/copy-assets.mjs (gitignored)
src/
  background.ts          service worker: side panel + setup tab; owns AppState (single writer); offscreen lifecycle; page bubble
  offscreen.html/.ts     tracking engine: camera → pose → drift → stats + page nudges; keeps running with the panel closed
  sidepanel.html/.ts     main app: 3 tabs (Today, Garden, You); a live view of the engine (preview, landmarks, calibration, Hugo)
  setup.html/.ts         camera permission and welcome
  content.ts             on-page Hugo bubble, injected on demand (no runtime imports: Chrome runs it as a classic script)
  styles.css             shared cozy theme
  core/
    camera.ts            getUserMedia + camera error kinds (no MediaPipe, so the panel stays light)
    pose.ts              MediaPipe wrapper: camera track → landmarks (engine only)
    messages.ts          message and port types between panel, worker and engine
    metrics.ts           landmarks → tilt, head height, distance, slump, hunch, forward head; baseline math (pure, testable)
    drift.ts             rolling average + grace-window state machine; personal model OR fixed rules (pure, testable)
    learn.ts             "Teach Hugo your slouch": logistic regression on 6 features vs the upright baseline (pure, testable)
    state.ts             app state type, defaults, pure patch/add merging; storage read/write (worker only)
    economy.ts           drops, acorns, plants, levels, sprints, streak, Desk Reset (pure rules). Player actions → state + events
    nudge.ts             when the on-page bubble shows, reminds, thanks or hides (pure, testable)
    badges.ts            the 10 badges: goal, progress, awarding (pure)
    demo.ts              Demo Mode: simulated landmarks, the Auto script, the demo garden (pure)
  demo-ticker.ts         worker timer for Demo Mode (hidden pages get slowed timers, workers don't)
  ui/hugo.ts             Hugo's face (mood SVG), lines, and anti-nag speech timing
  ui/icons.ts            the SitWise icon set (inline SVG, ink outline + palette CSS vars); `<span class="i" data-icon="name">` + hydrateIcons()
  ui/plant-card.ts       Home: active plant (mirrors posture), water, level, next-Drop meter
  ui/sprint-card.ts      Home: Focus Sprint (countdown, presets, customize)
  ui/streak-card.ts      Home: Buddy Streak (check-in, week dots)
  ui/garden-tab.ts       Garden: plants, unlock/select, Completed Shelf
  ui/you-tab.ts          You: numbers, Comfort Check-In, Ask Hugo, badges
  ui/guide.ts            the in-panel guide dialog (first run, Settings → Replay guide)
  ui/menu.ts             the dropdown used for skies and Ask Hugo
  ui/desk-reset.ts       the 30s Desk Reset dialog
  ui/demo-figure.ts      draws the simulated person in place of the camera picture
  ui/chime.ts            soft synthesised chime for good moments
  web/                   the landing page (`npm run build:web` → dist-web/), with the real panel running in an iframe
  web/privacy.html       the privacy page, linked from the landing page's footer
  web/chrome-shim.ts     stands in for the worker and engine there: visitor's webcam or Demo Mode, nothing saved
  web/demo.html          the panel page; its CSP blocks requests to other servers, like the extension's
scripts/copy-assets.mjs  copies the MediaPipe WASM files and fetches the model at dev time (never at runtime)
scripts/browser-check.mjs  end-to-end check in a real browser + screenshots (`npm run check:browser`)
scripts/package.mjs      zips dist/ for sharing (`npm run package`)
scripts/make-hugo.py     builds public/hugo/hugo.png and public/icons/* from art/hugo-source.png (dev time, needs Pillow)
scripts/make-hugo-layers.py  splits art/hugo-chair.webp into src/web/hugo-*.webp, so Hugo can slouch on the landing page
scripts/make-icons.mjs   legacy placeholder icons; only runs with --legacy
art/hugo-source.png      Hugo's source art (1024 px)
tests/                   node:test unit tests for the pure core (`npm test`, Node 24 runs .ts directly)
docs/                    these docs
```

## Data flow

```
offscreen engine:  webcam frame → pose.ts (MediaPipe, ~15 fps) → metrics.ts → drift.ts (smooth + grace window)
                   → status: aligned / drifting / slouching
                   → stats (state:add every 3 s) and nudge.ts (page bubble) → service worker
                   → live port → side panel (if open): live stats, landmarks, Hugo bubble/mood
service worker:    AppState in memory → chrome.storage.local (debounced) → state:changed broadcast
                   aligned time in state:add → economy.earnFromAligned → Drops (panel open or not)
side panel:        button → { type: "game", action } → worker → economy.act → state:changed + game:events → Hugo reacts
sprint timer:      chrome.alarms at sprint.endsAt → worker → economy.settleSprint (also on any message and on browser start)
```

Demo Mode swaps the first step for `demo.ts`, which emits synthetic landmarks. Everything after that step is the same. It runs at 6× time and plays in its own save, `sitwise:demo`: while that key exists Demo Mode is on, and `sitwise:v1` isn't written. Leaving Demo Mode deletes it (settings carry over).

## Storage

One versioned state object under the key `sitwise:v1` in `chrome.storage.local`. It holds baseline, settings, currencies, plants, badges, sprint, streak and stats. Only the service worker writes it (debounced). Other contexts send patches (set a field) or adds (change a counter, safe from two contexts at once). `stats` counts all time and `today` counts the current local day.

## Build and run

```
npm install
npm run assets     # copy MediaPipe WASM + download the pose model (needs internet once)
npm run build      # outputs dist/
```
Load it in Chrome: `chrome://extensions` → Developer mode → **Load unpacked** → select `dist/`.
`npm run dev` rebuilds on change (`vite build --watch`). After a rebuild, click reload on the extension card.

## Conventions

- Keep the pure logic (`metrics`, `drift`, `economy`) free of DOM and Chrome APIs so it stays testable.
- No network calls at runtime (the CSP enforces it).
- `erasableSyntaxOnly` is on, so Node can run the tests directly. No constructor parameter properties, enums or namespaces.
- All user-facing text is gentle and non-medical.
- **No emoji in the UI.** Use the icons in `ui/icons.ts`. Add new ones in the same style: 24×24 viewBox, `var(--ink)` stroke 1.8, fills only from the palette vars in `styles.css`.
- The UI uses the system font (Segoe UI on Windows). Never link Google Fonts, because the CSP blocks it.
- The palette is warm: brown ink and outlines, cream and paper backgrounds, clay and bark accents, green for actions. Same values in `styles.css` and `web/landing.css`. Shapes stay tidy: 1px borders, soft shadows. The wordmark is always deep green "Sit" + deep blue "Wise".
- Animations live in `styles.css` and respect `prefers-reduced-motion`. One-shot effects (bubble pop, counter bump, stat flip, Hugo wiggle) restart through `replay()` in `ui/hugo.ts`.
