import { useEffect, useRef, useState } from 'react';
import { Blocks, FolderCog, Hand, Mic, Save, SlidersHorizontal } from 'lucide-react';
import { Icon } from '../components/Icon';
import { ExtensionPreview } from '../components/ExtensionPreview';
import { useApp } from '../store';
import { api } from '../lib/api';
import { startGesture, stopGesture, type GestureStatus } from '../input/gesture';
import type { ExtensionManifest, VoiceStatus } from '../lib/types';
import { THEMES } from '../lib/themes';

export function StudioScene() {
  const config = useApp((s) => s.config);
  const setConfig = useApp((s) => s.setConfig);
  const extensions = useApp((s) => s.extensions);
  const setExtensions = useApp((s) => s.setExtensions);
  const toast = useApp((s) => s.toast);
  const theme = useApp((s) => s.theme);
  const setTheme = useApp((s) => s.setTheme);

  const [allowKill, setAllowKill] = useState(false);
  const [lyricsEnabled, setLyricsEnabled] = useState(true);
  const [city, setCity] = useState('Shanghai');
  const [lat, setLat] = useState('31.2304');
  const [lon, setLon] = useState('121.4737');
  const [unit, setUnit] = useState<'celsius' | 'fahrenheit'>('celsius');
  const [preview, setPreview] = useState<ExtensionManifest | null>(null);
  const [previewEpoch, setPreviewEpoch] = useState(0);
  const [voice, setVoice] = useState<VoiceStatus | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [gestureEnabled, setGestureEnabled] = useState(false);
  const [gestureStatus, setGestureStatus] = useState<GestureStatus>({ running: false, message: '实验性功能 · 默认关闭' });
  const gestureVideoRef = useRef<HTMLVideoElement | null>(null);
  const gestureBusyRef = useRef(false);
  const gestureRunningRef = useRef(false);
  const gestureStoppingRef = useRef(false);

  const handleGestureStatus = (next: GestureStatus) => {
    setGestureStatus(next);
    if (next.running) {
      gestureRunningRef.current = true;
      return;
    }
    const wasRunning = gestureRunningRef.current;
    gestureRunningRef.current = false;
    if (wasRunning && !gestureStoppingRef.current) {
      setGestureEnabled(false);
      toast(next.message, 'danger');
    }
  };

  useEffect(() => () => { stopGesture(); }, []);

  const toggleGesture = async () => {
    if (gestureBusyRef.current) return;
    if (gestureEnabled) {
      gestureBusyRef.current = true;
      gestureStoppingRef.current = true;
      try {
        const next = stopGesture();
        gestureRunningRef.current = false;
        setGestureStatus(next);
        setGestureEnabled(false);
      } finally {
        gestureStoppingRef.current = false;
        gestureBusyRef.current = false;
      }
      return;
    }
    const video = gestureVideoRef.current;
    if (!video) {
      toast('摄像头预览不可用，请刷新后重试', 'danger');
      return;
    }
    gestureBusyRef.current = true;
    gestureStoppingRef.current = false;
    setGestureEnabled(true);
    try {
      const next = await startGesture(video, undefined, handleGestureStatus);
      setGestureStatus(next);
      if (!next.running) {
        setGestureEnabled(false);
        toast(next.message, 'danger');
      }
    } finally {
      gestureBusyRef.current = false;
    }
  };

  useEffect(() => {
    const load = async () => {
      try { setVoice(await api.voice()); } catch { /* agent offline */ }
    };
    void load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const toggleVoice = async () => {
    if (voiceBusy) return;
    setVoiceBusy(true);
    try {
      const status = voice?.running ? await api.voiceStop() : await api.voiceStart();
      setVoice(status);
      setConfig(await api.config());
      toast(status.running ? '语音命令已开启' : '语音命令已关闭', 'ok');
      if (status.error) toast(status.error, 'danger');
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'danger');
    } finally {
      setVoiceBusy(false);
    }
  };

  useEffect(() => {
    if (!config) return;
    setAllowKill(config.allowProcessKill);
    setLyricsEnabled(config.lyricsEnabled);
    setCity(config.weather.city);
    setLat(String(config.weather.lat));
    setLon(String(config.weather.lon));
    setUnit(config.weather.unit);
  }, [config]);

  useEffect(() => {
    const load = async () => {
      try { setExtensions(await api.extensions()); } catch { /* agent offline */ }
    };
    void load();
  }, [setExtensions]);

  useEffect(() => {
    if (!preview) return;
    const next = extensions.find((item) => item.id === preview.id);
    if (!next) { setPreview(null); return; }
    setPreview(next);
    setPreviewEpoch((value) => value + 1);
    // Only the live extension list should reload the preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extensions]);

  const save = async () => {
    try {
      await api.saveSettings({
        allowProcessKill: allowKill,
        lyricsEnabled,
        weather: { city, lat: Number(lat) || 0, lon: Number(lon) || 0, unit },
      });
      setConfig(await api.config());
      toast('设置已保存', 'ok');
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'danger');
    }
  };

  const inputClass = 'mt-1 w-full rounded-tile border border-line bg-surface2 px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent';

  return (
    <div className="studio-page flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {THEMES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTheme(item.id)}
            aria-pressed={theme === item.id}
            className={`flex items-center gap-1.5 rounded-tile border px-2.5 py-1.5 text-sm font-semibold transition-colors ${
              theme === item.id ? 'border-accent bg-surface2 text-ink' : 'border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: item.swatch }} />
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid flex-1 grid-cols-1 gap-3.5 xl:grid-cols-2">
        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-tile bg-accent text-accent-ink"><SlidersHorizontal size={15} /></span>
            <h2 className="font-display text-lg font-bold">主机设置</h2>
            <span className="ml-auto font-mono text-sm text-subtle">config v{config?.version ?? '—'}</span>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-tile bg-surface2 px-3 py-2.5">
            <span>
              <span className="block text-sm font-semibold">允许结束进程</span>
              <span className="block text-sm text-subtle">关闭时进程页只读；默认关闭</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={allowKill}
              aria-label="允许结束进程"
              onClick={() => setAllowKill((value) => !value)}
              className={`relative h-6 w-11 shrink-0 rounded-full border-2 transition-colors ${allowKill ? 'border-accent bg-accent' : 'border-line bg-surface'}`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${allowKill ? 'left-[22px] bg-accent-ink' : 'left-0.5 bg-muted'}`}
              />
            </button>
          </label>

          <div className="mt-2 flex items-center justify-between gap-3 rounded-tile bg-surface2 px-3 py-2.5">
            <span>
              <span className="block text-sm font-semibold">歌词查询</span>
              <span className="block text-sm text-subtle">向 LRCLIB 发送当前歌曲的标题/艺人/专辑/时长</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={lyricsEnabled}
              aria-label="启用歌词查询"
              onClick={() => setLyricsEnabled((value) => !value)}
              className={`relative h-6 w-11 shrink-0 rounded-full border-2 transition-colors ${lyricsEnabled ? 'border-accent bg-accent' : 'border-line bg-surface'}`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${lyricsEnabled ? 'left-[22px] bg-accent-ink' : 'left-0.5 bg-muted'}`}
              />
            </button>
          </div>

          <div className="mt-2 flex items-center justify-between gap-3 rounded-tile bg-surface2 px-3 py-2.5">
            <span className="flex min-w-0 items-start gap-2">
              <Mic size={14} className="mt-0.5 shrink-0 text-muted" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">语音命令（本地）</span>
                <span className="block truncate text-sm text-subtle">
                  {!voice
                    ? '读取识别器状态…'
                    : !voice.available
                      ? '未安装 Windows 语音识别器'
                      : voice.running
                        ? `正在监听 · ${voice.culture ?? '本地'}`
                        : `离线识别就绪 · ${voice.culture ?? voice.recognizers[0] ?? '本地'}`}
                </span>
                {voice?.error && <span className="mt-0.5 block truncate text-sm text-danger">{voice.error}</span>}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(voice?.running)}
              aria-label="启用语音命令"
              disabled={voiceBusy || (!voice?.available && !voice?.running)}
              onClick={toggleVoice}
              className={`relative h-6 w-11 shrink-0 rounded-full border-2 transition-colors disabled:opacity-40 ${voice?.running ? 'border-accent bg-accent' : 'border-line bg-surface'}`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${voice?.running ? 'left-[22px] bg-accent-ink' : 'left-0.5 bg-muted'}`}
              />
            </button>
          </div>

          <div className="mt-2 rounded-tile bg-surface2 px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-start gap-2">
                <Hand size={14} className="mt-0.5 shrink-0 text-muted" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">手势控制（实验）</span>
                  <span className="block text-sm leading-relaxed text-subtle">{gestureStatus.message}</span>
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={gestureEnabled}
                aria-label="启用手势控制"
                onClick={() => { void toggleGesture(); }}
                className={`relative h-6 w-11 shrink-0 rounded-full border-2 transition-colors ${gestureEnabled ? 'border-accent bg-accent' : 'border-line bg-surface'}`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${gestureEnabled ? 'left-[22px] bg-accent-ink' : 'left-0.5 bg-muted'}`}
                />
              </button>
            </div>
            <div className={`mt-2 flex items-start gap-2.5 ${gestureEnabled ? '' : 'hidden'}`}>
              <video
                ref={gestureVideoRef}
                muted
                playsInline
                aria-label="手势摄像头预览（镜像）"
                className="h-[120px] w-[160px] shrink-0 rounded-tile border border-line bg-surface2 object-cover scale-x-[-1]"
              />
              <p className="text-sm leading-relaxed text-subtle">
                左右挥手切换页面 · 五指张开切换播放 · 握拳静音。<br />
                画面仅在本机处理，不上传。
              </p>
            </div>
          </div>

          <div className="mt-2.5 rounded-tile bg-surface2 p-3">
            <p className="text-sm font-semibold">天气坐标</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="col-span-2 text-sm text-subtle">城市名
                <input value={city} onChange={(event) => setCity(event.target.value)} className={inputClass} />
              </label>
              <label className="text-sm text-subtle">纬度
                <input value={lat} onChange={(event) => setLat(event.target.value)} inputMode="decimal" className={`${inputClass} font-mono`} />
              </label>
              <label className="text-sm text-subtle">经度
                <input value={lon} onChange={(event) => setLon(event.target.value)} inputMode="decimal" className={`${inputClass} font-mono`} />
              </label>
              <label className="col-span-2 text-sm text-subtle">单位
                <select value={unit} onChange={(event) => setUnit(event.target.value as 'celsius' | 'fahrenheit')} className={inputClass}>
                  <option value="celsius">摄氏 °C</option>
                  <option value="fahrenheit">华氏 °F</option>
                </select>
              </label>
            </div>
          </div>

          <button type="button" onClick={save} className="mt-3 flex items-center gap-1.5 rounded-tile bg-accent px-3.5 py-2 text-sm font-bold text-accent-ink">
            <Save size={12} /> 保存设置
          </button>
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-tile bg-accent2 text-[#0E100F]"><Blocks size={15} /></span>
            <h2 className="font-display text-lg font-bold">扩展模块</h2>
            <span className="ml-auto font-mono text-sm text-subtle">{extensions.length} 个</span>
          </div>

          <div className="flex flex-col gap-2">
            {extensions.length === 0 && <p className="rounded-tile border border-dashed border-line px-3 py-6 text-center text-sm text-subtle">扩展目录为空</p>}
            {extensions.map((extension) => (
              <button
                key={extension.id}
                type="button"
                onClick={() => setPreview(extension)}
                className="group flex items-center gap-2.5 rounded-tile bg-surface2 px-3 py-2.5 text-left transition-colors hover:bg-line"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-tile bg-accent3 text-[#0E100F]">
                  <Icon name={extension.icon} size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{extension.name}</span>
                  <span className="block truncate font-mono text-sm text-subtle">{extension.id} · v{extension.version}</span>
                </span>
                <span className="rounded bg-surface px-2 py-0.5 text-sm font-semibold text-muted">预览</span>
              </button>
            ))}
          </div>

          <p className="mt-3 flex items-start gap-1.5 rounded-tile bg-surface2 px-2.5 py-2 text-sm leading-relaxed text-subtle">
            <FolderCog size={12} className="mt-0.5 shrink-0" />
            扩展放在 {config?.extensionsPath ?? '%APPDATA%\\AuraDeck\\extensions'}，沙箱 iframe 运行，只能通过 postMessage 读取宿主推送的状态。
          </p>
        </section>
      </div>

      <ExtensionPreview extension={preview} reloadKey={previewEpoch} onClose={() => setPreview(null)} />
    </div>
  );
}