import { useEffect, useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Icon } from './Icon';
import { api } from '../lib/api';
import { useApp } from '../store';
import { useDampedPager } from '../lib/useDampedPager';
import type { QuickAction } from '../lib/types';

const DEFAULT_IDS = ['mute', 'screenshot', 'terminal', 'explorer', 'browser', 'calculator', 'notepad', 'clearmemory'];
const STORAGE_KEY = 'auradeck.quick.v1';
const PAGE_SIZE = 4;
const QUICK_GAP = 12;
const LABEL_OVERRIDE: Record<string, string> = {
  mute: '一键静音',
  screenshot: '屏幕截屏',
  terminal: '打开终端',
  explorer: '文件管理器',
  browser: '浏览器',
  calculator: '计算器',
  notepad: '记事本',
  clearmemory: '清理内存',
};
const TONES = [
  'bg-accent text-accent-ink',
  'bg-accent2 text-[#0E100F]',
  'bg-accent3 text-[#0E100F]',
  'bg-ink text-bg',
];

const FALLBACK: QuickAction[] = [
  { id: 'mute', label: '静音切换', icon: 'volume-x', description: '切换系统主音量静音' },
  { id: 'screenshot', label: '区域截图', icon: 'scan', description: '打开 Windows 截图工具' },
  { id: 'terminal', label: '终端', icon: 'terminal', description: '打开 Windows Terminal 或 PowerShell' },
  { id: 'explorer', label: '文件管理器', icon: 'folder', description: '打开文件资源管理器' },
  { id: 'browser', label: '浏览器', icon: 'globe', description: '打开 Edge 或默认浏览器' },
  { id: 'calculator', label: '计算器', icon: 'calculator', description: '打开计算器' },
  { id: 'notepad', label: '记事本', icon: 'file-text', description: '打开记事本' },
  { id: 'lock', label: '锁定', icon: 'lock', description: '立即锁定工作站' },
  { id: 'taskmanager', label: '任务管理器', icon: 'activity', description: '打开任务管理器' },
  { id: 'settings', label: '设置', icon: 'settings', description: '打开 Windows 设置' },
  { id: 'downloads', label: '下载', icon: 'download', description: '打开 Downloads' },
  { id: 'clearmemory', label: '清理内存', icon: 'memory-stick', description: '清空备用列表与已修改页，回收可用内存' },
];

function loadIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) return parsed;
    }
  } catch { /* fall through */ }
  return DEFAULT_IDS;
}

const fullLabel = (item: QuickAction) => LABEL_OVERRIDE[item.id] ?? item.label;

interface TileProps {
  label: string;
  icon: React.ReactNode;
  tone: string;
  dashed?: boolean;
  onClick: () => void;
}

function QuickTile({ label, icon, tone, dashed = false, onClick }: TileProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={`quick-card flex min-h-0 items-center gap-3 rounded-card border p-2.5 text-left transition-colors ${
        dashed
          ? 'border-dashed border-line bg-surface text-subtle hover:border-accent hover:text-ink'
          : 'border-line bg-surface2 hover:border-ink'
      }`}
    >
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-tile ${tone}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{label}</span>
      </span>
    </button>
  );
}

