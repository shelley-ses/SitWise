# SitWise: build phases

Deadline: **Sun Dec 27, 2026** (submit 2–3 h early). Dec 24–25 are off days with no coding.
Status key: ✅ done · 🔨 in progress · ⏳ not started

| Phase | Date | Goal | Status |
| --- | --- | --- | --- |
| 0. Foundations | Dec 21 | Docs, Vite + TS + MV3 scaffold, side panel opens, setup page grants the camera | ✅ (built; check in Chrome) |
| 1. Vision core | Dec 21 | MediaPipe bundled; live tilt/head height; upright prompt; 2 s calibration; drift filter; status | 🔨 code done, needs a live webcam test |
| 2. Home loop | Dec 22 | Hugo bubbles and moods; Drops tick; active plant grows/droops; Focus Sprint; Buddy Streak | 🔨 code done Dec 21, needs a browser check |
| 3. Other tabs | Dec 22 | Garden (8 plants, unlock, shelf), Badges (10), Insights (stats, Ask Hugo chips, Desk Reset, Check-In), Settings, Demo Mode | ✅ (built and checked in Edge Dec 22) |
| 4. Tune and package | Dec 23 | Thresholds across lighting; full test pass; icons; zip for judges; screenshots | 🔨 zip, screenshots and browser check done Dec 22; thresholds need a live webcam |
| — | Dec 24–25 | Off 🎄 | — |
| 5. Story | Dec 26 | 2–3 min demo video, README, Devpost write-up | ⏳ |
| 6. Submit | Dec 27 | Verify links, video visibility and Demo Mode; submit | ⏳ |
| Stretch | any spare time | Fatigue detection, sprint pacing, comfort linking, ~~offscreen tracking~~, ~~on-page Hugo overlay~~ (both ✅ built Dec 21, need a browser check) | 🔨 |

## Phase details and done-when

### Phase 0: Foundations
- [x] `docs/` folder and `CLAUDE.md`
- [x] `package.json`, `tsconfig.json`, `vite.config.ts` (multi-entry: sidepanel, setup, background)
- [x] `public/manifest.json` (sidePanel, storage, CSP with `wasm-unsafe-eval` + `connect-src 'self'`)
- [x] Toolbar icon opens the side panel; first install opens the setup tab
- [x] Icons generated from Hugo's art by `scripts/make-hugo.py` (was `scripts/make-icons.mjs`)
- [ ] Verified by loading `dist/` unpacked in Chrome
- **Done when:** loading `dist/` unpacked shows the side panel with its tabs (3 since the Dec 22 redesign: Today, Garden, You).

### Phase 1: Vision core
- [x] `scripts/copy-assets.mjs` bundles the WASM files and model
- [x] `core/pose.ts`, `core/metrics.ts`, `core/drift.ts` (unit tests in `tests/core.test.ts`, run with `npm test`)
- [x] Start Camera → upright prompt → Calibrate (2 s) → live stats + status; Hugo reacts to status changes
- [x] Settings already has: grace slider, mirror, landmarks, camera tip, disclaimer, Reset Data
- [x] Torso and upper-back checks without hips: `slump` (shoulders sink in the frame), `hunch` (ears sink toward the shoulders), `forward` (ears ahead of the shoulders in MediaPipe z, median-smoothed). Old baselines skip them until the user recalibrates.
- [x] Laptop slump: when the shoulders leave the bottom of the frame, the head's drop in the frame still counts as `slump` (not "no pose"). Hysteresis (`HYSTERESIS = 0.7`) keeps a slouch near the line from resetting the grace window. A live readout line under the stats shows Slump / Ears / Forward for tuning.
- [x] "Teach Hugo your slouch": calibration is upright (2 s) then the user's own slouch (3 s). `core/learn.ts` trains a logistic regression on-device (noise floors per feature, rejects a "slouch" too close to upright) and stores it in `baseline.model`. A slouch is flagged when the model says p ≥ 0.5 (exit below 0.3) or a fixed rule fires. The readout shows "Your slouch NN%".
- [ ] Live webcam test: thresholds (`DEFAULT_THRESHOLDS` in `core/metrics.ts`: tilt 7°, head drop 12%, close 18%, slump 0.2 shoulder widths, hunch 15%, forward 0.25 shoulder widths) feel right
- **Done when:** sitting up shows Aligned, a sustained slouch turns to Slouching after the grace period, and a brief lean counts as Filtered.

