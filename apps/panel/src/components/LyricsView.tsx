import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LyricsInfo } from '../lib/types';
import { activeIndex, GAP_MIN_MS, lineGap, plainLines, type LyricLine } from '../lib/lyrics';
import './lyrics.css';

interface Props {
  info: LyricsInfo | null;
  lines: LyricLine[];
  position: number;
  playing: boolean;
  rate?: number;
  duration?: number;
  variant: 'mini' | 'immersive';
}

/** Lines rendered around the active one in the immersive view (blur layers are costly). */
const IMMERSIVE_WINDOW = 10;
/** The settled active line visually sits 5px below its layout box. */
const ACTIVE_SINK_PX = 5;
const PLAIN_LIMIT = { mini: 6, immersive: 500 } as const;
/** A position jump larger than this is a seek, not sample jitter. */
const SEEK_SNAP_MS = 900;

type RowState = 'active' | 'near-past' | 'near-future' | 'past' | 'future';

interface FillCache {
  index: number;
  row: HTMLElement | null;
  words: HTMLElement[];
  sweep: HTMLElement | null;
}

function emptyText(info: LyricsInfo | null): string {
  if (!info) return '歌词加载中…';
  switch (info.status) {
    case 'off': return '歌词查询已关闭';
    case 'idle': return '未在播放';
    case 'notfound': return '未找到歌词';
    case 'error': return '歌词服务暂不可用';
    default: return info.instrumental ? '纯音乐，请欣赏' : '暂无歌词';
  }
}

function rowState(i: number, index: number): RowState {
  if (i === index) return 'active';
  if (i === index - 1) return 'near-past';
  if (i === index + 1) return 'near-future';
  return i < index ? 'past' : 'future';
}

/** Writes --lyric-pct through a ref; identical values are skipped to avoid style churn. */
function setPct(el: HTMLElement, pct: number) {
  if (!Number.isFinite(pct)) return;
  const value = Math.max(0, Math.min(100, pct)).toFixed(1);
  if (el.dataset.pct === value) return;
  el.dataset.pct = value;
  el.style.setProperty('--lyric-pct', `${value}%`);
}

