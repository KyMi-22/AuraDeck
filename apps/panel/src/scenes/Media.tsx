import { useEffect, useMemo, useRef, useState } from 'react';
import { Music4, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { LyricsView } from '../components/LyricsView';
import { SpectrumBars } from '../components/SpectrumBars';
import { VolumeKnob } from '../components/VolumeKnob';
import { useApp } from '../store';
import { api, artUrl } from '../lib/api';
import { parseSynced } from '../lib/lyrics';
import { mediaKind } from '../lib/media';
import { clamp, duration } from '../lib/format';

const INK = '#FFFCE1';
const DIM = '#B9B8A8';
const FAINT = '#9A9587';
const SURFACE2 = '#1F2421';
const LINE = '#2A302C';
const ACCENT = 'var(--accent)';
const ACCENT_INK = 'var(--accent-ink)';
const SEEK_STEP_MS = 5000;

export function MediaScene() {
  const state = useApp((s) => s.state);
  const media = state?.media ?? null;
  const kind = mediaKind(media);
  const isMusic = kind === 'music';
  const lyricsInfo = useApp((s) => s.lyrics);
  const spectrum = useApp((s) => s.spectrum);
  const toast = useApp((s) => s.toast);
  const lyrics = useMemo(() => parseSynced(lyricsInfo?.synced), [lyricsInfo]);
  const [position, setPosition] = useState(0);
  const [vol, setVol] = useState(state?.volume.level ?? 0);
  const [muted, setMuted] = useState(state?.volume.muted ?? false);
  const volumeTimer = useRef<number | undefined>(undefined);
  const volumeGuard = useRef(0);
  const seekTimer = useRef<number | undefined>(undefined);
  const seekDragging = useRef(false);
  const seekBarRef = useRef<HTMLDivElement | null>(null);

  const key = media ? `${media.title}|${media.artRev}|${media.durMs}` : '';

  useEffect(() => {
    if (!state?.volume) return;
    if (Date.now() < volumeGuard.current) return;
    setVol(state.volume.level);
    setMuted(state.volume.muted);
  }, [state?.volume.level, state?.volume.muted]);

  useEffect(() => {
    if (!media) { setPosition(0); return; }
    const base = media.posMs;
    const started = performance.now();
    const tick = () => setPosition(media.playing ? Math.min(media.durMs, base + (performance.now() - started) * media.rate) : base);
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [key, media?.playing, media?.posMs, media?.rate]);

  useEffect(() => () => {
    window.clearTimeout(volumeTimer.current);
    window.clearTimeout(seekTimer.current);
  }, []);

  const control = async (action: 'playpause' | 'next' | 'prev') => {
    try { await api.media(action); } catch (error) { toast(String(error), 'danger'); }
  };

  const applySeek = (ms: number) => {
    if (!media || media.durMs <= 0) return;
    const next = clamp(Math.round(ms), 0, media.durMs);
    setPosition(next);
    window.clearTimeout(seekTimer.current);
    seekTimer.current = window.setTimeout(() => {
      api.seek(next).catch((error) => toast(String(error), 'danger'));
    }, 120);
  };

  const seekFromClientX = (clientX: number) => {
    const rect = seekBarRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || !media) return;
    const fraction = clamp((clientX - rect.left) / rect.width, 0, 1);
    applySeek(fraction * media.durMs);
  };

  const onSeekKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!media || media.durMs <= 0) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      applySeek(position - SEEK_STEP_MS);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      applySeek(position + SEEK_STEP_MS);
    } else if (event.key === 'Home') {
      event.preventDefault();
      applySeek(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      applySeek(media.durMs);
    }
  };

  const applyVolume = (value: number) => {
    volumeGuard.current = Date.now() + 900;
    setVol(value);
    setMuted(false);
    window.clearTimeout(volumeTimer.current);
    volumeTimer.current = window.setTimeout(() => {
      api.volume(value).catch((error) => toast(String(error), 'danger'));
    }, 160);
  };

  const toggleMute = async () => {
    const next = !muted;
    volumeGuard.current = Date.now() + 900;
    setMuted(next);
    try { await api.volume(undefined, next); } catch (error) { toast(String(error), 'danger'); }
  };

  const art = artUrl(media?.artRev ?? 0);
  const progress = media && media.durMs > 0 ? clamp((position / media.durMs) * 100, 0, 100) : 0;
  const unsynced = isMusic && lyricsInfo?.status === 'ok' && !lyricsInfo.synced && Boolean(lyricsInfo.plain);
  const instrumental = isMusic && lyricsInfo?.status === 'ok' && lyricsInfo.instrumental;
  const volumeTokens = {
    '--line': LINE,
    '--surface2': SURFACE2,
    '--ink': INK,
    '--muted': DIM,
    '--subtle': FAINT,
  } as React.CSSProperties;

  if (!media?.title) {
    return (
      <div className="media-immersive flex h-full flex-col items-center justify-center gap-4 px-6 text-center" style={{ background: '#0E100F', color: INK }}>
        <div className="flex h-20 w-20 items-center justify-center rounded-[24px]" style={{ background: SURFACE2 }}>
          <Music4 size={38} color={FAINT} />
        </div>
        <p className="font-display text-2xl font-bold">桌面媒体未在播放</p>
        <p className="max-w-[420px] text-sm leading-relaxed" style={{ color: DIM }}>
          在电脑上打开网易云音乐、Spotify 或任意视频播放器，这里会自动识别音乐 / 视频。
        </p>
      </div>
    );
  }

  return (
    <div className="media-immersive flex h-full min-h-0 flex-col" style={{ background: '#0E100F', color: INK }}>
      <header className="media-immersive__head relative z-10 mx-auto flex w-full max-w-[1040px] shrink-0 items-center gap-3 pb-2 pl-4 pr-16 pt-4 md:gap-4 md:pl-8 md:pr-20 md:pt-6">
        {art
          ? <img src={art} alt={media?.album || '专辑封面'} className="h-12 w-12 shrink-0 rounded-[14px] object-cover md:h-14 md:w-14" style={{ border: `1px solid ${LINE}` }} />
          : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] md:h-14 md:w-14" style={{ background: SURFACE2 }}>
              <Music4 size={22} color={FAINT} />
            </div>
          )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-tile px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.16em]" style={{ background: isMusic ? ACCENT : 'var(--accent2)', color: isMusic ? ACCENT_INK : '#000000' }}>
              {isMusic ? 'MUSIC' : 'VIDEO'}
            </span>
            {unsynced && <span className="rounded-tile px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.12em]" style={{ background: SURFACE2, color: DIM }}>未同步</span>}
            {instrumental && <span className="rounded-tile px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[0.12em]" style={{ background: SURFACE2, color: DIM }}>纯音乐</span>}
            <span className="hidden truncate font-mono text-[10px] tracking-[0.14em] sm:inline" style={{ color: FAINT }}>{media?.app || 'MEDIA SESSION'}</span>
          </div>
          <h1 className="mt-1 truncate font-display text-[clamp(18px,3.4vw,30px)] font-bold leading-tight tracking-[-0.02em]">{media?.title || '未在播放'}</h1>
          <p className="mt-0.5 truncate text-xs md:text-sm" style={{ color: DIM }}>{[media?.artist, media?.album].filter(Boolean).join(' · ') || '未知艺人'}</p>
        </div>
        <span className="hidden shrink-0 rounded-tile px-2 py-1 font-mono text-[10px] font-bold tracking-[0.14em] sm:inline" style={{ background: media?.playing ? ACCENT : SURFACE2, color: media?.playing ? ACCENT_INK : FAINT }}>
          {media?.playing ? 'PLAYING' : 'PAUSED'}
        </span>
      </header>

      <section className="relative mx-auto flex min-h-0 w-full max-w-[1040px] flex-1 px-1 sm:px-4 md:px-8">
        {isMusic ? (
          <LyricsView
            info={lyricsInfo}
            lines={lyrics}
            position={position}
            playing={Boolean(media?.playing)}
            rate={media?.rate ?? 1}
            duration={media?.durMs ?? 0}
            variant="immersive"
          />
        ) : (
          <div className="flex min-h-0 w-full flex-col justify-end gap-4 py-4 md:py-8">
            <div className="min-h-0 flex-1">
              <SpectrumBars bands={spectrum} playing={Boolean(media?.playing)} variant="full" />
            </div>
            <p className="text-center font-mono text-[10px] tracking-[0.12em]" style={{ color: FAINT }}>
              系统音频环回 · 仅用于视频频谱 · 不落盘
            </p>
          </div>
        )}
      </section>

      <footer className="media-immersive__foot relative z-10 mx-auto w-full max-w-[1040px] shrink-0 px-4 pb-4 pt-1 md:px-8 md:pb-6">
        <div className="flex items-center gap-2.5 font-mono text-[10px] tabular md:text-[11px]" style={{ color: FAINT }}>
          <span className="w-9 shrink-0 md:w-11">{duration(position, true)}</span>
          <div
            ref={seekBarRef}
            role="slider"
            tabIndex={0}
            aria-label="播放进度"
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={Math.max(0, Math.round(media?.durMs ?? 0))}
            aria-valuenow={Math.round(position)}
            aria-valuetext={`${duration(position, true)} / ${duration(media?.durMs ?? 0, true)}`}
            onPointerDown={(event) => {
              event.preventDefault();
              seekDragging.current = true;
              event.currentTarget.setPointerCapture(event.pointerId);
              seekFromClientX(event.clientX);
            }}
            onPointerMove={(event) => { if (seekDragging.current) seekFromClientX(event.clientX); }}
            onPointerUp={(event) => {
              seekDragging.current = false;
              event.currentTarget.releasePointerCapture(event.pointerId);
            }}
            onPointerCancel={() => { seekDragging.current = false; }}
            onKeyDown={onSeekKeyDown}
            className="group flex h-6 min-w-0 flex-1 cursor-pointer touch-none items-center rounded-sm outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="h-[3px] w-full rounded-sm" style={{ background: LINE }}>
              <div className="relative h-full rounded-sm" style={{ width: `${progress}%`, background: INK }}>
                <span
                  className="absolute -right-1 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                  style={{ background: INK }}
                />
              </div>
            </div>
          </div>
          <span className="w-9 shrink-0 text-right md:w-11">{duration(media?.durMs ?? 0, true)}</span>
        </div>

        <div className="mt-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 md:gap-3">
            <button type="button" onClick={() => control('prev')} aria-label="上一首" className="flex h-10 w-10 items-center justify-center rounded-tile outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-11 md:w-11" style={{ background: SURFACE2, color: INK }}>
              <SkipBack size={18} />
            </button>
            <button type="button" onClick={() => control('playpause')} aria-label="播放或暂停" className="flex h-14 w-14 items-center justify-center rounded-full outline-none transition-transform hover:scale-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-16 md:w-16" style={{ background: ACCENT, color: ACCENT_INK }}>
              {media?.playing ? <Pause size={22} /> : <Play size={22} className="ml-0.5" />}
            </button>
            <button type="button" onClick={() => control('next')} aria-label="下一首" className="flex h-10 w-10 items-center justify-center rounded-tile outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:h-11 md:w-11" style={{ background: SURFACE2, color: INK }}>
              <SkipForward size={18} />
            </button>
          </div>

          <div className="flex items-center gap-1.5" style={volumeTokens}>
            <VolumeKnob level={vol} muted={muted} size={46} onChange={applyVolume} onToggleMute={toggleMute} />
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? '取消静音' : '静音'}
              className="flex h-9 w-9 items-center justify-center rounded-tile outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              style={{ background: SURFACE2, color: muted || vol === 0 ? FAINT : INK }}
            >
              {muted || vol === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