export function QuickActionsPanel() {
  const toast = useApp((s) => s.toast);
  const [ids, setIds] = useState<string[]>(loadIds);
  const [catalog, setCatalog] = useState<QuickAction[]>(FALLBACK);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    api.quickActions()
      .then((list) => {
        if (!Array.isArray(list) || list.length === 0) return;
        const merged = [...list];
        for (const item of FALLBACK) if (!merged.some((entry) => entry.id === item.id)) merged.push(item);
        setCatalog(merged);
      })
      .catch(() => { /* fallback catalog stays */ });
  }, []);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ids)); } catch { /* private mode */ }
  }, [ids]);

  const items = useMemo(
    () => ids
      .map((id) => catalog.find((item) => item.id === id))
      .filter((item): item is QuickAction => Boolean(item)),
    [ids, catalog],
  );

  const pages = useMemo(() => {
    const tiles: (QuickAction | null)[] = [...items, null];
    const chunks: (QuickAction | null)[][] = [];
    for (let i = 0; i < tiles.length; i += PAGE_SIZE) chunks.push(tiles.slice(i, i + PAGE_SIZE));
    return chunks;
  }, [items]);

  useEffect(() => {
    setPage((current) => Math.min(current, Math.max(0, pages.length - 1)));
  }, [pages.length]);

  const pager = useDampedPager({
    count: pages.length,
    index: Math.min(page, Math.max(0, pages.length - 1)),
    onIndexChange: setPage,
    axis: 'x',
    gap: QUICK_GAP,
  });

  const run = async (item: QuickAction) => {
    try {
      await api.quick(item.id);
      // The memory cleanup reports its result through the agent's notice event.
      if (item.id !== 'clearmemory') toast(`已触发 · ${fullLabel(item)}`, 'ok');
    } catch (error) {
      toast(`${fullLabel(item)} 失败：${error instanceof Error ? error.message : error}`, 'danger');
    }
  };

  const toggle = (id: string) => {
    setIds((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]);
  };

  return (
    <section className="quick-actions card flex min-h-0 min-w-0 flex-col p-3">
      <div
        ref={pager.containerRef}
        data-pager
        tabIndex={0}
        aria-label="快捷按键"
        className="quick-pager relative min-h-0 flex-1 overflow-hidden outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onPointerDown={pager.onPointerDown}
        onWheel={pager.onWheel}
        onClickCapture={pager.onClickCapture}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          event.stopPropagation();
          setPage((current) => event.key === 'ArrowRight'
            ? Math.min(pages.length - 1, current + 1)
            : Math.max(0, current - 1));
        }}
      >
        <div ref={pager.trackRef} className="quick-track flex h-full min-h-0" style={{ gap: QUICK_GAP }}>
          {pages.map((tiles, pageIndex) => (
            <div
              key={pageIndex}
              className={`quick-page grid h-full min-h-0 w-full shrink-0 grid-cols-2 grid-rows-2 gap-2${pageIndex === page ? ' is-active' : ''}`}
              aria-hidden={pageIndex !== page}
            >
              {tiles.map((item, index) => item ? (
                <QuickTile
                  key={item.id}
                  label={fullLabel(item)}
                  onClick={() => run(item)}
                  tone={TONES[(pageIndex * PAGE_SIZE + index) % TONES.length]}
                  icon={<Icon name={item.icon} size={24} />}
                />
              ) : (
                <QuickTile
                  key="add"
                  label="添加快捷方式"
                  onClick={() => setOpen(true)}
                  tone="bg-surface2"
                  dashed
                  icon={<Plus size={24} />}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-2 flex justify-center gap-1">
        {pages.map((_, index) => (
          <button
            key={index}
            type="button"
            aria-label={`第 ${index + 1} 页快捷按键`}
            onClick={() => setPage(index)}
            className={`h-1.5 rounded-full transition-all ${index === page ? 'w-5 bg-accent' : 'w-1.5 bg-line'}`}
          />
        ))}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-4">
          <div className="card flex max-h-[78vh] w-full max-w-[620px] flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h3 className="font-display text-base font-bold">添加快捷方式</h3>
                <p className="text-[11px] text-subtle">动作由 Agent 在本机执行，只接受固定白名单</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="关闭快捷方式面板" className="tile flex h-8 w-8 items-center justify-center text-subtle hover:text-ink">
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 overflow-y-auto p-4 sm:grid-cols-2">
              {catalog.map((item) => {
                const added = ids.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggle(item.id)}
                    className={`flex items-center gap-2.5 rounded-tile border p-2.5 text-left transition-colors ${added ? 'border-accent bg-surface2' : 'border-line bg-surface hover:border-ink'}`}
                  >
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-tile ${added ? 'bg-accent text-accent-ink' : 'bg-surface2 text-muted'}`}>
                      <Icon name={item.icon} size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{fullLabel(item)}</span>
                      <span className="block truncate text-[10px] text-subtle">{item.description}</span>
                    </span>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] ${added ? 'bg-accent text-accent-ink' : 'bg-surface2 text-subtle'}`}>
                      {added ? '已添加' : '添加'}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="border-t border-line px-4 py-2 text-right">
              <button type="button" onClick={() => setOpen(false)} className="rounded-tile bg-accent px-4 py-1.5 text-xs font-bold text-accent-ink">
                完成
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
