import { describe, expect, it } from 'vitest';
import {
  FIST_COOLDOWN_MS,
  FIST_HOLD_MS,
  GestureTracker,
  PALM_COOLDOWN_MS,
  PALM_HOLD_MS,
  type GestureAction,
  type HandLandmarkPoint,
} from './gesture-math';

/** [tip, pip] pairs for index / middle / ring / pinky. */
const FINGER_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [8, 6],
  [12, 10],
  [16, 14],
  [20, 18],
];

/**
 * Build 21 synthetic landmarks. By default every finger is curled (tip below
 * its pip joint in image coordinates); `extended` lifts the first N fingers.
 */
function makeHand(options: { indexX?: number; extended?: number } = {}): HandLandmarkPoint[] {
  const indexX = options.indexX ?? 0.5;
  const extended = options.extended ?? 0;
  const points: HandLandmarkPoint[] = Array.from({ length: 21 }, () => ({
    x: 0.5,
    y: 0.6,
    z: 0,
  }));

  const xs = [0.5, 0.52, 0.48, 0.45];
  FINGER_PAIRS.forEach(([tip, pip], finger) => {
    const x = finger === 0 ? indexX : xs[finger];
    points[pip] = { x, y: 0.6, z: 0 };
    points[tip] = { x, y: 0.7, z: 0 };
  });

  for (let finger = 0; finger < extended && finger < FINGER_PAIRS.length; finger += 1) {
    const [tip] = FINGER_PAIRS[finger];
    points[tip] = { ...points[tip], y: 0.4 };
  }

  return points;
}

function collect(tracker: GestureTracker, frames: Array<[HandLandmarkPoint[] | null, number]>) {
  const actions: GestureAction[] = [];
  for (const [landmarks, timestamp] of frames) {
    const action = tracker.update(landmarks, timestamp);
    if (action) actions.push(action);
  }
  return actions;
}

