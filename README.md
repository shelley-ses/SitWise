# SitWise

A quiet desk companion that turns everyday posture into a living garden. It's a Chrome extension built for ForgeHacks December 2026.

Pose detection runs 100% on-device (MediaPipe Pose Landmarker). No video is recorded or uploaded. SitWise is not a medical device.

## Run it

```
npm install
npm run assets   # bundles MediaPipe WASM + downloads the pose model (once)
npm run build    # → dist/
```

Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick `dist/`.
Click the SitWise toolbar icon to open the side panel.

Docs for the project: [docs/](docs/README.md)
