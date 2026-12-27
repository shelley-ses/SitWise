// MediaPipe wrapper: webcam → landmarks. Everything is loaded from inside the extension; nothing is fetched remotely.
//
// Runs in the offscreen document, which is hidden. Hidden pages never get requestAnimationFrame and their
// timers are throttled, so frames are pulled straight from the camera track with MediaStreamTrackProcessor.

import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import { openCamera } from "./camera.ts";
import type { Landmark } from "./metrics.ts";

export { CameraStartError, type CameraError } from "./camera.ts";

export type FrameHandler = (landmarks: Landmark[] | undefined, aspect: number, now: number) => void;

const TARGET_FPS = 15;

// Chrome ships MediaStreamTrackProcessor on window pages, but TypeScript's DOM types don't include it.
interface TrackProcessor {
  readable: ReadableStream<VideoFrame>;
}
type TrackProcessorCtor = new (init: { track: MediaStreamTrack }) => TrackProcessor;

export class PoseTracker {
  private landmarker: PoseLandmarker | null = null;
  private loading: Promise<PoseLandmarker> | null = null;
  private stream: MediaStream | null = null;
  private reader: ReadableStreamDefaultReader<VideoFrame> | null = null;
  private running = false;

  private onFrame: FrameHandler;
  /** Called if the camera goes away on its own (unplugged, taken by the OS). */
  onEnded: () => void = () => {};

  constructor(onFrame: FrameHandler) {
    this.onFrame = onFrame;
  }

  get active() { return this.running; }

  /** Loads the model (a few seconds the first time). Safe to call more than once. */
  load(): Promise<PoseLandmarker> {
    if (this.landmarker) return Promise.resolve(this.landmarker);
    this.loading ??= (async () => {
      const fileset = await FilesetResolver.forVisionTasks(chrome.runtime.getURL("mediapipe/wasm"));
      const make = (delegate: "GPU" | "CPU") =>
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: chrome.runtime.getURL("models/pose_landmarker_lite.task"), delegate },
          runningMode: "VIDEO",
          numPoses: 1,
        });
      try {
        this.landmarker = await make("GPU");
      } catch (err) {
        console.warn("SitWise: GPU delegate failed, using CPU", err);
        this.landmarker = await make("CPU");
      }
      return this.landmarker;
    })();
    return this.loading;
  }

  async start() {
    if (this.running) return;
    const landmarker = await this.load();
    this.running = true; // before open(): the frame loop it starts checks this
    this.retries = 0;
    try {
      await this.open(landmarker);
    } catch (err) {
      this.running = false;
      this.release();
      throw err;
    }
  }

  stop() {
    this.running = false;
    this.release();
  }

  /** Opens the camera and starts pulling frames from it. */
  private async open(landmarker: PoseLandmarker) {
    const Processor = (globalThis as unknown as { MediaStreamTrackProcessor?: TrackProcessorCtor }).MediaStreamTrackProcessor;
    if (!Processor) throw new Error("MediaStreamTrackProcessor isn't available in this browser");
    this.stream = await openCamera();
    const track = this.stream.getVideoTracks()[0];
    this.reader = new Processor({ track }).readable.getReader();
    void this.loop(landmarker, this.reader);
  }

  private release() {
    this.reader?.cancel().catch(() => {});
    this.reader = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  private retries = 0;

  /** The feed can drop for a moment (another page opening the camera, a driver hiccup). Reopen before giving up. */
  private async recover(landmarker: PoseLandmarker) {
    this.release();
    while (this.running && this.retries < 2) {
      this.retries++;
      await new Promise((r) => setTimeout(r, 500 * this.retries));
      if (!this.running) return;
      try {
        await this.open(landmarker);
        console.warn("SitWise: camera reopened");
        return;
      } catch (err) {
        console.warn("SitWise: camera reopen failed", err);
      }
    }
    if (this.running) {
      this.stop();
      this.onEnded();
    }
  }

  private async loop(landmarker: PoseLandmarker, reader: ReadableStreamDefaultReader<VideoFrame>) {
    let lastRun = -Infinity;
    let lastTs = -1;
    while (this.running) {
      let frame: VideoFrame | undefined;
      try {
        const r = await reader.read();
        if (r.done) {
          if (this.running) console.warn("SitWise: camera stream ended", this.stream?.getVideoTracks()[0]?.readyState);
          break;
        }
        frame = r.value;
      } catch (err) {
        if (this.running) console.warn("SitWise: camera stream failed", err);
        break;
      }
      const now = performance.now();
      if (now - lastRun < 1000 / TARGET_FPS || !this.running || reader !== this.reader) {
        frame.close();
        continue;
      }
      lastRun = now;
      try {
        // MediaPipe needs width/height on its input, which VideoFrame doesn't have, so hand it an ImageBitmap.
        const aspect = frame.displayWidth / frame.displayHeight;
        const bitmap = await createImageBitmap(frame);
        frame.close();
        frame = undefined;
        const ts = Math.max(now, lastTs + 1); // detectForVideo needs strictly increasing timestamps
        lastTs = ts;
        const result = landmarker.detectForVideo(bitmap, ts);
        bitmap.close();
        this.retries = 0; // frames are flowing again
        this.onFrame(result.landmarks[0], aspect, now);
      } catch (err) {
        console.warn("SitWise: frame skipped", err);
      } finally {
        frame?.close();
      }
    }
    // The stream ended without stop() being called. Only the current reader's loop may recover.
    if (this.running && reader === this.reader) void this.recover(landmarker);
  }
}
