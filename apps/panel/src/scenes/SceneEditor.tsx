import { useEffect, useState } from 'react';
import {
  Boxes, Check, Cpu, Gamepad2, Globe, Layers, Monitor, Music, Plus, Settings,
  Sparkles, Terminal, Trash2, Video, X, Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Icon } from '../components/Icon';
import { api } from '../lib/api';
import { useApp } from '../store';
import { timeWindowIncomplete } from '../lib/scenes';
import type { SceneAction, SceneActionType, SceneDraft, SceneInfo } from '../lib/types';

const ICONS: { name: string; label: string; glyph: LucideIcon }[] = [
  { name: 'music', label: '音乐', glyph: Music },
  { name: 'gamepad-2', label: '手柄', glyph: Gamepad2 },
  { name: 'video', label: '视频', glyph: Video },
  { name: 'terminal', label: '终端', glyph: Terminal },
  { name: 'sparkles', label: '星光', glyph: Sparkles },
  { name: 'layers', label: '图层', glyph: Layers },
  { name: 'boxes', label: '盒子', glyph: Boxes },
  { name: 'monitor', label: '显示器', glyph: Monitor },
  { name: 'globe', label: '地球', glyph: Globe },
  { name: 'zap', label: '闪电', glyph: Zap },
  { name: 'cpu', label: '处理器', glyph: Cpu },
  { name: 'settings', label: '设置', glyph: Settings },
];

const ACCENTS = ['#0AE448', '#00BAE2', '#FEC5FB', '#FF8709', '#9D95FF', '#FFFCE1'];

export const NAV_TARGETS = [
  { value: 'home', label: '主页' },
  { value: 'monitor', label: '监控' },
  { value: 'media', label: '媒体' },
  { value: 'scenes', label: '场景盒子' },
  { value: 'studio', label: '工作台' },
];

export const MEDIA_TARGETS = [
  { value: 'playpause', label: '播放 / 暂停' },
  { value: 'next', label: '下一首' },
  { value: 'prev', label: '上一首' },
];

const ACTION_TYPES: { value: SceneActionType; label: string }[] = [
  { value: 'navigate', label: '跳转页面' },
  { value: 'toast', label: '浮动提示' },
  { value: 'volume', label: '设置音量' },
  { value: 'brightness', label: '设置亮度' },
  { value: 'media', label: '媒体控制' },
];

const NAV_LABELS: Record<string, string> = Object.fromEntries(NAV_TARGETS.map((item) => [item.value, item.label]));
const MEDIA_LABELS: Record<string, string> = Object.fromEntries(MEDIA_TARGETS.map((item) => [item.value, item.label]));

export function describeAction(action: SceneAction): string {
  if (action.type === 'navigate') return `跳转 · ${NAV_LABELS[action.target] ?? action.target}`;
  if (action.type === 'toast') return `提示 · ${action.message || '（空文案）'}`;
  if (action.type === 'volume') return `音量 · ${action.value ?? 50}%`;
  if (action.type === 'brightness') return `亮度 · ${action.value ?? 80}%`;
  if (action.type === 'media') return `媒体 · ${MEDIA_LABELS[action.target] ?? action.target}`;
  return action.type;
}

/** Scene icons use the same 12 lucide glyphs as the picker, falling back to the shared Icon map. */
export function SceneGlyph({ name, size = 18 }: { name: string; size?: number }) {
  const entry = ICONS.find((item) => item.name === name);
  if (!entry) return <Icon name={name} size={size} />;
  const Glyph = entry.glyph;
  return <Glyph size={size} strokeWidth={1.8} />;
}

function defaultAction(type: SceneActionType): SceneAction {
  if (type === 'navigate') return { type, target: 'home', message: '', value: null };
  if (type === 'toast') return { type, target: '', message: '', value: null };
  if (type === 'volume') return { type, target: '', message: '', value: 50 };
  if (type === 'brightness') return { type, target: '', message: '', value: 80 };
  return { type, target: 'playpause', message: '', value: null };
}

function normalizeProcess(raw: string): string {
  let name = raw.trim().toLowerCase();
  if (!name) return '';
  const cut = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
  if (cut >= 0) name = name.slice(cut + 1);
  return name.endsWith('.exe') ? name : `${name}.exe`;
}

function blankDraft(): SceneDraft {
  return {
    name: '',
    icon: 'sparkles',
    accent: ACCENTS[0],
    enabled: true,
    processes: [],
    actions: [],
    restoreVolume: false,
    fullscreenOnly: false,
    timeStart: '',
    timeEnd: '',
    power: '',
    cooldownSec: 60,
  };
}

