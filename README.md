<p align="center">
  <img src="docs/assets/logo.png" alt="SitWise logo: Hugo the owl in a desk chair, holding a webcam" width="360">
</p>

<h3 align="center">A quiet desk companion that turns everyday posture into a living garden.</h3>

<p align="center">
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-MV3-4285F4?logo=googlechrome&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-Vite-3178C6?logo=typescript&logoColor=white">
  <img alt="100% on-device" src="https://img.shields.io/badge/privacy-100%25%20on--device-5CCB7F">
  <img alt="ForgeHacks Dec 2026" src="https://img.shields.io/badge/ForgeHacks-Dec%202026-5B7CFA">
</p>

---

## 🦉 Meet Hugo

You've been hunched over your laptop for two hours. You know you have. Your shoulders know it too.

Most posture apps deal with this like a hall monitor: red boxes, a buzz every ten seconds, and an uninstall by Friday.

**SitWise works differently.** Hugo the owl lives in your Chrome side panel next to a small potted plant. While you sit comfortably upright, the plant grows. When you slouch, it droops a little, and Hugo leans in with a gentle nudge. Sit back up and it perks right up again.

You don't get alarms or a guilt trip. You get a garden that does better when you do.

---

## ✨ What makes SitWise different

### 🌱 Your posture grows a garden
Sitting aligned earns **Water Drops 💧**, and each one grows your active plant. The plant **mirrors your posture live**: it droops while you slouch and recovers the moment you sit up. Fill it to 100% and it earns a crown 👑 and a spot on your **Completed Shelf**. There are 8 plants to unlock, from Sunny Sprout to Moon Cactus.

### 🧠 It learns *your* slouch
SitWise doesn't measure you against a textbook angle. You calibrate once in about five seconds: two seconds of your natural upright pose, then three seconds of your own slouch. A small model trained **on your device** learns what "you, slouching" looks like, so the checks fit your body, your chair and your camera angle.

### 🙈 It ignores the small stuff
Reached for your coffee? Glanced at your phone? The **smart drift filter** gives you a grace window (5 seconds by default, adjustable) before anything counts. Leans you recover from in time are counted as *filtered* and never become a reminder. Hugo speaks once per slouch, at most once a minute.

### 🔒 Your camera stays yours
Pose tracking runs **100% in your browser** with MediaPipe, which is bundled inside the extension. No frames are uploaded, nothing is recorded, there are no analytics and there are no network calls. Everything SitWise remembers is stored in local Chrome storage.

### 💬 Gentle by design
Hugo's speech bubble shows up in the side panel or on the page you're reading. A quiet, silent system notification reaches you in any app, and you can turn it off.

---

## 🎮 More to grow into

| | |
| --- | --- |
| ⏱️ **Focus Sprints** | 1–120 minute blocks for Work, Study, Gaming, Reading or Creative. Finish one to earn bonus Drops and Acorns 🌰. |
| 🔥 **Buddy Streak** | A daily check-in with Hugo. Don't break the chain. |
| 🏅 **10 Badges** | From *First Calibration* to *Botanical Star*. Each one pays out Acorns. |
| 📊 **Insights** | Aligned %, filtered leans, focus minutes and a 1-tap Comfort Check-In. |
| 🧘 **30s Desk Reset** | A quick stretch break that earns rewards. |
| 🎭 **Demo Mode** | Simulated posture, so you can try everything without a webcam. |

---

## 🚀 Try it in 60 seconds

```bash
npm install
npm run assets   # bundles MediaPipe WASM + fetches the pose model (one time, at build)
npm run build    # outputs to dist/
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `dist/` folder.
3. Click the SitWise toolbar icon, press **Start Camera**, and let Hugo learn your posture.

No webcam handy? Tap **Try Demo Mode** on the first screen. It plays in a separate garden, so yours stays untouched.

---

## 🛠️ Under the hood

- **Chrome Extension (Manifest V3)** with a side panel, built with **TypeScript + Vite**
- **MediaPipe Pose Landmarker** (`@mediapipe/tasks-vision`), bundled locally with no remote code
- Tracks the nose, ears and shoulders to measure **shoulder tilt, head height, slump, hunch and forward lean** against your own baseline
- **On-device logistic regression** trained on your upright and slouch calibration
- A rolling average, a grace window and hysteresis so cues stay calm and don't flicker

More detail is in [docs/](docs/README.md): the [product overview](docs/overview.md), the [architecture](docs/architecture.md) and the [build phases](docs/phases.md).

---

> **Note:** SitWise is an everyday desk-awareness tool, not a medical device. It doesn't diagnose, treat or prevent any condition.

<p align="center">Built with 💙 for <b>ForgeHacks December 2026</b></p>
