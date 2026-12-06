import { useEffect, useState } from 'react';
import { Cpu, HardDrive, MemoryStick, RefreshCw, ShieldAlert, Trash2, Wifi } from 'lucide-react';
import { Sparkline } from '../components/Sparkline';
import { ProcessIcon } from '../components/ProcessIcon';
import { useHistory } from '../lib/useHistory';
import { useApp } from '../store';
import { api } from '../lib/api';
import { bytesPerSecond, pct } from '../lib/format';
import type { ProcGroup } from '../lib/types';

function useProcesses(sort: 'cpu' | 'ram') {
  const [rows, setRows] = useState<ProcGroup[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = () => setTick((value) => value + 1);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const result = await api.processes(20, sort);
        if (!alive) return;
        setRows(result.processes);
        setTotal(result.total);
        setError(null);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void load();
    const timer = window.setInterval(load, 3000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [sort, tick]);

  return { rows, total, error, refresh };
}

export function MonitorScene() {
  const state = useApp((s) => s.state);
  const toast = useApp((s) => s.toast);
  const [sort, setSort] = useState<'cpu' | 'ram'>('cpu');
  const { rows, total, error, refresh } = useProcesses(sort);

  const cpuHistory = useHistory(state?.cpu ?? 0);
  const ramHistory = useHistory(state ? pct(state.ramUsedGb, state.ramTotalGb) : 0);
  const downHistory = useHistory(state?.netDownBps ?? 0);
  const upHistory = useHistory(state?.netUpBps ?? 0);

  const kill = async (name: string) => {
    if (!state?.allowProcessKill) {
      toast('进程结束已关闭 · 到工作台开启', 'danger');
      return;
    }
    if (!window.confirm(`结束 ${name} 的全部进程？`)) return;
    try {
      await api.kill(name);
      toast(`已结束 ${name}`, 'ok');
      refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const clearMemory = async () => {
    try {
      // The agent reports the freed amount through its notice event.
      await api.quick('clearmemory');
    } catch (err) {
      toast(`清理内存失败：${err instanceof Error ? err.message : String(err)}`, 'danger');
    }
  };

  const ramPct = state ? pct(state.ramUsedGb, state.ramTotalGb) : 0;

  return (
    <div className="monitor-layout flex min-h-0 flex-1 flex-col gap-3">
      <div className="monitor-metrics grid min-h-0 grid-cols-2 gap-2 md:grid-cols-2 xl:grid-cols-4">
        <section className="monitor-metric card border-t-4 p-3" style={{ borderTopColor: 'var(--accent)' }}>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sm font-bold tracking-[0.12em] text-subtle"><Cpu size={12} /> CPU</span>
            <span className="rounded-tile bg-accent px-2 py-0.5 font-mono text-sm font-bold text-accent-ink">
              {state ? `${Math.round(state.cpu)}%` : '—'}
            </span>
          </div>
          <p className="mt-2 truncate font-display text-2xl font-bold leading-none">{state?.cpuName.split(' ').slice(0, 2).join(' ')}</p>
          <div className="mt-3">
            <Sparkline values={cpuHistory} max={100} width={240} height={40} color="var(--accent)" fill={false} />
          </div>
        </section>

        <section className="monitor-metric card border-t-4 p-3" style={{ borderTopColor: 'var(--accent2)' }}>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sm font-bold tracking-[0.12em] text-subtle"><MemoryStick size={12} /> RAM</span>
            <span className="rounded-tile bg-accent2 px-2 py-0.5 font-mono text-sm font-bold text-[#0E100F]">{ramPct}%</span>
          </div>
          <p className="mt-2 font-display text-2xl font-bold leading-none tabular">{state ? `${state.ramUsedGb.toFixed(1)} GB` : '—'}</p>
          <div className="mt-3 h-2 overflow-hidden rounded-sm bg-surface2">
            <div className="h-full bg-accent2 transition-[width] duration-500" style={{ width: `${ramPct}%` }} />
          </div>
          <div className="mt-2">
            <Sparkline values={ramHistory} max={100} width={240} height={26} color="var(--accent2)" fill={false} />
          </div>
        </section>

        <section className="monitor-metric card border-t-4 p-3" style={{ borderTopColor: 'var(--accent3)' }}>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sm font-bold tracking-[0.12em] text-subtle"><Wifi size={12} /> NETWORK</span>
            <span className="rounded-tile bg-accent3 px-2 py-0.5 font-mono text-sm font-bold text-[#0E100F]">LIVE</span>
          </div>
          <p className="mt-2 font-mono text-xl font-semibold leading-none tabular">
            ↓ {state ? bytesPerSecond(state.netDownBps) : '—'}
          </p>
          <p className="mt-1.5 font-mono text-sm text-muted">↑ {state ? bytesPerSecond(state.netUpBps) : '—'}</p>
          <div className="mt-2 flex gap-2">
            <Sparkline values={downHistory} width={112} height={30} color="var(--accent3)" fill={false} />
            <Sparkline values={upHistory} width={112} height={30} color="var(--accent2)" fill={false} />
          </div>
        </section>

        <section className="monitor-metric card border-t-4 p-3" style={{ borderTopColor: 'var(--warn)' }}>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sm font-bold tracking-[0.12em] text-subtle"><HardDrive size={12} /> DISKS</span>
            <span className="rounded-tile bg-surface2 px-2 py-0.5 font-mono text-sm font-bold text-warn">{state?.disks.length ?? 0}</span>
          </div>
          <div className="mt-2 flex flex-col gap-2">
            {(state?.disks ?? []).slice(0, 3).map((disk) => (
              <div key={disk.name}>
                <div className="flex justify-between font-mono text-sm text-muted">
                  <span>{disk.name}</span>
                  <span className="text-ink">{pct(disk.usedGb, disk.totalGb)}%</span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-sm bg-surface2">
                  <div className="h-full bg-warn" style={{ width: `${pct(disk.usedGb, disk.totalGb)}%` }} />
                </div>
              </div>
            ))}
            {!state?.disks.length && <p className="text-sm text-subtle">暂无磁盘数据</p>}
          </div>
        </section>
      </div>

      <section className="monitor-processes card flex min-h-0 flex-1 flex-col p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-bold">活跃进程</h2>
            <span className="rounded-tile bg-surface2 px-2 py-0.5 font-mono text-sm text-muted">{total}</span>
            <button
              type="button"
              onClick={clearMemory}
              title="清理内存（需要管理员授权）"
              className="rounded-tile bg-surface2 px-2.5 py-1 text-sm font-bold text-muted transition-colors hover:bg-accent hover:text-accent-ink"
            >
              Clear
            </button>
            {error && <span className="text-sm text-danger">{error}</span>}
          </div>
          <div className="flex items-center gap-1.5">
            {(['cpu', 'ram'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setSort(key)}
                className={`rounded-tile px-3 py-1 text-sm font-bold ${sort === key ? 'bg-accent text-accent-ink' : 'bg-surface2 text-muted'}`}
              >
                {key.toUpperCase()} ↓
              </button>
            ))}
            <button type="button" onClick={refresh} aria-label="立即刷新进程" className="tile flex h-7 w-7 items-center justify-center text-subtle hover:text-ink">
              <RefreshCw size={12} />
            </button>
          </div>
        </div>

        <div className="monitor-list flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
          {rows.length === 0 && <p className="py-8 text-center text-sm text-subtle">等待进程数据…</p>}
          {rows.slice(0, 7).map((row) => (
            <div key={row.name} className="flex items-center justify-between gap-2 rounded-tile px-2.5 py-1.5 transition-colors hover:bg-surface2">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <ProcessIcon key={row.name} name={row.name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{row.title}</p>
                  <p className="truncate font-mono text-sm text-subtle">
                    {row.count > 1 ? `×${row.count} · ` : ''}{row.name}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3 font-mono text-sm tabular">
                <div className="w-14 text-right">
                  <span className={row.cpu > 10 ? 'font-bold text-accent' : ''}>{row.cpu.toFixed(1)}%</span>
                  <div className="mt-0.5 h-0.5 w-full rounded-sm bg-line">
                    <div className="h-full bg-accent" style={{ width: `${Math.min(100, row.cpu)}%` }} />
                  </div>
                </div>
                <span className="w-14 text-right text-muted">{row.memMb >= 1024 ? (row.memMb / 1024).toFixed(1) + ' GB' : row.memMb.toFixed(0) + ' MB'}</span>
                {row.locked ? (
                  <span className="flex w-6 justify-center text-subtle" title="系统进程，不可结束"><ShieldAlert size={12} /></span>
                ) : (
                  <button
                    type="button"
                    onClick={() => kill(row.name)}
                    aria-label={`结束 ${row.title}`}
                    className="flex w-6 justify-center text-subtle hover:text-danger"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

    </div>
  );
}