export function LyricsView({
  info,
  lines,
  position,
  playing,
  rate = 1,
  duration = 0,
  variant,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(() => (lines.length > 0 ? activeIndex(lines, position) : -1));
  const indexRef = useRef(index);

  // Monotonic playback clock: props only anchor it; rAF extrapolates between anchors.
  const clockRef = useRef(position);
  const tickRef = useRef(performance.now());
  const propsRef = useRef({ position, playing, rate: rate > 0 ? rate : 1, duration });
  const previousLinesRef = useRef(lines);
  const fillRef = useRef<FillCache>({ index: -1, row: null, words: [], sweep: null });
  const lastCenteredRef = useRef(-1);
  const centeredOnceRef = useRef(false);
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const syncActive = useCallback((pos: number) => {
    const next = lines.length > 0 ? activeIndex(lines, pos) : -1;
    if (next === indexRef.current) return;
    indexRef.current = next;
    setIndex(next);
  }, [lines]);

  /** Paints the current row without touching React state. */
  const applyFill = useCallback((pos: number) => {
    const cache = fillRef.current;
    if (!cache.row || cache.index !== indexRef.current) return;

    if (cache.words.length > 0) {
      for (const word of cache.words) {
        const ms = Number(word.dataset.ms);
        const end = Number(word.dataset.end);
        if (!Number.isFinite(ms) || !Number.isFinite(end)) continue;
        const done = pos >= end;
        const now = !done && pos >= ms;
        const state = done ? 'done' : now ? 'now' : 'pending';
        if (word.dataset.fill !== state) {
          word.dataset.fill = state;
          word.classList.toggle('is-done', done);
          word.classList.toggle('is-now', now);
          if (!now) {
            delete word.dataset.pct;
            word.style.removeProperty('--lyric-pct');
          }
        }
        if (now) setPct(word, ((pos - ms) / Math.max(1, end - ms)) * 100);
      }
      return;
    }

    const sweep = cache.sweep;
    if (!sweep) return;
    const ms = Number(sweep.dataset.ms);
    const end = Number(sweep.dataset.end);
    if (!Number.isFinite(ms) || !Number.isFinite(end)) return;
    setPct(sweep, ((pos - ms) / Math.max(1, end - ms)) * 100);
  }, []);

  // Anchor the clock to the latest parent sample. Small backwards jitter is ignored so
  // line boundaries do not flicker; real seeks snap.
  useLayoutEffect(() => {
    const playingNow = Boolean(playing);
    const safeRate = rate > 0 ? rate : 1;
    propsRef.current = { position, playing: playingNow, rate: safeRate, duration };
    const now = performance.now();

    if (previousLinesRef.current !== lines) {
      previousLinesRef.current = lines;
      centeredOnceRef.current = false;
      clockRef.current = position;
      tickRef.current = now;
      const next = lines.length > 0 ? activeIndex(lines, position) : -1;
      indexRef.current = next;
      setIndex(next);
      fillRef.current = { index: -1, row: null, words: [], sweep: null };
      return;
    }

    if (!playingNow) {
      clockRef.current = position;
    } else {
      const projected = clockRef.current + Math.max(0, now - tickRef.current) * safeRate;
      const diff = position - projected;
      if (Math.abs(diff) > SEEK_SNAP_MS) {
        clockRef.current = position;
      } else {
        clockRef.current = projected + Math.max(-80, Math.min(250, diff));
      }
      if (duration > 0) clockRef.current = Math.min(clockRef.current, duration);
    }

    tickRef.current = now;
    syncActive(clockRef.current);
    applyFill(clockRef.current);
  }, [position, playing, rate, duration, lines, syncActive, applyFill]);

  const rowEls = useMemo(() => {
    if (lines.length === 0) return null;
    let start: number;
    let end: number;
    if (variant === 'mini') {
      // Exactly three rows: previous / active / next (clamped to the list edges).
      start = index < 0 ? 0 : Math.max(0, Math.min(index - 1, Math.max(0, lines.length - 3)));
      end = Math.min(lines.length, start + 3);
    } else if (index < 0) {
      // Never highlight before the first timestamp; top-aligned upcoming lines.
      start = 0;
      end = Math.min(lines.length, IMMERSIVE_WINDOW * 2 + 1);
    } else {
      start = Math.max(0, index - IMMERSIVE_WINDOW);
      end = Math.min(lines.length, index + IMMERSIVE_WINDOW + 1);
    }

    const rows = [];
    for (let i = start; i < end; i++) {
      const line = lines[i];
      rows.push(
        <p
          key={`${line.ms}-${i}`}
          className="deck-lyrics__row"
          data-line={i}
          data-state={rowState(i, index)}
          aria-current={i === index ? 'true' : undefined}
        >
          <span className="deck-lyrics__glow">
            {line.words && line.words.length > 0 ? (
              line.words.map((word, wi) => {
                const nextWord = wi + 1 < line.words!.length ? line.words![wi + 1].ms : line.endMs;
                const wordEnd = Math.max(word.ms + 300, nextWord);
                return (
                  <span
                    key={`${word.ms}-${wi}`}
                    className="deck-lyrics__word"
                    data-ms={word.ms}
                    data-end={wordEnd}
                  >
                    {word.text}
                  </span>
                );
              })
            ) : (
              <span className="deck-lyrics__sweep" data-ms={line.ms} data-end={line.endMs}>
                {line.text}
              </span>
            )}
          </span>
          {line.transliteration && (
            <span className="deck-lyrics__aux deck-lyrics__aux--translit">{line.transliteration}</span>
          )}
          {line.translation && (
            <span className="deck-lyrics__aux deck-lyrics__aux--translation">{line.translation}</span>
          )}
        </p>,
      );

      if (variant === 'immersive' && i + 1 < end && lineGap(lines, i) >= GAP_MIN_MS) {
        rows.push(
          <p key={`gap-${line.ms}-${i}`} className="deck-lyrics__gap" aria-hidden="true">
            <svg width="26" height="6" viewBox="0 0 26 6" fill="currentColor">
              <circle cx="3" cy="3" r="2.4" />
              <circle cx="13" cy="3" r="2.4" />
              <circle cx="23" cy="3" r="2.4" />
            </svg>
          </p>,
        );
      }
    }
    return rows;
  }, [variant, lines, index]);

  // Unsynchronised fallback: full readable list in immersive, a short excerpt on the card.
  const plain = useMemo(
    () => (lines.length === 0 && info?.status === 'ok' ? plainLines(info) : []),
    [info, lines.length],
  );
  const plainEls = useMemo(() => {
    if (plain.length === 0) return null;
    return plain.slice(0, PLAIN_LIMIT[variant]).map((text, i) => (
      <p key={`plain-${i}`} className="deck-lyrics__plain-line" data-lead={i === 0 ? 'true' : undefined}>
        {text}
      </p>
    ));
  }, [plain, variant]);

  const mode = rowEls ? 'synced' : plainEls ? 'plain' : 'empty';

  // Smooth auto-scroll: centre the active row with a translate on the track.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const track = trackRef.current;
    if (!root || !track || variant !== 'immersive' || lines.length === 0) return;
    const target = index >= 0 ? index : 0;
    const row = track.querySelector<HTMLElement>(`.deck-lyrics__row[data-line="${target}"]`);
    const offset = row
      ? root.clientHeight / 2 - (row.offsetTop + row.offsetHeight / 2) - ACTIVE_SINK_PX
      : 0;
    // Long seeks (and the first paint) snap instantly instead of whirling through the track.
    const jump = !centeredOnceRef.current || Math.abs(target - lastCenteredRef.current) > 3;
    if (jump) {
      const previous = track.style.transition;
      track.style.transition = 'none';
      track.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
      void track.offsetHeight;
      track.style.transition = previous;
    } else {
      track.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
    }
    lastCenteredRef.current = target;
    centeredOnceRef.current = true;
  }, [index, lines, variant]);

  // Re-centre when the parent resizes the supplied height.
  useEffect(() => {
    const root = rootRef.current;
    const track = trackRef.current;
    if (!root || !track || variant !== 'immersive' || lines.length === 0) return;
    let frame = 0;
    const recenter = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const idx = indexRef.current >= 0 ? indexRef.current : 0;
        const row = track.querySelector<HTMLElement>(`.deck-lyrics__row[data-line="${idx}"]`);
        const offset = row
          ? root.clientHeight / 2 - (row.offsetTop + row.offsetHeight / 2) - ACTIVE_SINK_PX
          : 0;
        track.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
      });
    };
    const observer = new ResizeObserver(recenter);
    observer.observe(root);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [variant, lines]);

  // Cache the active row's fill targets; clearing stale classes here keeps React node reuse safe.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const track = trackRef.current;
    if (!root || !track) return;

    root.querySelectorAll<HTMLElement>('.deck-lyrics__word').forEach((el) => {
      el.classList.remove('is-done', 'is-now');
      delete el.dataset.fill;
      delete el.dataset.pct;
      el.style.removeProperty('--lyric-pct');
    });
    root.querySelectorAll<HTMLElement>('.deck-lyrics__sweep').forEach((el) => {
      delete el.dataset.pct;
      el.style.removeProperty('--lyric-pct');
    });

    const row = index >= 0 ? track.querySelector<HTMLElement>(`.deck-lyrics__row[data-line="${index}"]`) : null;
    fillRef.current = {
      index,
      row,
      words: row ? Array.from(row.querySelectorAll<HTMLElement>('.deck-lyrics__word')) : [],
      sweep: row ? row.querySelector<HTMLElement>('.deck-lyrics__sweep') : null,
    };
    applyFill(clockRef.current);
  }, [index, lines, variant, applyFill]);

  // One rAF loop paints progress at display refresh rate. It stops when paused, hidden,
  // or when the view falls back to plain/empty text.
  useEffect(() => {
    if (mode !== 'synced' || !playing || !visible || lines.length === 0) return;
    let frame = 0;
    let last = performance.now();
    // Re-anchor after resume / tab return; the parent sample is authoritative.
    clockRef.current = propsRef.current.position;
    tickRef.current = last;

    const loop = (now: number) => {
      const dt = Math.min(250, Math.max(0, now - last));
      last = now;
      const p = propsRef.current;
      if (p.playing) {
        let next = clockRef.current + dt * p.rate;
        if (p.duration > 0) next = Math.min(next, p.duration);
        clockRef.current = next;
      }
      tickRef.current = now;
      syncActive(clockRef.current);
      applyFill(clockRef.current);
      frame = window.requestAnimationFrame(loop);
    };

    frame = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(frame);
  }, [mode, playing, visible, lines.length, variant, syncActive, applyFill]);

  return (
    <div ref={rootRef} className="deck-lyrics" data-variant={variant} data-mode={mode}>
      <div
        className="deck-lyrics__viewport"
        tabIndex={variant === 'immersive' && mode === 'plain' ? 0 : undefined}
        aria-label={variant === 'immersive' && mode === 'plain' ? '未同步歌词，可滚动' : undefined}
      >
        <div ref={trackRef} className="deck-lyrics__track">
          {mode === 'synced' ? rowEls : mode === 'plain' ? plainEls : (
            <div className="deck-lyrics__empty">
              <p className="deck-lyrics__empty-text">{emptyText(info)}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