### Phase 2: Home loop
- [x] `core/economy.ts` (pure, tests in `tests/economy.test.ts`): plant catalog (waters, unlock cost, reward), Drops from aligned time (1 per 60 s, `DROP_EVERY_MS`), watering, levels (XP: water 5, plant grown 25, check-in 5, sprint = minutes; level-up +10 Acorns), sprint rewards (ceil(min/10) Drops, ceil(min/3) Acorns, ×1.5 Acorns for a comfy sprint: ≥ 70% aligned over ≥ half of it), Buddy Streak (+2 Acorns a day, +10 on every 7th day in a row)
- [x] State: `dropProgressMs`, `xp`, `plants`, `activePlant`, `sprint`, `streak` (old saves get defaults)
- [x] Worker: `game` message → `economy.act`, broadcasts `game:events`; `state:add` turns aligned time into Drops (works with the panel closed); the sprint ends on a `chrome.alarms` alarm (new `alarms` permission), and any message or browser start settles an overdue sprint
- [x] Home cards in `ui/plant-card.ts`, `ui/sprint-card.ts`, `ui/streak-card.ts`: plant grows in size, sways when aligned, droops and fades while slouching, crown at 100%; water rain; level + XP bar; next-Drop meter; sprint countdown, presets, custom label, 1–120 min; streak with week dots. Hugo reacts to every event (`gameLine` in `ui/hugo.ts`).
- [x] Layout checked in a headless render with a stubbed `chrome` API
- [ ] Browser check: Drops tick while aligned, Water grows the plant, slouch droops it, a short (1 min) sprint pays out with the panel open and closed, check-in once a day
- Garden unlock/select already exist as actions (`unlock`, `select`); the Garden tab UI comes in Phase 3.
- **Done when:** sitting aligned earns Drops, watering grows the active plant, slouching droops it, a sprint completes with rewards, and Hugo reacts.

### Phase 3: Other tabs
- [x] Dec 22 declutter redesign: 5 tabs → 3 (Today, Garden, You; Badges, Insights and Settings live under You), text tab strip at the top, camera card → status strip with the video under it (foldable), Hugo speaks from the plant card, sprint and streak as tiles, settings grouped in disclosures, 1.5px borders with the hard shadow only on the plant card, `--ink-soft` darkened to #6e5f54 for contrast. Checked in a headless render at 380px (camera off, live, details open, You).
- [x] Garden tab (`ui/garden-tab.ts`): unlock, select, Completed Shelf
- [x] Badges (`core/badges.ts`): awarded by the worker after any change, paid once; tap one to see its goal
- [x] You tab (`ui/you-tab.ts`): numbers are now really today's (they used to be all-time), Comfort Check-In, Ask Hugo (local answers from your own numbers)
- [x] 30s Desk Reset (`ui/desk-reset.ts`): pays only after the full 30 s; tracking and nudges pause meanwhile
- [x] Chimes (off by default) and Demo Mode (`core/demo.ts`): simulated person, 6× time, its own save, pose buttons
- [ ] Browser check of the redesign by hand: calibration prompts open the camera details, Stop camera, sprint customize form, check-in hides after use
- **Done when:** every element listed in `overview.md` → Tabs exists and persists across a panel reload.

### Phase 4: Tune and package
- [x] `npm run check:browser`: loads `dist/` into throwaway Edge/Chrome profiles and plays through Demo Mode, the Garden, badges, Desk Reset, a sprint with the panel closed, the page bubble and system notification, and the real engine starting on a fake camera. Also takes the screenshots in `docs/screenshots/`.
- [x] `npm run package`: `sitwise-<version>.zip` for the judges, with a short how-to inside
- [ ] Thresholds with a real person and webcam, in bright, dim and backlit rooms (needs a human)
- [ ] By hand in Chrome: Hugo's bubble on a web page, the system notification, the chime
- [ ] Load the zip into a fresh Chrome profile once
- **Done when:** a fresh Chrome profile can load the zip, run Demo Mode, and pass the Submission checklist items that can be done in the app.
