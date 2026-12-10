import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import {
  BatteryCharging, BatteryLow, BatteryMedium, ChevronRight, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX,
} from 'lucide-react';
import { MediaArt } from '../components/MediaArt';
import { LyricsView } from '../components/LyricsView';
import { SpectrumBars } from '../components/SpectrumBars';
import { VolumeKnob } from '../components/VolumeKnob';
import { QuickActionsPanel } from '../components/QuickActionsPanel';
import { useApp } from '../store';
import { api } from '../lib/api';
import { parseSynced } from '../lib/lyrics';
import { mediaKind, shortGpuName } from '../lib/media';
import { useMediaPosition } from '../lib/useMediaPosition';
import { readPhoneBattery } from '../lib/phone';
import { bytesShort, celsiusTo, clockParts, dateLine, pct, uptime, weatherLabel } from '../lib/format';
import { togglePlayback } from '../input/actions';

function ClockCard() {
  const [now, setNow] = useState(new Date());
  const state = useApp((s) => s.state);
  const weather = useApp((s) => s.weather);
  const config = useApp((s) => s.config);
  const scenes = useApp((s) => s.scenes);
  const activeScene = useApp((s) => s.activeScene);
  const [battery, setBattery] = useState(readPhoneBattery);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    const batteryTimer = window.setInterval(() => setBattery(readPhoneBattery()), 15_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(batteryTimer);
    };
  }, []);

  const { hh, mm, ss } = clockParts(now);
  const unit = config?.weather.unit ?? 'celsius';
  const scene = scenes.find((item) => item.id === activeScene);

  return (
    <section className="clock-card card relative grid h-full min-h-0 flex-1 grid-rows-[20%_52%_28%] overflow-hidden p-4">
      <div className="relative flex flex-wrap items-center gap-2 pr-14">
        <div className="flex items-center gap-2 rounded-tile bg-surface2 px-3 py-1.5">
          <span className="h-2 w-2 rounded-sm bg-accent" />
          <span className="max-w-[160px] truncate text-sm font-semibold">{state?.host ?? '本机'}</span>
          <span className="font-mono text-[11px] text-muted">{state ? uptime(state.uptimeSec) : '—'}</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-tile bg-surface2 px-3 py-1.5">
          <span className="text-sm">{weather ? weatherLabel(weather.code).icon : '🌡️'}</span>
          <span className="font-mono text-xs font-medium tabular">
            {weather ? `${celsiusTo(unit, weather.tempC)}°${unit === 'fahrenheit' ? 'F' : 'C'} · ${weatherLabel(weather.code).text}` : '天气同步中'}
          </span>
        </div>
        {scene && <span className="rounded-tile bg-ink px-2.5 py-1.5 text-[11px] font-bold text-bg">{scene.name}</span>}
      </div>

      <div className="flex items-center justify-center">
        <span className="clock-time font-display font-bold leading-[0.8] tracking-[-0.07em] tabular">{hh}:{mm}</span>
        <span className="clock-seconds ml-2 rounded-lg bg-accent px-2 py-1 font-mono font-semibold leading-none text-accent-ink tabular">{ss}</span>
      </div>

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="whitespace-nowrap font-display text-[clamp(17px,4.4vw,22px)] font-bold leading-tight">{dateLine(now)}</p>
        </div>
        <div
          className="flex shrink-0 items-center gap-1.5 rounded-tile bg-surface2 px-2.5 py-1.5 text-[11px] font-medium text-muted"
          aria-label={battery ? `手机电量 ${battery.level}%${battery.charging ? '，充电中' : ''}` : '手机电量不可用'}
        >
          {battery?.charging ? <BatteryCharging size={14} /> : battery && battery.level <= 20 ? <BatteryLow size={14} /> : <BatteryMedium size={14} />}
          <span className="font-mono tabular">{battery ? `${battery.level}%` : '—'}</span>
        </div>
      </div>
      <span className="pointer-events-none absolute right-0 top-0 h-20 w-20 rounded-bl-[48px] bg-accent2" />
    </section>
  );
}

function MetricStrip() {
  const state = useApp((s) => s.state);
  const setPage = useApp((s) => s.setPage);
  const gpuName = shortGpuName(state?.gpu?.name);
  const items = [
    {
      key: 'cpu', label: 'CPU', value: state ? `${Math.round(state.cpu)}%` : '—',
      sub: state?.cpuVendor ?? '—', tone: 'bg-accent text-accent-ink', spark: state?.cpu ?? 0,
    },
    {
      key: 'gpu', label: 'GPU', value: state?.gpu?.util != null ? `${Math.round(state.gpu.util)}%` : '--',
      sub: gpuName, tone: 'bg-accent2 text-[#0E100F]', spark: state?.gpu?.util ?? 0,
    },
    {
      key: 'ram', label: 'RAM', value: state ? `${pct(state.ramUsedGb, state.ramTotalGb)}%` : '—',
      sub: state ? `${Math.round(state.ramTotalGb)}G` : '—', tone: 'bg-accent3 text-[#0E100F]', spark: state ? pct(state.ramUsedGb, state.ramTotalGb) : 0,
    },
    {
      key: 'net', label: 'NET', value: state ? `${bytesShort(state.netDownBps)}/s` : '—',
      sub: state?.netLabel ?? '—', tone: 'bg-ink text-bg', spark: state?.netDownBps ?? 0,
    },
  ];

  return (
    <div className="metric-strip grid shrink-0 grid-cols-2 gap-3 md:grid-cols-4">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => setPage('monitor')}
          title="打开进程监控"
          aria-label={`${item.label} ${item.sub}，打开进程监控`}
          className={`group rounded-card px-3.5 py-3 text-left transition-transform hover:-translate-y-0.5 ${item.tone}`}
        >
          <span className="flex items-center justify-between text-[11px] font-bold tracking-[0.12em]">
            {item.label}
            <ChevronRight size={13} className="opacity-0 transition-opacity group-hover:opacity-100" />
          </span>
          <span className="mt-1.5 block font-mono text-[26px] font-semibold leading-none tabular">{item.value}</span>
          <span className="mt-1.5 block truncate font-mono text-[11px] font-medium">{item.sub}</span>
        </button>
      ))}
    </div>
  );
}

