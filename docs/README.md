# SitWise docs

Start here. These files describe what SitWise is, how it is built, and where the work stands.

| File | Read it for |
| --- | --- |
| [overview.md](overview.md) | What the product is and every feature it should have (the spec from the project paper) |
| [architecture.md](architecture.md) | How the Chrome extension is put together: pages, files, data flow, storage, Chrome-specific rules |
| [phases.md](phases.md) | The build plan, phase by phase, with status. **Update this when a phase moves.** |

## One-paragraph summary

SitWise is a Chrome extension (Manifest V3) for ForgeHacks December 2026 (deadline **Dec 27, 2026**). It runs in Chrome's side panel. It uses the webcam and MediaPipe Pose Landmarker, all on-device, to measure shoulder tilt and head height against the user's own calibrated baseline. Good posture earns Water Drops that grow a plant. Hugo, an owl, gives gentle cues in comic-style speech bubbles. It also has Focus Sprints, 8 plants, 10 badges, an Insights tab, and a Demo Mode for judges without a webcam. Nothing leaves the device. It is not medical advice.
