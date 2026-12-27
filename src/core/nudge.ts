// When Hugo should speak up on the page you're reading. Pure: time is passed in, so it's easy to test.

import type { Status } from "./drift.ts";

/** Messages the side panel sends to the on-page bubble (src/content.ts). */
export type PageMessage =
  | { type: "sitwise:hugo"; action: "show" | "recover"; text: string; mood: "concerned" | "cheer" }
  | { type: "sitwise:hugo"; action: "hide" };

export type NudgeAction = "show" | "recover" | "hide";

export interface NudgeOptions {
  /** While still slouching, wait this long before reminding again. */
  repeatMs?: number;
  /** Never start a new bubble sooner than this after the last one (slouch, sit up, slouch again). */
  minGapMs?: number;
}

/** Anti-nag pacing for the on-page bubble: one nudge per slouch, a rare reminder, a thank-you on recovery. */
export class NudgePacer {
  private lastShownAt = -Infinity;
  private showing = false;
  private repeatMs: number;
  private minGapMs: number;

  constructor(opts: NudgeOptions = {}) {
    this.repeatMs = opts.repeatMs ?? 60_000;
    this.minGapMs = opts.minGapMs ?? 20_000;
  }

  reset() {
    this.showing = false;
  }

  next(status: Status, now: number): NudgeAction | null {
    if (status === "slouching") {
      const wait = this.showing ? this.repeatMs : this.minGapMs;
      if (now - this.lastShownAt < wait) return null;
      this.showing = true;
      this.lastShownAt = now;
      return "show";
    }
    if (!this.showing) return null;
    if (status === "aligned") {
      this.showing = false;
      return "recover";
    }
    if (status === "no-pose" || status === "uncalibrated") {
      this.showing = false;
      return "hide";
    }
    return null; // drifting: leave the bubble as it is
  }
}
