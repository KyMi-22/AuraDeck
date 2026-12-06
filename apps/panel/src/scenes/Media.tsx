import { useEffect, useMemo, useRef, useState } from 'react';
import { Music4, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { LyricsView } from '../components/LyricsView';
import { SpectrumBars } from '../components/SpectrumBars';
import { VolumeRail } from '../components/VolumeRail';
import { useApp } from '../store';
import { api, artUrl } from '../lib/api';
import { parseSynced } from '../lib/lyrics';
import { mediaKind } from '../lib/media';
import { clamp, clockParts, duration } from '../lib/format';

const INK = '#FFFCE1';
const DIM = '#B9B8A8';
const FAINT = '#9A9587';
const SURFACE = '#171A18';
const SURFACE2 = '#1F2421';
const LINE = '#2A302C';
const ACCENT = 'var(--accent)';
const ACCENT_INK = 'var(--accent-ink)';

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
  const [now, setNow] = useState(new Date());
  const [vol, setVol] = useState(state?.volume.level ?? 0);
  const [muted, setMuted] = useState(state?.volume.muted ?? false);
  const volumeTimer = useRef<number | undefined>(undefined);
  const volumeGuard = useRef(0);

  const key = media ? `${media.title}|${media.artRev}|${media.durMs}` : '';

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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

  const control = async (action: 'playpause' | 'next' | 'prev') => {
    try { await api.media(action); } catch (error) { toast(String(error), 'danger'); }
  };

  const seek = async (event: React.MouseEvent<HTMLDivElement>) => {
    if (!media || media.durMs <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = clamp((event.clientX - rect.left) / rect.width, 0.01, 0.99);
    const ms = Math.round(fraction * media.durMs);
    setPosition(ms);
    try { await api.seek(ms); } catch (error) { toast(String(error), 'danger'); }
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
  const { hh, mm } = clockParts(now);
  const progress = media && media.durMs > 0 ? clamp((position / media.durMs) * 100, 0, 100) : 0;

  if (!media?.title) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center gap-4 rounded-card border" style={{ background: '#0E100F', color: INK, borderColor: LINE }}>
        <div className="flex h-20 w-20 items-center justify-center rounded-card" style={{ background: SURFACE2 }}>
          <Music4 size={38} color={FAINT} />
        </div>
        <p className="font-display text-2xl font-bold">桌面媒体未在播放</p>
        <p className="max-w-[360px] text-center text-sm" style={{ color: DIM }}>
          在电脑上打开网易云音乐、Spotify 或任意视频播放器，这里会自动识别音乐 / 视频。
        </p>
      </div>
    );
  }

  return (
    <div
      className="relative flex flex-1 flex-col overflow-y-auto rounded-card border md:overflow-hidden"
      style={{ background: '#0E100F', color: INK, borderColor: LINE }}
    >
      <header className="flex items-center justify-between gap-2 px-3 pt-3 md:gap-3 md:px-6 md:pt-4">
        <div className="flex items-center gap-2">
          <span className="rounded-tile px-2 py-0.5 font-mono text-[9px] font-bold tracking-[0.14em] md:px-2.5 md:py-1 md:text-[10px]" style={{ background: isMusic ? ACCENT : 'var(--accent2)', color: isMusic ? ACCENT_INK : '#000000' }}>
            {isMusic ? 'MUSIC' : 'VIDEO'}
          </span>
          <span className="hidden font-mono text-[10px] tracking-[0.16em] sm:inline" style={{ color: FAINT }}>{media?.app || 'MEDIA SESSION'}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs tracking-[0.14em] md:text-sm md:tracking-[0.18em]" style={{ color: DIM }}>{hh}:{mm}</span>
          <span className="rounded-tile px-2 py-0.5 font-mono text-[9px] font-bold tracking-[0.16em] md:px-2.5 md:py-1" style={{ background: media?.playing ? ACCENT : SURFACE2, color: media?.playing ? ACCENT_INK : FAINT }}>
            {media?.playing ? 'PLAYING' : 'PAUSED'}
          </span>
        </div>
      </header>

      <div className="grid min-h-[560px] flex-1 grid-cols-[minmax(0,1fr)_52px] grid-rows-[auto_minmax(0,1fr)] gap-3 px-3 pb-3 pt-3 md:min-h-0 md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.3fr)_60px] md:grid-rows-1 md:gap-4 md:px-6 md:pb-4 md:pt-4">
        <section className="media-left col-start-1 row-start-1 flex min-h-0 flex-col items-start gap-3 md:gap-2.5">
          <div className="relative">
            <div className="absolute -inset-1 translate-x-3 translate-y-3 rounded-[28px]" style={{ background: ACCENT }} />
            {art
              ? <img src={art} alt={media?.album || '专辑封面'} className="media-cover relative w-[clamp(130px,40vw,220px)] rounded-[28px] object-cover md:w-[clamp(110px,14vw,220px)]" style={{ border: `1px solid ${LINE}`, aspectRatio: '1 / 1' }} />
              : (
                <div className="media-cover relative flex w-[clamp(130px,40vw,220px)] items-center justify-center rounded-[28px] md:w-[clamp(110px,14vw,220px)]" style={{ background: SURFACE2, aspectRatio: '1 / 1' }}>
                  <Music4 size={44} color={FAINT} />
                </div>
              )}
          </div>

          <div className="max-w-full">
            <h1 className="media-title truncate font-display text-[clamp(20px,3vw,32px)] font-bold leading-tight tracking-[-0.02em]">{media?.title || '未在播放'}</h1>
            <p className="mt-1.5 truncate text-sm" style={{ color: DIM }}>{[media?.artist, media?.album].filter(Boolean).join(' · ') || '未知艺人'}</p>
          </div>

          <div className="w-full max-w-[460px]">
            <div onClick={seek} className="h-[7px] cursor-pointer rounded-sm" style={{ background: LINE }}>
              <div className="h-full rounded-sm" style={{ width: `${progress}%`, background: INK }} />
            </div>
            <div className="mt-2 flex justify-between font-mono text-xs tabular" style={{ color: FAINT }}>
              <span>{duration(position, true)}</span>
              <span>{duration(media?.durMs ?? 0, true)}</span>
            </div>
          </div>

          <div className="media-controls flex items-center gap-2.5 md:gap-3">
            <button type="button" onClick={() => control('prev')} aria-label="上一首" className="media-skip flex h-12 w-12 items-center justify-center rounded-tile" style={{ background: SURFACE2, color: INK }}>
              <SkipBack size={20} />
            </button>
            <button type="button" onClick={() => control('playpause')} aria-label="播放或暂停" className="media-play flex h-16 w-16 items-center justify-center rounded-full" style={{ background: ACCENT, color: ACCENT_INK }}>
              {media?.playing ? <Pause size={24} /> : <Play size={24} className="ml-0.5" />}
            </button>
            <button type="button" onClick={() => control('next')} aria-label="下一首" className="media-skip flex h-12 w-12 items-center justify-center rounded-tile" style={{ background: SURFACE2, color: INK }}>
              <SkipForward size={20} />
            </button>
          </div>
        </section>

        <section className="col-start-1 row-start-2 flex min-h-0 min-w-0 flex-col md:col-start-2 md:row-start-1">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-[0.22em]" style={{ color: FAINT }}>{isMusic ? 'LYRICS' : 'AUDIO SPECTRUM'}</span>
            <span className="rounded-sm px-2 py-0.5 font-mono text-[9px] font-bold" style={{ background: SURFACE2, color: DIM }}>
              {isMusic ? 'APPLE MUSIC STYLE' : 'REAL-TIME'}
            </span>
          </div>
          <div
            className="min-h-[240px] flex-1"
            style={{
              '--dl-immersive-glow-strong': 'rgba(255,252,225,0.42)',
              '--dl-immersive-glow': 'rgba(255,252,225,0.22)',
              '--dl-immersive-glow-soft': 'rgba(255,252,225,0.10)',
            } as React.CSSProperties}
          >
            {isMusic ? (
              <LyricsView info={lyricsInfo} lines={lyrics} position={position} variant="immersive" />
            ) : (
              <div className="flex h-full flex-col rounded-tile p-4" style={{ background: SURFACE, border: `1px solid ${LINE}` }}>
                <div className="flex-1">
                  <SpectrumBars bands={spectrum} playing={Boolean(media?.playing)} variant="full" />
                </div>
                <p className="mt-3 text-center font-mono text-[10px]" style={{ color: FAINT }}>
                  系统音频环回 · 仅用于视频频谱 · 不落盘
                </p>
              </div>
            )}
          </div>
        </section>

        <div className="col-start-2 row-span-2 row-start-1 min-h-[160px] md:col-start-3 md:row-span-1">
          <VolumeRail level={vol} muted={muted} onChange={applyVolume} onToggleMute={toggleMute} />
        </div>
      </div>

    </div>
  );
}