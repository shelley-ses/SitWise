# SitWise: product overview

Source: the project paper "SitWise Field Notes, ForgeHacks December 2026, Vol. 01".

**Tagline:** A quiet desk companion that turns everyday posture into a living garden.

## The problem and the approach

Most posture tools act like hall monitors: red boxes, buzzing every ten seconds, uninstalled by Friday. SitWise is calm. Hugo the owl and a plant sit beside the browser, and the plant grows only while the user sits comfortably upright. There are no cloud uploads, no video recordings and no constant popups.

## Hard rules

- **On-device only.** Webcam frames never leave the browser. No analytics, no remote calls at runtime.
- **Non-medical.** Every piece of text is framed as everyday desk awareness. A disclaimer is visible in the app (Settings) and on Devpost.
- **Gentle.** Cues come from Hugo's speech bubble: in the side panel, or on the web page you're reading. Only when the bubble can't be seen (you're in another app, or on a Chrome page like New Tab) does Hugo send a quiet, silent system notification, and that can be turned off in Settings. Brief leans are ignored (see the drift filter), and Hugo speaks once per slouch, with at most one reminder a minute.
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

1. **Home:** header (Drops, Acorns, help `?`), camera card (Start Camera, Calibrate Baseline, live Shoulder Tilt / Head Height / Status), Hugo bubble ("tap owl for tip", Try 30s Desk Reset), active plant card, Focus Sprint, Buddy Streak.
2. **Garden:** the 8 plants, unlock/select, Completed Shelf.
3. **Badges:** the 10 awards, locked and unlocked.
4. **Insights:** Aligned %, Filtered (brief leans ignored), Focus minutes. Ask Hugo (quick chips). 30s Desk Reset (+1 Drop, +5 Acorns). 1-tap Comfort Check-In (Great / Okay / Tense).
5. **Settings:** grace period slider, chimes, mirror camera, landmark overlay toggle, Replay Guide, Reset Data, Camera Position Tip, non-medical disclaimer, and Demo Mode (simulated posture for judges without a webcam).

## Proposed on-device AI (stretch, after the core)

1. **Adaptive fatigue detection:** compare head height at minute 5 and minute 25 of a sprint, then suggest a shoulder roll early.
2. **Smart drift filtering:** a rolling average plus the grace window (part of the core).
3. **Personalized baseline:** relative shifts, not textbook angles (part of the core).
4. **Dynamic sprint pacing:** learn when alignment usually dips, then offer a shorter block.
5. **Comfort pattern linking:** relate check-ins to alignment %. Non-medical framing.

## Submission checklist (Devpost)

- [ ] One-line tagline
- [ ] 2–3 minute demo video (real webcam tracking and live plant mirroring)
- [ ] Demo Mode works without a webcam
- [ ] Privacy statement (100% local, zero uploads)
- [ ] Non-medical disclaimer in the app and on Devpost
- [ ] Screenshots: Home, Garden, Badges, Insights, calibration prompt
