import { useEffect, useState } from 'react';
import { History, RefreshCw, X } from 'lucide-react';
import { api } from '../lib/api';
import { clockParts } from '../lib/format';
import { sceneReasonLabel } from '../lib/scenes';
import type { SceneHistoryEntry } from '../lib/types';

interface Props {
  open: boolean;
  refreshKey: number;
  onClose: () => void;
}

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

export function SceneHistoryDrawer({ open, refreshKey, onClose }: Props) {
  const [entries, setEntries] = useState<SceneHistoryEntry[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const load = async () => {
      try {
        const list = await api.sceneHistory();
        if (!alive) return;
        setEntries(list);
        setState('ready');
      } catch {
        if (alive) setState('error');
      }
    };
    setState((current) => (current === 'ready' ? current : 'loading'));
    void load();
    const timer = window.setInterval(load, 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [open, refreshKey, tick]);

  if (!open) return null;

  return (
    <div
      id="scene-history"
      role="region"
      aria-label="场景触发记录"
      className="absolute inset-0 z-30 flex flex-col justify-end"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="absolute inset-0" onPointerDown={onClose} aria-hidden="true" />

      <section className="relative z-10 flex max-h-[68%] flex-col overflow-hidden rounded-t-card border-t border-line bg-surface md:mx-auto md:mb-4 md:w-[640px] md:rounded-card md:border">
        <header className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2.5">
          <History size={14} className="shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-bold leading-tight">触发记录</h2>
            <p className="font-mono text-[10px] tracking-[0.08em] text-subtle">最近 100 条 · 每 5 秒刷新</p>
          </div>
          <button
            type="button"
            onClick={() => setTick((value) => value + 1)}
            aria-label="刷新触发记录"
            className="flex h-8 w-8 items-center justify-center rounded-tile text-subtle outline-none transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <RefreshCw size={14} />
          </button>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="关闭触发记录"
            className="flex h-8 w-8 items-center justify-center rounded-tile text-subtle outline-none transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <X size={15} />
          </button>
        </header>

        <div className="hide-scroll min-h-0 flex-1 overflow-y-auto px-4">
          {state === 'loading' && (
            <p className="py-8 text-center text-sm text-subtle">正在读取触发记录…</p>
          )}
          {state === 'error' && (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <p className="text-sm text-danger">触发记录读取失败</p>
              <button
                type="button"
                onClick={() => setTick((value) => value + 1)}
                className="rounded-tile bg-surface2 px-3 py-1.5 text-sm font-semibold text-muted outline-none hover:text-ink focus:border-accent"
              >
                重试
              </button>
            </div>
          )}
          {state === 'ready' && entries.length === 0 && (
            <p className="py-8 text-center text-sm text-subtle">还没有触发记录 · 场景进入或退出后会出现在这里</p>
          )}
          {state === 'ready' && entries.length > 0 && (
            <ul className="flex flex-col">
              {entries.map((entry, index) => {
                const time = clockParts(new Date(entry.ts));
                const enter = entry.kind === 'enter';
                return (
                  <li key={`${entry.ts}-${entry.sceneId}-${index}`} className="flex items-start gap-2.5 border-b border-line py-2.5 last:border-0">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${enter ? 'bg-ok' : 'bg-subtle'}`} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] tabular text-subtle">{time.hh}:{time.mm}:{time.ss}</span>
                        <span className={`text-sm font-semibold ${enter ? 'text-ink' : 'text-muted'}`}>
                          {enter ? '进入' : '离开'} · {entry.name}
                        </span>
                        {entry.manual && <span className="rounded bg-surface2 px-1 py-0.5 font-mono text-[10px] text-subtle">手动</span>}
                      </div>
                      <p className="mt-0.5 text-sm text-subtle">{sceneReasonLabel(entry.reason)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
