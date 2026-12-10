import { useEffect, useMemo, useRef, useState } from 'react';
import { Music4, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { LyricsView } from '../components/LyricsView';
import { SpectrumBars } from '../components/SpectrumBars';
import { VolumeKnob } from '../components/VolumeKnob';
import { useApp } from '../store';
import { api, artUrl } from '../lib/api';
import { parseSynced } from '../lib/lyrics';
import { mediaKind } from '../lib/media';
import { sampleCoverPalette, type CoverPalette } from '../lib/palette';
import { clamp, duration } from '../lib/format';

const INK = '#FFFFFF';
const DIM = 'rgba(255,255,255,0.62)';
const FAINT = 'rgba(255,255,255,0.40)';
const LINE = 'rgba(255,255,255,0.15)';
const SURFACE2 = 'rgba(255,255,255,0.09)';
const ACCENT = 'var(--accent)';
const ACCENT_INK = 'var(--accent-ink)';
const SEEK_STEP_MS = 5000;

function useCoverPalette(url: string | null): CoverPalette | null {
  const [palette, setPalette] = useState<CoverPalette | null>(null);
  useEffect(() => {
    if (!url) { setPalette(null); return; }
    setPalette(null);
    let cancelled = false;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      if (cancelled) return;
      try { setPalette(sampleCoverPalette(image)); } catch { setPalette(null); }
    };
    image.onerror = () => { if (!cancelled) setPalette(null); };
    image.src = url;
    return () => { cancelled = true; };
  }, [url]);
  return palette;
}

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
  const art = artUrl(media?.artRev ?? 0);
  const palette = useCoverPalette(art);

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
    applySeek(clamp((clientX - rect.left) / rect.width, 0, 1) * media.durMs);
  };

  const onSeekKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!media || media.durMs <= 0) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault(); applySeek(position - SEEK_STEP_MS);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault(); applySeek(position + SEEK_STEP_MS);
    } else if (event.key === 'Home') {
      event.preventDefault(); applySeek(0);
    } else if (event.key === 'End') {
      event.preventDefault(); applySeek(media.durMs);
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

  const progress = media && media.durMs > 0 ? clamp((position / media.durMs) * 100, 0, 100) : 0;
  const unsynced = isMusic && lyricsInfo?.status === 'ok' && !lyricsInfo.synced && Boolean(lyricsInfo.plain);
  const instrumental = isMusic && lyricsInfo?.status === 'ok' && lyricsInfo.instrumental;
  const volumeTokens = {
    '--line': LINE,
    '--ink': INK,
    '--muted': DIM,
    '--subtle': FAINT,
    '--surface2': SURFACE2,
  } as React.CSSProperties;
  const lyricsTokens = {
    '--dl-immersive-ink': '#FFFFFF',
    '--dl-immersive-dim': 'rgba(255,255,255,0.62)',
    '--dl-immersive-far': 'rgba(255,255,255,0.34)',
    '--dl-immersive-glow-strong': 'rgba(255,255,255,0.34)',
    '--dl-immersive-glow': 'rgba(255,255,255,0.18)',
    '--dl-immersive-glow-soft': 'rgba(255,255,255,0.08)',
  } as React.CSSProperties;
  if (!media?.title) {
    return (
      <div className="media-immersive media-immersive--empty flex h-full flex-col items-center justify-center gap-4 px-8 text-center" style={{ color: INK }}>
        <div className="media-backdrop media-backdrop--fallback" aria-hidden="true" />
        <div className="relative z-10 flex h-20 w-20 items-center justify-center rounded-[24px]" style={{ background: SURFACE2 }}>
          <Music4 size={38} color={FAINT} />
        </div>
        <p className="relative z-10 font-display text-2xl font-bold">桌面媒体未在播放</p>
        <p className="relative z-10 max-w-[420px] text-sm leading-relaxed" style={{ color: DIM }}>
          在电脑上打开网易云音乐、Spotify 或任意视频播放器，这里会自动识别音乐 / 视频。
        </p>
      </div>
    );
  }

  return (
    <div className="media-immersive relative flex h-full min-h-0 flex-col overflow-hidden" style={{ color: INK }}>
      {palette?.backdrop
        ? <div className="media-backdrop" style={{ backgroundImage: `url(${palette.backdrop})` }} aria-hidden="true" />
        : <div className="media-backdrop media-backdrop--fallback" aria-hidden="true" />}

      <main className="media-stage relative z-10 mx-auto flex min-h-0 w-full flex-1">
        <aside className="media-now flex shrink-0 flex-col justify-center">
          {art
            ? <img src={art} alt={media?.album || '专辑封面'} draggable={false} className="media-now__cover" />
            : (
              <div className="media-now__cover media-now__cover--empty">
                <Music4 size={44} color={FAINT} />
              </div>
            )}
          <div className="media-now__text min-w-0">
            <h1 className="media-now__title">{media?.title}</h1>
            <p className="media-now__artist">{media?.artist || '未知艺人'}</p>
            {media?.album && <p className="media-now__album">{media.album}</p>}
            {(unsynced || instrumental) && (
              <div className="media-now__badges">
                {unsynced && <span>未同步歌词</span>}
                {instrumental && <span>纯音乐</span>}
              </div>
            )}
          </div>
        </aside>

        <section className="media-lyrics min-h-0 min-w-0 flex-1" style={lyricsTokens}>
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
            <div className="media-video flex min-h-0 w-full flex-col justify-end">
              <div className="min-h-0 flex-1">
                <SpectrumBars bands={spectrum} playing={Boolean(media?.playing)} variant="full" />
              </div>
              <p className="media-video__note">系统音频环回 · 仅用于视频频谱 · 不落盘</p>
            </div>
          )}
        </section>
      </main>

      <footer className="media-bar relative z-10 mx-auto w-full shrink-0">
        <div className="media-bar__progress">
          <span className="media-bar__time">{duration(position, true)}</span>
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
            className="media-bar__seek group"
          >
            <div className="media-bar__track">
              <div className="media-bar__fill" style={{ width: `${progress}%` }}>
                <span className="media-bar__thumb" />
              </div>
            </div>
          </div>
          <span className="media-bar__time media-bar__time--total">{duration(media?.durMs ?? 0, true)}</span>
        </div>

        <div className="media-bar__controls">
          <button type="button" onClick={() => control('prev')} aria-label="上一首" className="media-bar__button">
            <SkipBack size={18} />
          </button>
          <button type="button" onClick={() => control('playpause')} aria-label="播放或暂停" className="media-bar__play" style={{ background: ACCENT, color: ACCENT_INK }}>
            {media?.playing ? <Pause size={22} /> : <Play size={22} className="ml-0.5" />}
          </button>
          <button type="button" onClick={() => control('next')} aria-label="下一首" className="media-bar__button">
            <SkipForward size={18} />
          </button>
        </div>

        <div className="media-bar__volume" style={volumeTokens}>
          <VolumeKnob level={vol} muted={muted} size={44} onChange={applyVolume} onToggleMute={toggleMute} />
          <button type="button" onClick={toggleMute} aria-label={muted ? '取消静音' : '静音'} className="media-bar__button media-bar__mute" style={{ color: muted || vol === 0 ? FAINT : INK }}>
            {muted || vol === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
        </div>
      </footer>
    </div>
  );
}
