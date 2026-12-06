import { Activity, Boxes, Cpu, Layers, Palette, Puzzle, Wifi, WifiOff } from 'lucide-react';
import type { PageId } from '../lib/types';
import { useApp, PAGE_ORDER } from '../store';
import { cycleTheme } from '../input/actions';
import { THEME_LABELS } from '../lib/themes';

const ICONS: Partial<Record<PageId, typeof Activity>> = {
  home: Activity,
  monitor: Cpu,
  scenes: Boxes,
  studio: Layers,
};

const LABELS: Partial<Record<PageId, string>> = {
  home: '呼吸主控',
  monitor: '监控进程',
  scenes: '场景盒子',
  studio: '工作台',
};

interface Props {
  extensionOpen: boolean;
  onOpenExtension: () => void;
}

export function Rail({ extensionOpen, onOpenExtension }: Props) {
  const page = useApp((s) => s.page);
  const theme = useApp((s) => s.theme);
  const setPage = useApp((s) => s.setPage);
  const connected = useApp((s) => s.connected);
  const activeScene = useApp((s) => s.activeScene);

  return (
    <aside aria-label="主导航" className="app-rail z-20 flex w-12 shrink-0 flex-col items-center justify-between border-l border-line bg-surface py-3">
      <div className="flex flex-col items-center gap-2">
        {PAGE_ORDER.map((id) => {
          const Icon = ICONS[id];
          if (!Icon) return null;
          const active = page === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setPage(id)}
              title={LABELS[id] ?? id}
              aria-label={LABELS[id] ?? id}
              aria-current={active ? 'page' : undefined}
              className={`relative flex h-10 w-10 items-center justify-center rounded-tile transition-colors ${
                active ? 'bg-accent text-accent-ink' : 'text-subtle hover:bg-surface2 hover:text-ink'
              }`}
            >
              <Icon size={20} strokeWidth={2} />
              {id === 'scenes' && activeScene && (
                <span className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${active ? 'bg-accent-ink' : 'bg-ok'}`} />
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenExtension}
          aria-label="扩展组件"
          aria-pressed={extensionOpen}
          className={`flex h-10 w-10 items-center justify-center rounded-tile transition-colors ${
            extensionOpen ? 'bg-accent text-accent-ink' : 'text-subtle hover:bg-surface2 hover:text-ink'
          }`}
        >
          <Puzzle size={20} strokeWidth={2} />
        </button>
      </div>

      <div className="flex flex-col items-center gap-2.5">
        <button
          type="button"
          onClick={() => cycleTheme()}
          title={`切换主题 · ${THEME_LABELS[theme]}`}
          aria-label="切换主题"
          className="flex h-11 w-11 items-center justify-center rounded-tile text-subtle transition-colors hover:bg-surface2 hover:text-ink"
        >
          <Palette size={18} strokeWidth={2} />
        </button>
        <span title={connected ? '实时连接' : '离线'} className={connected ? 'text-ok' : 'text-danger'}>
          {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
        </span>
      </div>
    </aside>
  );
}