function MediaMini() {
  const state = useApp((s) => s.state);
  const media = state?.media ?? null;
  const kind = mediaKind(media);
  const isMusic = kind === 'music';
  const hasMedia = Boolean(media?.title);
  const lyricsInfo = useApp((s) => s.lyrics);
  const spectrum = useApp((s) => s.spectrum);
  const toast = useApp((s) => s.toast);
  const setPage = useApp((s) => s.setPage);
  const position = useMediaPosition(media);
  const lines = useMemo(() => parseSynced(lyricsInfo?.synced), [lyricsInfo]);
  const [vol, setVol] = useState(state?.volume.level ?? 0);
  const [muted, setMuted] = useState(state?.volume.muted ?? false);
  const volumeTimer = useRef<number | undefined>(undefined);
  const volumeGuard = useRef(0);

  useEffect(() => {
    if (!state?.volume) return;
    if (Date.now() < volumeGuard.current) return;
    setVol(state.volume.level);
    setMuted(state.volume.muted);
  }, [state?.volume.level, state?.volume.muted]);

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

  const control = async (action: 'next' | 'prev') => {
    try { await api.media(action); } catch (error) { toast(String(error), 'danger'); }
  };

  const progress = media && media.durMs > 0 ? Math.min(100, (position / media.durMs) * 100) : 0;
  const remaining = Math.max(0, (media?.durMs ?? 0) - position);
  const openMedia = () => setPage('media');
  const onPanelClick = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, [role="slider"], input, select, a, .no-swipe')) return;
    openMedia();
  };
  const onPanelKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMedia();
    }
  };

  return (
    <section
      className="home-media card relative flex min-h-0 min-w-0 cursor-pointer flex-col p-3.5 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      onClick={onPanelClick}
      onKeyDown={onPanelKeyDown}
      tabIndex={0}
      aria-label="打开媒体纯享"
    >
      <div className="mt-1 flex items-center gap-3">
        <MediaArt media={media} className="home-media-art h-14 w-14 shrink-0 rounded-tile" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[20px] font-bold leading-tight">{media?.title || '未在播放'}</p>
          <p className="mt-1 truncate text-sm font-medium text-muted">
            {media ? [media.artist, media.album].filter(Boolean).join(' · ') || '未知艺人' : '在电脑上播放音乐或视频后自动接管'}
          </p>
        </div>
      </div>

      <div className="home-media-visual my-2 min-h-[80px] flex-1 overflow-hidden">
        {hasMedia ? (
          isMusic ? (
            <LyricsView
              info={lyricsInfo}
              lines={lines}
              position={position}
              playing={Boolean(media?.playing)}
              rate={media?.rate ?? 1}
              duration={media?.durMs ?? 0}
              variant="mini"
            />
          ) : (
            <div className="flex h-full flex-col justify-end gap-1 rounded-tile bg-surface2 p-2.5">
              <div className="min-h-0 flex-1">
                <SpectrumBars bands={spectrum} playing={Boolean(media?.playing)} variant="mini" />
              </div>
            </div>
          )
        ) : (
          <div className="flex h-full items-center justify-center rounded-tile bg-surface2 text-xs text-subtle">
            播放后显示同步歌词 / 音频谱
          </div>
        )}
      </div>

      <div className="mt-auto">
        <div
          className="flex items-center gap-2 font-mono text-[10px] text-muted tabular"
          aria-label={`当前 ${formatTime(position)}，剩余 ${formatTime(remaining)}`}
        >
          <span>{formatTime(position)}</span>
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-sm bg-line">
            <div className="h-full bg-accent" style={{ width: `${progress.toFixed(1)}%` }} />
          </div>
          <span>{formatTime(remaining)}</span>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => control('prev')} disabled={!media} aria-label="上一首" className="tile flex h-10 w-10 items-center justify-center text-muted disabled:opacity-40">
            <SkipBack size={18} />
          </button>
          <button type="button" onClick={togglePlayback} disabled={!media} aria-label="播放或暂停" className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-accent-ink disabled:opacity-40">
            {media?.playing ? <Pause size={19} /> : <Play size={19} className="ml-0.5" />}
          </button>
          <button type="button" onClick={() => control('next')} disabled={!media} aria-label="下一首" className="tile flex h-10 w-10 items-center justify-center text-muted disabled:opacity-40">
            <SkipForward size={18} />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <VolumeKnob level={vol} muted={muted} size={54} onChange={applyVolume} onToggleMute={toggleMute} />
          <button type="button" onClick={toggleMute} aria-label={muted ? '取消静音' : '静音'} className="tile flex h-9 w-9 items-center justify-center text-muted">
            {muted || vol === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
        </div>
        </div>
      </div>
    </section>
  );
}

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function HomeScene() {
  return (
    <div className="home-page flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-3 md:grid-cols-[1.08fr_0.92fr]">
        <div className="flex min-h-0 min-w-0 flex-col gap-2.5">
          <ClockCard />
          <MetricStrip />
        </div>
        <div className="home-side grid min-h-0 min-w-0 grid-rows-[1.15fr_0.85fr] gap-2.5">
          <MediaMini />
          <QuickActionsPanel />
        </div>
      </div>
    </div>
  );
}