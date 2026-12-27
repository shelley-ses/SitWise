// Smart drift filter: smooths jittery frames and waits out a grace window before calling it a slouch.
// Pure: time is passed in, so it's easy to test.

import {
  averagePose,
  reasons,
  relative,
  relativeHeadOnly,
  scaled,
  type Baseline,
  type RawPose,
  type Reason,
  type Relative,
  type Thresholds,
  DEFAULT_THRESHOLDS,
  HYSTERESIS,
} from "./metrics.ts";
import { features, isModel, predict, P_ENTER, P_EXIT, type SlouchModel } from "./learn.ts";

export type Status = "no-pose" | "uncalibrated" | "aligned" | "drifting" | "slouching";

export interface DriftReading {
  status: Status;
  rel: Relative | null;
  reasons: Reason[];
  graceLeftMs: number; // > 0 while drifting
  /** True on the one update where a brief lean recovered inside the grace window. */
  filteredLean: boolean;
  /** Slouch probability from the personal model, when there is one (0..1). */
  slouchP?: number;
}

export interface DriftOptions {
  graceMs: number;
  windowSize?: number; // frames in the rolling average
  noPoseAfterMs?: number; // how long without a pose before status says "no-pose"
  thresholds?: Thresholds;
}

export class DriftFilter {
  private window: RawPose[] = [];
  private model: SlouchModel | null = null;
  private state: Status = "no-pose";
  private driftStart = 0;
  private lastPoseAt = -Infinity;
  private last: DriftReading = { status: "no-pose", rel: null, reasons: [], graceLeftMs: 0, filteredLean: false };

  private opts: DriftOptions;

  constructor(opts: DriftOptions) {
    this.opts = { ...opts };
  }

  setGraceMs(ms: number) { this.opts.graceMs = ms; }
  setThresholds(t: Thresholds) { this.opts.thresholds = t; }

  reset() {
    this.window = [];
    this.state = "no-pose";
    this.driftStart = 0;
  }

  /**
   * `headY` is for frames where the shoulders are out of view but the head isn't (see measureHeadOnly).
   * Those frames can still catch a slump instead of reading as "no pose".
   */
  update(pose: RawPose | null, baseline: Baseline | null, now: number, headY: number | null = null): DriftReading {
    const noPoseAfter = this.opts.noPoseAfterMs ?? 1500;
    this.model = baseline && isModel(baseline.model) ? baseline.model : null;
    const headRel = !pose && headY !== null ? relativeHeadOnly(headY, baseline) : null;
    if (headRel) {
      this.lastPoseAt = now;
      this.window = []; // a full pose after this starts smoothing fresh
      return this.step(headRel, now);
    }
    if (!pose) {
      // Brief tracking dropouts keep the last state; a longer gap means "no pose".
      if (now - this.lastPoseAt > noPoseAfter) {
        this.window = [];
        this.state = "no-pose";
        this.last = { status: "no-pose", rel: null, reasons: [], graceLeftMs: 0, filteredLean: false };
      } else {
        this.last = { ...this.last, filteredLean: false };
      }
      return this.last;
    }
    this.lastPoseAt = now;

    this.window.push(pose);
    const size = this.opts.windowSize ?? 8;
    if (this.window.length > size) this.window.shift();
    const smooth = averagePose(this.window)!;
    const rel = relative(smooth, baseline);

    if (!baseline) {
      this.state = "uncalibrated";
      this.last = { status: "uncalibrated", rel, reasons: [], graceLeftMs: 0, filteredLean: false };
      return this.last;
    }

    return this.step(rel, now);
  }

  private step(rel: Relative, now: number): DriftReading {
    const th = this.opts.thresholds ?? DEFAULT_THRESHOLDS;
    // Hysteresis: once off-track, it takes a clearer recovery to count as aligned again.
    const offTrack = this.state === "drifting" || this.state === "slouching";
    const why = reasons(rel, offTrack ? scaled(th, HYSTERESIS) : th);
    // The personal model catches this person's own slouch; the fixed rules stay on as a safety net.
    let slouchP: number | undefined;
    if (this.model) {
      const { p, reason } = predict(this.model, features(rel));
      slouchP = p;
      if (p >= (offTrack ? P_EXIT : P_ENTER)) {
        const i = why.indexOf(reason);
        if (i >= 0) why.splice(i, 1);
        why.unshift(reason); // the model's main reason picks Hugo's tip
      }
    }
    let filteredLean = false;

    if (why.length === 0) {
      if (this.state === "drifting") filteredLean = true;
      this.state = "aligned";
    } else if (this.state === "drifting") {
      if (now - this.driftStart >= this.opts.graceMs) this.state = "slouching";
    } else if (this.state !== "slouching") {
      this.state = "drifting";
      this.driftStart = now;
      if (this.opts.graceMs <= 0) this.state = "slouching";
    }

    const graceLeftMs = this.state === "drifting" ? Math.max(0, this.opts.graceMs - (now - this.driftStart)) : 0;
    this.last = { status: this.state, rel, reasons: why, graceLeftMs, filteredLean, slouchP };
    return this.last;
  }
}
