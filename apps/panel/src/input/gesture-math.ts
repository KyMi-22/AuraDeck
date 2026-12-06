/**
 * Pure gesture recognition for AuraDeck's experimental camera controls.
 *
 * Input coordinates are MediaPipe-normalized image space (0..1, origin at the
 * top-left of the unmirrored camera frame). The recognizer is deterministic and
 * has no DOM / MediaPipe dependencies, so it can be unit tested with synthetic
 * landmarks.
 */

export type GestureAction = 'swipe-left' | 'swipe-right' | 'palm' | 'fist';

export interface HandLandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

// --- Tunable constants --------------------------------------------------------

/** Sliding window used to measure horizontal index-fingertip travel. */
export const SWIPE_WINDOW_MS = 500;
/** Minimum horizontal travel (normalized units) inside the window. */
export const SWIPE_MIN_DELTA = 0.18;
/** Minimum gap between two emitted swipes. */
export const SWIPE_COOLDOWN_MS = 1200;
/** How long the open palm must be held before it fires. */
export const PALM_HOLD_MS = 700;
/** Minimum gap between two emitted palm actions. */
export const PALM_COOLDOWN_MS = 1200;
/** No hand for longer than this resets in-progress motion / hold state. */
export const HAND_LOST_RESET_MS = 600;
/** Minimum number of extended fingers for the palm gesture. */
export const PALM_MIN_EXTENDED = 4;
/** How long a closed fist must be held before it toggles mute. */
export const FIST_HOLD_MS = 700;
/** Minimum gap between two emitted fist actions. */
export const FIST_COOLDOWN_MS = 1200;

/** [tip, pip] landmark index pairs for index / middle / ring / pinky. */
const FINGER_JOINTS: ReadonlyArray<readonly [number, number]> = [
  [8, 6],
  [12, 10],
  [16, 14],
  [20, 18],
];

const INDEX_TIP = 8;

interface SwipeSample {
  x: number;
  t: number;
}

function countExtendedFingers(landmarks: readonly HandLandmarkPoint[]): number {
  let extended = 0;
  for (const [tip, pip] of FINGER_JOINTS) {
    // Image coordinates grow downwards: an extended finger points up, so its
    // tip sits above (smaller y than) the pip joint.
    if (landmarks[tip].y < landmarks[pip].y) extended += 1;
  }
  return extended;
}

/**
 * Stateful, frame-driven recognizer. Call `update` once per camera frame with
 * either the 21 hand landmarks and a monotonic `timestamp` in ms, or `null`
 * when no hand was detected. It returns at most one action per frame.
 */
export class GestureTracker {
  private samples: SwipeSample[] = [];
  private palmSince: number | null = null;
  private palmFired = false;
  private fistSince: number | null = null;
  private fistFired = false;
  private lastHandAt: number | null = null;
  private lastSwipeAt = Number.NEGATIVE_INFINITY;
  private lastPalmAt = Number.NEGATIVE_INFINITY;
  private lastFistAt = Number.NEGATIVE_INFINITY;

  update(
    landmarks: readonly HandLandmarkPoint[] | null | undefined,
    timestamp: number,
  ): GestureAction | null {
    if (!landmarks || landmarks.length < 21) {
      this.handleNoHand(timestamp);
      return null;
    }

    // A long gap between hand frames (camera stall / dropped frames) is treated
    // like a hand loss so stalled hold progress cannot fire late.
    if (this.lastHandAt !== null && timestamp - this.lastHandAt > HAND_LOST_RESET_MS) {
      this.samples = [];
      this.palmSince = null;
      this.palmFired = false;
      this.fistSince = null;
      this.fistFired = false;
    }
    this.lastHandAt = timestamp;
    const indexTip = landmarks[INDEX_TIP];
    this.feedSwipe(indexTip.x, timestamp);

    // Swipe: horizontal travel of the index fingertip over the recent window.
    if (timestamp - this.lastSwipeAt >= SWIPE_COOLDOWN_MS) {
      const oldest = this.samples[0];
      const dx = indexTip.x - oldest.x;
      if (Math.abs(dx) >= SWIPE_MIN_DELTA) {
        this.lastSwipeAt = timestamp;
        this.samples = [];
        // A swipe consumes hold progress so a moving hand cannot also fire a
        // palm or fist action from the same motion.
        this.palmSince = null;
        this.palmFired = false;
        this.fistSince = null;
        this.fistFired = false;
        return dx < 0 ? 'swipe-left' : 'swipe-right';
      }
    }

    const extended = countExtendedFingers(landmarks);

    // Palm: at least four fingers extended and held long enough.
    if (extended >= PALM_MIN_EXTENDED) {
      this.fistSince = null;
      this.fistFired = false;
      if (this.palmSince === null) this.palmSince = timestamp;
      const held = timestamp - this.palmSince;
      if (
        !this.palmFired &&
        held >= PALM_HOLD_MS &&
        timestamp - this.lastPalmAt >= PALM_COOLDOWN_MS
      ) {
        this.lastPalmAt = timestamp;
        this.palmFired = true;
        return 'palm';
      }
    } else if (extended === 0) {
      // Fist: all four fingers curled and held long enough to toggle mute.
      this.palmSince = null;
      this.palmFired = false;
      if (this.fistSince === null) this.fistSince = timestamp;
      const held = timestamp - this.fistSince;
      if (
        !this.fistFired &&
        held >= FIST_HOLD_MS &&
        timestamp - this.lastFistAt >= FIST_COOLDOWN_MS
      ) {
        this.lastFistAt = timestamp;
        this.fistFired = true;
        return 'fist';
      }
    } else {
      this.palmSince = null;
      this.palmFired = false;
      this.fistSince = null;
      this.fistFired = false;
    }

    return null;
  }

  /** Drop all tracking state (used when the camera service stops). */
  reset(): void {
    this.samples = [];
    this.palmSince = null;
    this.palmFired = false;
    this.fistSince = null;
    this.fistFired = false;
    this.lastHandAt = null;
    this.lastSwipeAt = Number.NEGATIVE_INFINITY;
    this.lastPalmAt = Number.NEGATIVE_INFINITY;
    this.lastFistAt = Number.NEGATIVE_INFINITY;
  }

  private feedSwipe(x: number, timestamp: number): void {
    // Out-of-order frames would break the window monotonicity; start over.
    if (this.samples.length > 0 && timestamp < this.samples[this.samples.length - 1].t) {
      this.samples = [];
    }
    const cutoff = timestamp - SWIPE_WINDOW_MS;
    this.samples = this.samples.filter((sample) => sample.t >= cutoff);
    this.samples.push({ x, t: timestamp });
  }

  private handleNoHand(timestamp: number): void {
    if (this.lastHandAt === null) return;
    if (timestamp - this.lastHandAt <= HAND_LOST_RESET_MS) return;
    // Forget partial motion and hold progress; cooldown stamps are kept so a
    // hand re-entering the frame cannot immediately re-fire an action.
    this.samples = [];
    this.palmSince = null;
    this.palmFired = false;
    this.fistSince = null;
    this.fistFired = false;
    this.lastHandAt = null;
  }
}