describe('GestureTracker', () => {
  it('does nothing on the first frame or without a full hand', () => {
    const tracker = new GestureTracker();
    expect(tracker.update(makeHand(), 0)).toBeNull();
    expect(tracker.update([], 10)).toBeNull();
    expect(tracker.update(null, 20)).toBeNull();
  });

  it('detects a left swipe when the index fingertip travels toward smaller x', () => {
    const tracker = new GestureTracker();
    const actions: GestureAction[] = [];
    const path = [0.8, 0.76, 0.72, 0.66, 0.6, 0.55];
    path.forEach((x, index) => {
      const action = tracker.update(makeHand({ indexX: x }), index * 50);
      if (action) actions.push(action);
    });
    expect(actions).toEqual(['swipe-left']);
  });

  it('detects a right swipe when the index fingertip travels toward larger x', () => {
    const tracker = new GestureTracker();
    const actions: GestureAction[] = [];
    const path = [0.2, 0.24, 0.28, 0.34, 0.4, 0.45];
    path.forEach((x, index) => {
      const action = tracker.update(makeHand({ indexX: x }), index * 50);
      if (action) actions.push(action);
    });
    expect(actions).toEqual(['swipe-right']);
  });

  it('ignores sub-threshold motion', () => {
    const tracker = new GestureTracker();
    const actions = collect(
      tracker,
      Array.from({ length: 8 }, (_, index) => [makeHand({ indexX: 0.5 + index * 0.015 }), index * 50] as [HandLandmarkPoint[], number]),
    );
    expect(actions).toEqual([]);
  });

  it('enforces the swipe cooldown before the next swipe', () => {
    const tracker = new GestureTracker();
    const actions: GestureAction[] = [];

    // First swipe: left at ~200 ms.
    [0.8, 0.76, 0.72, 0.66, 0.6].forEach((x, index) => {
      const action = tracker.update(makeHand({ indexX: x }), index * 50);
      if (action) actions.push(action);
    });
    expect(actions).toEqual(['swipe-left']);

    // Immediate opposite swipe inside the cooldown window is suppressed.
    [0.2, 0.24, 0.28, 0.34, 0.4].forEach((x, index) => {
      const action = tracker.update(makeHand({ indexX: x, extended: 2 }), 250 + index * 50);
      if (action) actions.push(action);
    });
    expect(actions).toEqual(['swipe-left']);

    // Hold still until the cooldown has fully elapsed.
    for (let timestamp = 550; timestamp <= 1400; timestamp += 50) {
      const action = tracker.update(makeHand({ indexX: 0.2, extended: 2 }), timestamp);
      if (action) actions.push(action);
    }

    // A fresh movement after the cooldown fires again.
    [0.2, 0.25, 0.3, 0.35, 0.4, 0.45].forEach((x, index) => {
      const action = tracker.update(makeHand({ indexX: x, extended: 2 }), 1450 + index * 50);
      if (action) actions.push(action);
    });
    expect(actions).toEqual(['swipe-left', 'swipe-right']);
  });

  it('fires palm once after an open hand is held long enough', () => {
    const tracker = new GestureTracker();
    const actions: GestureAction[] = [];
    let firedAt: number | null = null;
    for (let timestamp = 0; timestamp <= 900; timestamp += 100) {
      const action = tracker.update(makeHand({ extended: 4 }), timestamp);
      if (action) {
        actions.push(action);
        if (firedAt === null) firedAt = timestamp;
      }
    }
    expect(actions).toEqual(['palm']);
    expect(firedAt).toBe(PALM_HOLD_MS);
  });

  it('does not fire palm with fewer than four extended fingers', () => {
    const tracker = new GestureTracker();
    const frames: Array<[HandLandmarkPoint[], number]> = [];
    for (let timestamp = 0; timestamp <= 1200; timestamp += 100) {
      frames.push([makeHand({ extended: 3 }), timestamp]);
    }
    expect(collect(tracker, frames)).toEqual([]);
  });


  it('fires a fist once after a closed hand is held long enough', () => {
    const tracker = new GestureTracker();
    const actions: GestureAction[] = [];
    for (let timestamp = 0; timestamp <= FIST_HOLD_MS + 100; timestamp += 50) {
      const action = tracker.update(makeHand({ extended: 0 }), timestamp);
      if (action) actions.push(action);
    }
    expect(actions).toEqual(['fist']);
    let extra: GestureAction | null = null;
    for (let timestamp = FIST_HOLD_MS + 150; timestamp <= FIST_HOLD_MS + FIST_COOLDOWN_MS + 200; timestamp += 50) {
      extra = tracker.update(makeHand({ extended: 0 }), timestamp) ?? extra;
    }
    expect(extra).toBeNull();
    expect(actions).toEqual(['fist']);
  });

  it('does not fire a fist when one or more fingers stay extended', () => {
    const tracker = new GestureTracker();
    const actions = collect(
      tracker,
      Array.from({ length: 20 }, (_, index) => [makeHand({ extended: 1 }), index * 50] as [HandLandmarkPoint[], number]),
    );
    expect(actions).toEqual([]);
  });

  it('enforces the palm cooldown before a second hold can fire', () => {
    const tracker = new GestureTracker();
    const firedAt: number[] = [];

    for (let timestamp = 0; timestamp <= 700; timestamp += 100) {
      const action = tracker.update(makeHand({ extended: 4 }), timestamp);
      if (action) firedAt.push(timestamp);
    }
    expect(firedAt).toEqual([PALM_HOLD_MS]);

    // Release the hand, then hold again immediately: the second fire has to
    // wait for the cooldown measured from the first palm event.
    tracker.update(makeHand({ extended: 0 }), 800);
    for (let timestamp = 850; timestamp <= 2000; timestamp += 50) {
      const action = tracker.update(makeHand({ extended: 4 }), timestamp);
      if (action) firedAt.push(timestamp);
    }
    expect(firedAt.length).toBe(2);
    expect(firedAt[1] - firedAt[0]).toBeGreaterThanOrEqual(PALM_COOLDOWN_MS);
  });

  it('resets hold progress after the hand leaves the frame for >600 ms', () => {
    const tracker = new GestureTracker();
    const firedAt: number[] = [];

    // Partial hold, released before reaching the 700 ms threshold.
    for (let timestamp = 0; timestamp <= 400; timestamp += 100) {
      tracker.update(makeHand({ extended: 4 }), timestamp);
    }
    expect(firedAt).toEqual([]);

    // No hand for 700 ms since the last hand frame.
    tracker.update(null, 500);
    tracker.update(null, 1100);

    // Re-enter with an open hand: the old hold must not count.
    for (let timestamp = 1150; timestamp <= 1800; timestamp += 50) {
      const action = tracker.update(makeHand({ extended: 4 }), timestamp);
      if (action) firedAt.push(timestamp);
    }
    expect(firedAt).toEqual([]);

    for (let timestamp = 1850; timestamp <= 2000; timestamp += 50) {
      const action = tracker.update(makeHand({ extended: 4 }), timestamp);
      if (action) firedAt.push(timestamp);
    }
    expect(firedAt).toEqual([1150 + PALM_HOLD_MS]);
  });

  it('does not reuse stale samples after a hand-loss reset', () => {
    const tracker = new GestureTracker();
    tracker.update(makeHand({ indexX: 0.9 }), 0);
    tracker.update(null, 700);
    expect(tracker.update(makeHand({ indexX: 0.1 }), 750)).toBeNull();
  });

  it('restarts hold progress after a long gap between hand frames', () => {
    const tracker = new GestureTracker();
    for (let timestamp = 0; timestamp <= 300; timestamp += 100) {
      tracker.update(makeHand({ extended: 4 }), timestamp);
    }
    // Camera stalls for 900 ms, then frames resume with the hand still open.
    expect(tracker.update(makeHand({ extended: 4 }), 1200)).toBeNull();

    const firedAt: number[] = [];
    for (let timestamp = 1250; timestamp <= 1900; timestamp += 50) {
      const action = tracker.update(makeHand({ extended: 4 }), timestamp);
      if (action) firedAt.push(timestamp);
    }
    expect(firedAt).toEqual([1900]);
  });
});