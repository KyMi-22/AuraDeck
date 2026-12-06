import { useEffect, useRef } from 'react';
import gsap from 'gsap';

/** Real gap between page slots; the track is translated by hand so a drag can be damped. */
export const PAGER_GAP = 24;

const DRAG_RESISTANCE = 0.5;
const DRAG_LIMIT = 0.35;
const EDGE_RESISTANCE = 0.18;
const EDGE_LIMIT = 0.12;
const COMMIT_DISTANCE = 0.12;
const COMMIT_DISTANCE_MAX = 64;
const COMMIT_VELOCITY = 0.45;
const CLICK_SLOP = 8;
const WHEEL_STEP = 60;
const WHEEL_COOLDOWN_MS = 420;

const isAtEdge = (raw: number, current: number, count: number) =>
  (raw > 0 && current === 0) || (raw < 0 && current === count - 1);

const dampedOffset = (raw: number, length: number, atEdge: boolean) => {
  const resistance = atEdge ? EDGE_RESISTANCE : DRAG_RESISTANCE;
  const limit = length * (atEdge ? EDGE_LIMIT : DRAG_LIMIT);
  return Math.sign(raw) * Math.min(Math.abs(raw) * resistance, limit);
};

interface Options {
  count: number;
  index: number;
  onIndexChange: (index: number) => void;
  axis: 'x' | 'y';
  gap: number;
  enabled?: boolean;
}

/**
 * Controlled pager shared by the page deck and the quick-action tiles: a damped drag,
 * a real gap between slots, one page per gesture, and no next-page content until the
 * track settles. Mark the container with `data-pager` so nested pagers don't both react.
 */
export function useDampedPager({ count, index, onIndexChange, axis, gap, enabled = true }: Options) {
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const motion = useRef({ value: 0 });
  const drag = useRef<{ id: number; start: number; last: number; lastT: number; velocity: number } | null>(null);
  const wheel = useRef({ acc: 0, at: 0 });
  const suppressClick = useRef(false);
  const detach = useRef<(() => void) | null>(null);
  const settled = useRef(false);
  const indexRef = useRef(index);
  const countRef = useRef(count);
  const changeRef = useRef(onIndexChange);
  const enabledRef = useRef(enabled);
  indexRef.current = index;
  countRef.current = count;
  changeRef.current = onIndexChange;
  enabledRef.current = enabled;

  const size = () => (axis === 'y' ? containerRef.current?.clientHeight ?? 0 : containerRef.current?.clientWidth ?? 0);
  const offsetFor = (target: number) => -(target * (size() + gap));
  const apply = (value: number) => {
    motion.current.value = value;
    const track = trackRef.current;
    if (!track) return;
    track.style.transform = axis === 'y' ? `translate3d(0, ${value}px, 0)` : `translate3d(${value}px, 0, 0)`;
  };
  const settle = (target: number, duration: number, ease: string) => {
    gsap.killTweensOf(motion.current);
    gsap.to(motion.current, {
      value: offsetFor(target),
      duration,
      ease,
      onUpdate: () => apply(motion.current.value),
    });
  };

  useEffect(() => {
    if (!enabled) return;
    if (!settled.current) {
      settled.current = true;
      apply(offsetFor(index));
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    settle(index, reduced ? 0 : 0.42, 'power3.out');
  }, [index, enabled]);

  // The pager size settles after first paint (fonts, offline banner, rotation); re-pin.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (!enabledRef.current) return;
      gsap.killTweensOf(motion.current);
      apply(offsetFor(indexRef.current));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => { detach.current?.(); }, []);

  const update = (position: number, now: number) => {
    const active = drag.current;
    if (!active) return;
    const raw = position - active.start;
    active.velocity = (position - active.last) / Math.max(1, now - active.lastT);
    active.last = position;
    active.lastT = now;
    if (Math.abs(raw) > CLICK_SLOP) suppressClick.current = true;

    const current = indexRef.current;
    apply(offsetFor(current) + dampedOffset(raw, size(), isAtEdge(raw, current, countRef.current)));
  };

  const end = (position: number, cancelled: boolean) => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    detach.current?.();
    detach.current = null;
    // The click that follows this gesture is suppressed; drop the flag right after it.
    if (suppressClick.current) window.setTimeout(() => { suppressClick.current = false; }, 60);

    const raw = position - active.start;
    const length = size();
    const current = indexRef.current;
    const threshold = Math.min(length * COMMIT_DISTANCE, COMMIT_DISTANCE_MAX);
    const flick = !cancelled && Math.abs(active.velocity) > COMMIT_VELOCITY && Math.abs(raw) > CLICK_SLOP;
    const commit = !cancelled && (Math.abs(raw) > threshold || flick);
    const direction = flick ? (active.velocity < 0 ? 1 : -1) : raw < 0 ? 1 : -1;
    const next = commit ? Math.min(countRef.current - 1, Math.max(0, current + direction)) : current;
    if (next !== current) changeRef.current(next);
    else settle(current, 0.34, 'back.out(1.7)');
  };

  // No pointer capture: capturing would retarget the follow-up click away from the
  // control the finger landed on. Window listeners keep the drag alive instead.
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!enabledRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    // Controls that own their pointer gesture (volume knob, inputs, nested pagers) keep it.
    const owner = target?.closest('[data-pager]');
    if (owner && owner !== containerRef.current) return;
    if (target?.closest('[role="slider"], input, textarea, select')) return;

    gsap.killTweensOf(motion.current);
    suppressClick.current = false;
    detach.current?.();
    const id = event.pointerId;
    const position = axis === 'y' ? event.clientY : event.clientX;
    drag.current = { id, start: position, last: position, lastT: performance.now(), velocity: 0 };

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== id) return;
      const next = axis === 'y' ? move.clientY : move.clientX;
      // A mouse released outside the window never sends pointerup.
      if (move.pointerType === 'mouse' && move.buttons === 0) {
        end(next, true);
        return;
      }
      update(next, performance.now());
    };
    const onEnd = (finish: PointerEvent) => {
      if (finish.pointerId !== id) return;
      end(axis === 'y' ? finish.clientY : finish.clientX, finish.type === 'pointercancel');
    };
    detach.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const onClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const onWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!enabledRef.current) return;
    const now = performance.now();
    if (now - wheel.current.at < WHEEL_COOLDOWN_MS) return;
    wheel.current.acc += axis === 'y' ? event.deltaY : event.deltaX || event.deltaY;
    if (Math.abs(wheel.current.acc) < WHEEL_STEP) return;
    const direction = wheel.current.acc > 0 ? 1 : -1;
    wheel.current.acc = 0;
    wheel.current.at = now;
    const next = Math.min(countRef.current - 1, Math.max(0, indexRef.current + direction));
    if (next !== indexRef.current) changeRef.current(next);
  };

  return { containerRef, trackRef, onPointerDown, onClickCapture, onWheel };
}
