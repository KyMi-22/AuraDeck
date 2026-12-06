import { useEffect, useState } from 'react';
import type { MediaInfo } from './types';

/** Interpolates the agent's one-second position sample for smooth lyrics and progress. */
export function useMediaPosition(media: MediaInfo | null): number {
  const [position, setPosition] = useState(media?.posMs ?? 0);
  const key = media ? `${media.title}|${media.artRev}|${media.durMs}` : '';

  useEffect(() => {
    if (!media) { setPosition(0); return; }
    const base = media.posMs;
    const started = performance.now();
    const tick = () => {
      setPosition(media.playing ? Math.min(media.durMs, base + (performance.now() - started) * media.rate) : base);
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [key, media?.playing, media?.posMs, media?.rate, media]);

  return position;
}