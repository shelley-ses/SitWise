# SitWise: product overview

Source: the project paper "SitWise Field Notes, ForgeHacks December 2026, Vol. 01".

**Tagline:** A quiet desk companion that turns everyday posture into a living garden.

## The problem and the approach

Most posture tools act like hall monitors: red boxes, buzzing every ten seconds, uninstalled by Friday. SitWise is calm. Hugo the owl and a plant sit beside the browser, and the plant grows only while the user sits comfortably upright. There are no cloud uploads, no video recordings and no constant popups.

## Hard rules

- **On-device only.** Webcam frames never leave the browser. No analytics, no remote calls at runtime.
- **Non-medical.** Every piece of text is framed as everyday desk awareness. A disclaimer is visible in the app (Settings) and on Devpost.
- **Gentle.** Hugo speaks in his bubble in the side panel, with a quiet, silent system notification wherever you are, and a bubble on the web page you're reading. The notification and the page bubble can each be turned off in Settings. Brief leans are ignored (see the drift filter), and Hugo speaks once per slouch, with at most one reminder a minute.
- **Everything persists locally** (`chrome.storage.local`).

## Pose tracking

- MediaPipe Pose Landmarker (`@mediapipe/tasks-vision`), bundled with the extension.
- Landmarks used: nose (0), left/right ear (7, 8), left/right shoulder (11, 12).
- **Shoulder tilt (°):** the angle of the line between the shoulders.
- **Head height (%):** how far the nose sits above the shoulder midpoint, normalised by shoulder width, compared with the baseline. Negative means the head has dropped.
- **Status:** `No pose` / `Aligned` / `Drifting` (inside the grace window) / `Slouching`.

## Calibration flow

1. The user presses **Start Camera**.
2. Hugo shows an **upright prompt** card: sit in a *comfortable, natural* upright pose, not stiff or forced.
3. A **2-second baseline scan** averages the user's own relaxed pose. From then on, all checks are relative to that baseline.
4. A reminder appears: recalibrate if the screen, laptop or chair moves.

## Smart drift filter

When posture dips, a grace countdown runs (1–15 s, default 5 s) before it counts as slouching. This filters out reaching for water or glancing at a phone. A rolling average smooths the jittery landmarks. Each lean that recovers inside the grace window is counted as **filtered**.

## Economy (two currencies)

- **Water Drops 💧:** earned automatically while aligned. Spent with **Water Plant (-1 Drop)** to grow the *active* plant.
- **Acorns 🌰:** earned from Focus Sprints, level-ups, completed plants, badges and Desk Resets. Spent to unlock new plants.

## Plants (8, each grows on its own)

Sunny Sprout, Chill Succulent, Lavender Pot, Cozy Monstera, Desk Bonsai, Golden Fern, Sakura Branch, Moon Cactus.

- Watering feeds only the active plant (growth 0–100%).
- The active plant **mirrors posture live**: it droops while the user is slouching and recovers when they sit upright.
- At 100% a plant gets a crown 👑 and moves to the **Completed Shelf**.
- There is a user level (shown as `Lv. N`). Levelling up gives Acorns.

## Focus Sprint

Presets for Work, Study, Gaming, Reading and Creative, or a custom label, from 1 to 120 minutes (default 15). Start / Reset / Customize. Finishing a sprint awards bonus Drops and Acorns.

## Buddy Streak

A daily posture check-in with Hugo. The streak counts consecutive days with a check-in.

## Badges (10, each gives bonus Acorns automatically)

First Calibration, 10-Minute Spark, 30-Minute Flow, Hour Hero, First Bloom, Green Thumb, Steady Shoulders, Desk Resetter, Check-In Habit, Botanical Star.

## Tabs

The panel is kept calm: one header (logo, a Drops + Acorns chip, a settings button), a quiet text tab strip under it (Today · Garden · You), one main card per screen, and details only on demand. Design canvas: "SitWise side panel redesign" (claude.ai artifact, Dec 22).

1. **Today:** camera card (camera off: sleeping Hugo and one Start camera button; camera on: a one-line status strip, e.g. "Sitting comfy · Tilt 2.1°", with your camera view, readout and Calibrate shown under it; tapping the strip folds the video away, and calibration prompts always show it), the plant card (Hugo's bubble on top, "tap Hugo for a tip", the plant, level and growth, Water, next-Drop time), Focus Sprint and Buddy Streak as two small tiles, Check in (hidden once done for the day), and 30s Desk Reset (+1 Drop, +5 Acorns).
2. **Garden:** the 8 plants, unlock/select, Completed Shelf.
3. **You:** today's numbers (Aligned %, leans ignored, focus minutes), 1-tap Comfort Check-In (Great / Okay / Tense), Ask Hugo chips, the 10 badges (locked and unlocked), then Settings: grace period slider, Hugo's nudges (web pages, notifications), camera (mirror, landmarks, camera position tip), chimes, Demo Mode (simulated posture for judges without a webcam, in its own garden, also offered under Start camera), Replay guide, Reset data, the non-medical disclaimer.

## Proposed on-device AI (stretch, after the core)

1. **Adaptive fatigue detection:** compare head height at minute 5 and minute 25 of a sprint, then suggest a shoulder roll early.
2. **Smart drift filtering:** a rolling average plus the grace window (part of the core).
3. **Personalized baseline:** relative shifts, not textbook angles (part of the core).
4. **Dynamic sprint pacing:** learn when alignment usually dips, then offer a shorter block.
5. **Comfort pattern linking:** relate check-ins to alignment %. Non-medical framing.

## Submission checklist (Devpost)

- [ ] One-line tagline
- [ ] 2–3 minute demo video (real webcam tracking and live plant mirroring)
- [x] Demo Mode works without a webcam
- [ ] Privacy statement (100% local, zero uploads)
- [ ] Non-medical disclaimer in the app and on Devpost
- [x] Screenshots: Home, Garden, Badges, Insights, calibration prompt (`docs/screenshots/`)