const FIELD = 'rounded-tile border border-line bg-surface px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent';

interface SceneEditorProps {
  scene: SceneInfo | null;
  onClose: () => void;
}

export function SceneEditor({ scene, onClose }: SceneEditorProps) {
  const setScenes = useApp((s) => s.setScenes);
  const toast = useApp((s) => s.toast);

  const [draft, setDraft] = useState<SceneDraft>(() => {
    if (!scene) return blankDraft();
    return {
      name: scene.name,
      icon: scene.icon,
      accent: scene.accent,
      enabled: scene.enabled,
      processes: [...(scene.processes ?? [])],
      actions: (scene.actions ?? []).map((action) => ({ ...action })),
      restoreVolume: scene.restoreVolume ?? false,
      fullscreenOnly: scene.fullscreenOnly ?? false,
      timeStart: scene.timeStart ?? '',
      timeEnd: scene.timeEnd ?? '',
      power: scene.power ?? '',
      cooldownSec: scene.cooldownSec ?? 60,
    };
  });
  const [cooldown, setCooldown] = useState(() => String(scene?.cooldownSec ?? 60));
  const [trigger, setTrigger] = useState('');
  const [runners, setRunners] = useState<string[]>([]);
  const [runnersState, setRunnersState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const windowIncomplete = timeWindowIncomplete(draft.timeStart, draft.timeEnd);

  useEffect(() => {
    let alive = true;
    api.processes(60, 'cpu')
      .then((result) => {
        if (!alive) return;
        const names = Array.from(new Set(result.processes.map((row) => row.name.toLowerCase())));
        setRunners(names.slice(0, 40));
        setRunnersState('ready');
      })
      .catch(() => { if (alive) setRunnersState('error'); });
    return () => { alive = false; };
  }, []);

  const patch = (value: Partial<SceneDraft>) => setDraft((current) => ({ ...current, ...value }));

  const addProcess = (raw: string) => {
    const name = normalizeProcess(raw);
    if (!name) return;
    setTrigger('');
    if (draft.processes.includes(name)) return;
    if (draft.processes.length >= 16) {
      toast('最多 16 个触发进程', 'danger');
      return;
    }
    patch({ processes: [...draft.processes, name] });
  };

  const removeProcess = (name: string) => patch({ processes: draft.processes.filter((item) => item !== name) });

  const addAction = () => {
    if (draft.actions.length >= 6) {
      toast('最多 6 个动作', 'danger');
      return;
    }
    patch({ actions: [...draft.actions, defaultAction('navigate')] });
  };

  const updateAction = (index: number, action: SceneAction) =>
    patch({ actions: draft.actions.map((item, i) => (i === index ? action : item)) });

  const removeAction = (index: number) => patch({ actions: draft.actions.filter((_, i) => i !== index) });

  const save = async () => {
    if (busy) return;
    const name = draft.name.trim();
    if (!name) {
      toast('请填写场景名称', 'danger');
      return;
    }
    if (draft.processes.length === 0) {
      toast('请至少添加一个触发进程', 'danger');
      return;
    }
    if (timeWindowIncomplete(draft.timeStart, draft.timeEnd)) {
      toast('时间窗需要同时填写开始与结束', 'danger');
      return;
    }
    const parsedCooldown = Math.round(Number(cooldown));
    const cooldownSec = cooldown.trim() !== '' && Number.isFinite(parsedCooldown)
      ? Math.min(3600, Math.max(5, parsedCooldown))
      : 60;
    const payload: SceneDraft = {
      ...draft,
      name,
      cooldownSec,
      actions: draft.actions.map((action) => {
        if (action.type === 'navigate') {
          return { ...action, target: NAV_LABELS[action.target] ? action.target : 'home', message: '', value: null };
        }
        if (action.type === 'volume') {
          return { ...action, target: '', message: '', value: Math.min(100, Math.max(0, Math.round(action.value ?? 50))) };
        }
        if (action.type === 'brightness') {
          return { ...action, target: '', message: '', value: Math.min(100, Math.max(0, Math.round(action.value ?? 80))) };
        }
        if (action.type === 'media') {
          return { ...action, target: MEDIA_LABELS[action.target] ? action.target : 'playpause', message: '', value: null };
        }
        return { ...action, target: '', message: action.message.trim(), value: null };
      }),
    };
    setBusy(true);
    try {
      if (scene) {
        await api.updateScene(scene.id, payload);
      } else {
        await api.createScene({ ...payload, id: `scene-${Date.now().toString(36)}` });
      }
      const result = await api.scenes();
      setScenes(result.scenes);
      toast(scene ? '场景已保存' : '场景已创建', 'ok');
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'danger');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!scene || busy) return;
    if (!window.confirm(`删除场景「${scene.name}」？该操作不可撤销。`)) return;
    setBusy(true);
    try {
      await api.deleteScene(scene.id);
      const result = await api.scenes();
      setScenes(result.scenes);
      toast('场景已删除', 'ok');
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={scene ? `编辑场景 ${scene.name}` : '新建场景'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-4 md:p-6"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex max-h-full w-full max-w-[720px] flex-col overflow-hidden rounded-card border border-line bg-surface">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3 md:px-5">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card font-bold"
            style={{ background: draft.accent, color: '#0E100F' }}
          >
            <SceneGlyph name={draft.icon} size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold leading-tight">{scene ? '编辑场景' : '新建场景'}</h2>
            <p className="truncate font-mono text-sm text-subtle">{scene ? scene.id : '保存后生成 scene-xxxx'}</p>
          </div>
          <span className={`shrink-0 rounded-tile px-2 py-1 text-sm font-bold ${draft.enabled ? 'bg-accent text-accent-ink' : 'bg-surface2 text-subtle'}`}>
            {draft.enabled ? '自动触发' : '已停用'}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭场景编辑器"
            className="tile flex h-8 w-8 shrink-0 items-center justify-center text-subtle outline-none hover:text-ink focus:border-accent"
          >
            <X size={15} />
          </button>
        </header>

        <div className="hide-scroll flex-1 overflow-y-auto px-4 py-4 md:px-5">
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_150px]">
              <label className="block text-sm text-subtle">
                场景名称
                <input
                  autoFocus
                  value={draft.name}
                  onChange={(event) => patch({ name: event.target.value })}
                  placeholder="例如 游戏空间"
                  className={`${FIELD} mt-1 w-full`}
                />
              </label>
              <label className="block text-sm text-subtle">
                冷却秒数（5–3600）
                <input
                  type="number"
                  min={5}
                  max={3600}
                  inputMode="numeric"
                  value={cooldown}
                  onChange={(event) => setCooldown(event.target.value)}
                  className={`${FIELD} mt-1 w-full font-mono`}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-tile bg-surface2 px-3 py-2.5">
                <span>
                  <span className="block text-sm font-semibold">启用自动触发</span>
                  <span className="block text-sm text-subtle">进程出现时自动进入场景</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.enabled}
                  aria-label="启用自动触发"
                  onClick={() => patch({ enabled: !draft.enabled })}
                  className={`relative h-6 w-11 shrink-0 rounded-full border-2 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus:border-accent ${draft.enabled ? 'border-accent bg-accent' : 'border-line bg-surface'}`}
                >
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${draft.enabled ? 'left-[22px] bg-accent-ink' : 'left-0.5 bg-muted'}`} />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-tile bg-surface2 px-3 py-2.5">
                <span>
                  <span className="block text-sm font-semibold">退出时恢复音量</span>
                  <span className="block text-sm text-subtle">进入前快照系统音量，离开时还原</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.restoreVolume}
                  aria-label="退出时恢复音量"
                  onClick={() => patch({ restoreVolume: !draft.restoreVolume })}
                  className={`relative h-6 w-11 shrink-0 rounded-full border-2 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus:border-accent ${draft.restoreVolume ? 'border-accent bg-accent' : 'border-line bg-surface'}`}
                >
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${draft.restoreVolume ? 'left-[22px] bg-accent-ink' : 'left-0.5 bg-muted'}`} />
                </button>
              </div>
            </div>

            <div className="rounded-tile bg-surface2 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">Scene 2.0 · 高级触发</p>
                <span className="text-sm text-subtle">时间窗与电源为附加条件</span>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-3 rounded-tile bg-surface px-3 py-2">
                  <span>
                    <span className="block text-sm font-semibold">仅全屏时触发</span>
                    <span className="block text-sm text-subtle">目标应用全屏时进入；退出全屏自动离开</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.fullscreenOnly}
                    aria-label="仅全屏时触发"
                    onClick={() => patch({ fullscreenOnly: !draft.fullscreenOnly })}
                    className={`relative h-6 w-11 shrink-0 rounded-full border-2 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus:border-accent ${draft.fullscreenOnly ? 'border-accent bg-accent' : 'border-line bg-surface'}`}
                  >
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${draft.fullscreenOnly ? 'left-[22px] bg-accent-ink' : 'left-0.5 bg-muted'}`} />
                  </button>
                </div>
                <label className="block text-sm text-subtle">
                  电源条件
                  <select
                    value={draft.power}
                    onChange={(event) => patch({ power: event.target.value as SceneDraft['power'] })}
                    className={`${FIELD} mt-1 w-full`}
                  >
                    <option value="">任意电源</option>
                    <option value="ac">仅接通电源</option>
                    <option value="battery">仅电池</option>
                  </select>
                </label>
                <label className="block text-sm text-subtle">
                  时间窗开始
                  <input
                    type="time"
                    value={draft.timeStart}
                    onChange={(event) => patch({ timeStart: event.target.value })}
                    className={`${FIELD} mt-1 w-full font-mono ${windowIncomplete ? 'border-warn' : ''}`}
                  />
                </label>
                <label className="block text-sm text-subtle">
                  时间窗结束
                  <input
                    type="time"
                    value={draft.timeEnd}
                    onChange={(event) => patch({ timeEnd: event.target.value })}
                    className={`${FIELD} mt-1 w-full font-mono ${windowIncomplete ? 'border-warn' : ''}`}
                  />
                </label>
                <p className={`text-sm sm:col-span-2 ${windowIncomplete ? 'text-warn' : 'text-subtle'}`}>
                  {windowIncomplete ? '时间窗需要同时填写开始与结束，否则不会生效。' : '两端同时填写才生效；跨夜可设 22:00–06:00。'}
                </p>
              </div>
            </div>

            <div>
              <p className="eyebrow mb-1.5">图标</p>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
                {ICONS.map((icon) => {
                  const selected = draft.icon === icon.name;
                  return (
                    <button
                      key={icon.name}
                      type="button"
                      onClick={() => patch({ icon: icon.name })}
                      aria-label={`图标 ${icon.label}`}
                      aria-pressed={selected}
                      className={`flex h-9 items-center justify-center rounded-tile border outline-none transition-colors focus:border-accent ${selected ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface2 text-muted hover:text-ink'}`}
                    >
                      <icon.glyph size={16} strokeWidth={1.8} />
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <p className="eyebrow">强调色</p>
                <span className="font-mono text-sm text-subtle">{draft.accent}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                {ACCENTS.map((color) => {
                  const selected = draft.accent.toLowerCase() === color.toLowerCase();
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => patch({ accent: color })}
                      aria-label={`强调色 ${color}`}
                      aria-pressed={selected}
                      style={{ background: color }}
                      className={`flex h-8 w-8 items-center justify-center rounded-tile border-2 outline-none transition-colors focus:border-accent ${selected ? 'border-ink' : 'border-transparent hover:border-line'}`}
                    >
                      {selected && <Check size={14} strokeWidth={3} className="text-[#0E100F]" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">触发进程</p>
                <span className="font-mono text-sm text-subtle">{draft.processes.length} 个 · 自动转小写并补 .exe</span>
              </div>
              <div className="mt-1.5 flex min-h-[28px] flex-wrap items-center gap-1.5">
                {draft.processes.length === 0 && (
                  <span className="rounded bg-surface2 px-1.5 py-1 font-mono text-sm text-subtle">尚未添加触发进程</span>
                )}
                {draft.processes.map((process) => (
                  <span key={process} className="flex items-center gap-1 rounded bg-surface2 py-1 pl-1.5 pr-1 font-mono text-sm text-muted">
                    {process}
                    <button
                      type="button"
                      onClick={() => removeProcess(process)}
                      aria-label={`移除触发进程 ${process}`}
                      className="rounded-sm p-0.5 text-subtle outline-none hover:text-danger focus:border-accent"
                    >
                      <X size={9} />
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-1.5">
                <input
                  value={trigger}
                  onChange={(event) => setTrigger(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addProcess(trigger);
                    }
                  }}
                  placeholder="输入进程名，例如 game.exe"
                  aria-label="触发进程名"
                  className={`${FIELD} min-w-0 flex-1`}
                />
                <button
                  type="button"
                  onClick={() => addProcess(trigger)}
                  className="flex shrink-0 items-center gap-1 rounded-tile bg-accent px-3 py-1.5 text-sm font-bold text-accent-ink outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <Plus size={12} /> 添加
                </button>
              </div>
              <select
                value=""
                onChange={(event) => addProcess(event.target.value)}
                aria-label="从运行中进程添加"
                className={`${FIELD} mt-1.5 w-full text-muted`}
              >
                <option value="">
                  {runnersState === 'loading' ? '正在读取运行中进程…' : runnersState === 'error' ? '无法读取运行中进程' : '从运行中进程添加'}
                </option>
                {runners.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">动作序列</p>
                <button
                  type="button"
                  onClick={addAction}
                  className="flex items-center gap-1 rounded-tile bg-surface2 px-2 py-1 text-sm font-semibold text-muted outline-none hover:text-ink focus:border-accent"
                >
                  <Plus size={11} /> 添加动作
                </button>
              </div>
              <div className="mt-1.5 flex flex-col gap-1.5">
                {draft.actions.length === 0 && (
                  <p className="rounded-tile border border-dashed border-line px-3 py-3 text-center text-sm text-subtle">
                    还没有动作 · 场景激活后按顺序执行
                  </p>
                )}
                {draft.actions.map((action, index) => (
                  <div key={index} className="flex items-center gap-2 rounded-tile bg-surface2 p-2">
                    <span className="w-4 shrink-0 font-mono text-sm text-subtle">{String(index + 1).padStart(2, '0')}</span>
                    <select
                      value={action.type}
                      onChange={(event) => updateAction(index, defaultAction(event.target.value as SceneActionType))}
                      aria-label={`第 ${index + 1} 步动作类型`}
                      className={`${FIELD} w-24 shrink-0`}
                    >
                      {ACTION_TYPES.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>

                    <div className="min-w-0 flex-1">
                      {action.type === 'navigate' && (
                        <select
                          value={action.target || 'home'}
                          onChange={(event) => updateAction(index, { ...action, target: event.target.value })}
                          aria-label={`第 ${index + 1} 步目标页面`}
                          className={`${FIELD} w-full`}
                        >
                          {NAV_TARGETS.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      )}
                      {action.type === 'toast' && (
                        <input
                          value={action.message}
                          onChange={(event) => updateAction(index, { ...action, message: event.target.value })}
                          placeholder="提示文案，例如 欢迎回来"
                          aria-label={`第 ${index + 1} 步提示文案`}
                          className={`${FIELD} w-full`}
                        />
                      )}
                      {action.type === 'volume' && (
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={action.value ?? 50}
                            onChange={(event) => updateAction(index, { ...action, value: Number(event.target.value) })}
                            aria-label={`第 ${index + 1} 步音量滑块`}
                            className="range min-w-0 flex-1"
                          />
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={action.value ?? 50}
                            onChange={(event) => updateAction(index, { ...action, value: Math.min(100, Math.max(0, Number(event.target.value) || 0)) })}
                            aria-label={`第 ${index + 1} 步音量`}
                            className={`${FIELD} w-16 shrink-0 text-center font-mono`}
                          />
                        </div>
                      )}
                      {action.type === 'brightness' && (
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={action.value ?? 80}
                            onChange={(event) => updateAction(index, { ...action, value: Number(event.target.value) })}
                            aria-label={`第 ${index + 1} 步亮度滑块`}
                            className="range min-w-0 flex-1"
                          />
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={action.value ?? 80}
                            onChange={(event) => updateAction(index, { ...action, value: Math.min(100, Math.max(0, Number(event.target.value) || 0)) })}
                            aria-label={`第 ${index + 1} 步亮度`}
                            className={`${FIELD} w-16 shrink-0 text-center font-mono`}
                          />
                        </div>
                      )}
                      {action.type === 'media' && (
                        <select
                          value={action.target || 'playpause'}
                          onChange={(event) => updateAction(index, { ...action, target: event.target.value })}
                          aria-label={`第 ${index + 1} 步媒体操作`}
                          className={`${FIELD} w-full`}
                        >
                          {MEDIA_TARGETS.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => removeAction(index)}
                      aria-label={`移除第 ${index + 1} 步动作`}
                      className="shrink-0 rounded-sm p-1 text-subtle outline-none hover:text-danger focus:border-accent"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 md:px-5">
          {scene && (
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-tile bg-surface2 px-3 py-2 text-sm font-bold text-danger outline-none transition-colors hover:bg-danger hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            >
              <Trash2 size={12} /> 删除场景
            </button>
          )}
          <span className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-tile border border-transparent bg-surface2 px-3.5 py-2 text-sm font-semibold text-muted outline-none transition-colors hover:text-ink focus:border-accent"
            >
              取消
            </button>
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="rounded-tile bg-accent px-4 py-2 text-sm font-bold text-accent-ink outline-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:bg-surface2 disabled:text-subtle"
            >
              {busy ? '保存中…' : scene ? '保存修改' : '创建场景'}
            </button>
          </span>
        </footer>
      </div>
    </div>
  );
}