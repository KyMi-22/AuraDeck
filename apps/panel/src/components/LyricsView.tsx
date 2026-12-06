import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LyricsInfo } from '../lib/types';
import { activeIndex, lineEnd, plainLines, type LyricLine } from '../lib/lyrics';
import './lyrics.css';

interface Props {
  info: LyricsInfo | null;
  lines: LyricLine[];
  position: number;
  variant: 'mini' | 'immersive';
}

/** Word/line fill cadence; satisfies the 100–250 ms sweep budget. */
const WORD_TICK_MS = 120;
/** Lines rendered around the active one in the immersive view (blur layers are costly). */
const IMMERSIVE_WINDOW = 10;
/** The settled active line visually sits 5px below its layout box. */
const ACTIVE_SINK_PX = 5;
const PLAIN_LIMIT = { mini: 6, immersive: 8 } as const;

type RowState = 'active' | 'near-past' | 'near-future' | 'past' | 'future';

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

export function LyricsView({ info, lines, position, variant }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const positionRef = useRef(position);
  const [index, setIndex] = useState(() => (lines.length > 0 ? activeIndex(lines, position) : -1));
  const indexRef = useRef(index);
  const lastCenteredRef = useRef(index);
  const centeredOnceRef = useRef(false);
  const previousLinesRef = useRef(lines);

  // Resolve the active line lazily: the binary search only runs when `position`
  // leaves the current line's window, so frequent parent ticks stay O(1).
  useLayoutEffect(() => {
    if (previousLinesRef.current !== lines) {
      // New song: snap the next immersive centring instead of gliding from the old row.
      previousLinesRef.current = lines;
      centeredOnceRef.current = false;
    }
    positionRef.current = position;
    const prev = indexRef.current;
    const inWindow = prev < 0
      ? lines.length === 0 || position < lines[0].ms
      : prev < lines.length
        && position >= lines[prev].ms
        && (prev + 1 >= lines.length || position < lines[prev + 1].ms);
    const next = inWindow ? prev : lines.length > 0 ? activeIndex(lines, position) : -1;
    if (next !== prev) {
      indexRef.current = next;
      setIndex(next);
    }
  }, [lines, position]);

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
        <p key={`${line.ms}-${i}`} className="deck-lyrics__row" data-line={i} data-state={rowState(i, index)}>
          <span className="deck-lyrics__glow">
            {line.words && line.words.length > 0 ? (
              line.words.map((word, wi) => {
                const wordEnd = wi + 1 < line.words!.length ? line.words![wi + 1].ms : lineEnd(lines, i, 0);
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
              <span className="deck-lyrics__sweep" data-ms={line.ms} data-end={lineEnd(lines, i, 0)}>
                {line.text}
              </span>
            )}
          </span>
        </p>,
      );
    }
    return rows;
  }, [variant, lines, index]);

  // Unsynchronised fallback: static lines, first one emphasised.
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
    const target = index >= 0
      ? track.querySelector<HTMLElement>(`.deck-lyrics__row[data-line="${index}"]`)
      : null;
    const offset = target
      ? root.clientHeight / 2 - (target.offsetTop + target.offsetHeight / 2) - ACTIVE_SINK_PX
      : 0;
    // Long seeks (and the first paint) snap instantly instead of whirling through the track.
    const jump = !centeredOnceRef.current || Math.abs(index - lastCenteredRef.current) > 3;
    if (jump) {
      const previous = track.style.transition;
      track.style.transition = 'none';
      track.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
      void track.offsetHeight;
      track.style.transition = previous;
    } else {
      track.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
    }
    lastCenteredRef.current = index;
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
        const idx = indexRef.current;
        const target = idx >= 0
          ? track.querySelector<HTMLElement>(`.deck-lyrics__row[data-line="${idx}"]`)
          : null;
        const offset = target
          ? root.clientHeight / 2 - (target.offsetTop + target.offsetHeight / 2) - ACTIVE_SINK_PX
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

  // Word-level sweep: mutates classes / --lyric-pct on refs, never React state.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const track = trackRef.current;
    if (!root || !track || lines.length === 0) return;

    // Drop stale fills from the previously active row (React reuses those nodes).
    root.querySelectorAll<HTMLElement>('.deck-lyrics__word').forEach((el) => {
      el.classList.remove('is-done', 'is-now');
      delete el.dataset.pct;
      el.style.removeProperty('--lyric-pct');
    });
    root.querySelectorAll<HTMLElement>('.deck-lyrics__sweep').forEach((el) => {
      delete el.dataset.pct;
      el.style.removeProperty('--lyric-pct');
    });

    const apply = () => {
      const idx = indexRef.current;
      if (idx < 0) return;
      const row = track.querySelector<HTMLElement>(`.deck-lyrics__row[data-line="${idx}"]`);
      if (!row) return;
      const pos = positionRef.current;
      const words = row.querySelectorAll<HTMLElement>('.deck-lyrics__word');
      if (words.length > 0) {
        words.forEach((word) => {
          const ms = Number(word.dataset.ms);
          const end = Number(word.dataset.end);
          const done = pos >= end;
          const now = !done && pos >= ms;
          word.classList.toggle('is-done', done);
          word.classList.toggle('is-now', now);
          if (now) setPct(word, ((pos - ms) / Math.max(1, end - ms)) * 100);
        });
        return;
      }
      const sweep = row.querySelector<HTMLElement>('.deck-lyrics__sweep');
      if (!sweep) return;
      const ms = Number(sweep.dataset.ms);
      const end = Number(sweep.dataset.end);
      setPct(sweep, ((pos - ms) / Math.max(1, end - ms)) * 100);
    };

    apply();
    const timer = window.setInterval(apply, WORD_TICK_MS);
    return () => window.clearInterval(timer);
  }, [index, lines, variant]);

  return (
    <div ref={rootRef} className="deck-lyrics" data-variant={variant} data-mode={mode}>
      <div className="deck-lyrics__viewport">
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