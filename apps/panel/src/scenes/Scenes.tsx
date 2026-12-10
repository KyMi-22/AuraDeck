import { useState } from 'react';
import { ArrowRight, BatteryCharging, Clock3, History, Maximize, PencilLine, Plus, Power, Sparkles } from 'lucide-react';
import { useApp } from '../store';
import { api } from '../lib/api';
import type { SceneInfo } from '../lib/types';
import { timeWindowIncomplete, timeWindowLabel } from '../lib/scenes';
import { SceneEditor, SceneGlyph, describeAction } from './SceneEditor';
import { SceneHistoryDrawer } from './SceneHistoryDrawer';

export function ScenesScene() {
  const scenes = useApp((s) => s.scenes);
  const activeScene = useApp((s) => s.activeScene);
  const toast = useApp((s) => s.toast);
  const setActiveScene = useApp((s) => s.setActiveScene);
  const [editor, setEditor] = useState<{ scene: SceneInfo | null } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTick, setHistoryTick] = useState(0);

  const activate = async (scene: SceneInfo) => {
    try {
      await api.activate(scene.id);
      setActiveScene(scene.id);
      setHistoryTick((value) => value + 1);
      toast(`${scene.name} 已激活`, 'ok');
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'danger');
    }
  };

  const leave = async () => {
    try {
      await api.leave();
      setActiveScene(null);
      setHistoryTick((value) => value + 1);
      toast('已退出场景', 'ok');
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'danger');
    }
  };

  return (
    <div className="scenes-layout relative flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex shrink-0 items-center gap-2">
        {activeScene && (
          <button type="button" onClick={leave} className="flex min-w-0 flex-1 items-center justify-center gap-1 rounded-tile bg-danger px-3 py-1.5 text-sm font-bold text-white">
            <Power size={11} /> 退出当前场景
          </button>
        )}
        <button
          type="button"
          onClick={() => setHistoryOpen((value) => !value)}
          aria-expanded={historyOpen}
          aria-controls="scene-history"
          className={`flex shrink-0 items-center gap-1 rounded-tile border border-line bg-surface2 px-2.5 py-1.5 text-sm font-semibold outline-none transition-colors focus:border-accent ${activeScene ? '' : 'ml-auto'} ${historyOpen ? 'text-ink' : 'text-muted hover:text-ink'}`}
        >
          <History size={12} /> 触发记录
        </button>
      </div>

      <div className="scenes-cards grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-2.5">
        {scenes.length === 0 && (
          <div className="col-span-full flex flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line bg-surface py-16 text-subtle">
            <Sparkles size={22} />
            <p className="text-sm">还没有场景 · 点击下方「新建场景」配置第一个触发器</p>
          </div>
        )}
        {scenes.map((scene) => {
          const active = scene.id === activeScene;
          const windowLabel = timeWindowLabel(scene.timeStart, scene.timeEnd);
          const windowBroken = timeWindowIncomplete(scene.timeStart, scene.timeEnd);
          return (
            <article
              key={scene.id}
              className={`scene-card relative flex min-h-0 flex-col justify-between overflow-hidden rounded-card border bg-surface p-3 ${active ? 'border-2' : 'border-line'}`}
              style={active ? { borderColor: scene.accent } : undefined}
            >
              <div className="relative flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="scene-card__icon flex h-11 w-11 shrink-0 items-center justify-center rounded-card font-bold"
                    style={{ background: scene.accent, color: '#0E100F' }}
                  >
                    <SceneGlyph name={scene.icon} size={20} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-lg font-bold">{scene.name}</h2>
                    <p className="scene-card__id truncate font-mono text-sm text-subtle">{scene.id}</p>
                  </div>
                </div>
                <span className={`scene-card__badge shrink-0 whitespace-nowrap rounded-tile px-2 py-1 text-sm font-bold ${scene.enabled ? 'bg-accent text-accent-ink' : 'bg-surface2 text-subtle'}`}>
                  {scene.enabled ? '自动触发' : '已停用'}
                </span>
              </div>

              <div className="relative mt-4">
                <p className="eyebrow mb-1.5">Triggers</p>
                <div className="flex flex-wrap gap-1.5">
                  {scene.processes.map((process) => (
                    <span key={process} className="scene-card__chip rounded bg-surface2 px-1.5 py-1 font-mono text-sm text-muted">
                      {process}
                    </span>
                  ))}
                </div>
              </div>

              {(scene.fullscreenOnly || windowLabel || windowBroken || scene.power) && (
                <div className="relative mt-2 flex flex-wrap gap-1.5">
                  {scene.fullscreenOnly && (
                    <span className="flex items-center gap-1 rounded bg-accent/15 px-1.5 py-1 font-mono text-sm text-accent"><Maximize size={11} /> 全屏</span>
                  )}
                  {windowLabel && (
                    <span className="flex items-center gap-1 rounded bg-surface2 px-1.5 py-1 font-mono text-sm text-muted"><Clock3 size={11} /> {windowLabel}</span>
                  )}
                  {windowBroken && (
                    <span className="flex items-center gap-1 rounded bg-surface2 px-1.5 py-1 font-mono text-sm text-warn"><Clock3 size={11} /> 时间窗不完整</span>
                  )}
                  {scene.power && (
                    <span className="flex items-center gap-1 rounded bg-surface2 px-1.5 py-1 font-mono text-sm text-muted">
                      <BatteryCharging size={11} /> {scene.power === 'ac' ? '接通电源' : '电池'}
                    </span>
                  )}
                </div>
              )}

              <div className="relative mt-3">
                <p className="eyebrow mb-1.5">Actions</p>
                <div className="flex flex-col gap-1">
                  {scene.actions.length === 0 && <span className="text-sm text-subtle">无动作</span>}
                  {scene.actions.map((action, step) => (
                    <div key={`${action.type}-${step}`} className="scene-card__action flex items-center gap-2 rounded-tile bg-surface2 px-2.5 py-1.5 text-sm text-muted">
                      <span className="font-mono text-sm text-subtle">{String(step + 1).padStart(2, '0')}</span>
                      <span className="truncate">{describeAction(action)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="scene-card__foot relative mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
                <span className="font-mono text-sm text-subtle">冷却 {scene.cooldownSec}s</span>
                <div className="flex items-center gap-1.5">
                  {active ? (
                    <span className="flex items-center gap-1 text-sm font-bold" style={{ color: scene.accent }}>
                      场景进行中 <ArrowRight size={11} />
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => activate(scene)}
                      className="rounded-tile bg-surface2 px-3 py-1.5 text-sm font-semibold text-ink transition-colors hover:bg-accent hover:text-accent-ink"
                    >
                      手动进入
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditor({ scene })}
                    aria-label={`编辑场景 ${scene.name}`}
                    className="flex items-center gap-1 rounded-tile border border-transparent bg-surface2 px-2 py-1.5 text-sm font-semibold text-muted outline-none transition-colors hover:text-ink focus:border-accent"
                  >
                    <PencilLine size={11} /> 编辑
                  </button>
                </div>
              </div>
            </article>
          );
        })}
        <button
          type="button"
          onClick={() => setEditor({ scene: null })}
          aria-label="新建场景"
          className="scene-card group flex min-h-0 flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line bg-surface p-4 text-center outline-none transition-colors hover:border-accent hover:bg-surface2 focus:border-accent"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-card bg-surface2 text-subtle transition-colors group-hover:bg-accent group-hover:text-accent-ink">
            <Plus size={20} />
          </span>
          <span className="font-display text-lg font-bold text-muted transition-colors group-hover:text-ink">新建场景</span>
        </button>
      </div>

      <SceneHistoryDrawer
        open={historyOpen}
        refreshKey={historyTick}
        onClose={() => setHistoryOpen(false)}
      />

      {editor && (
        <SceneEditor
          key={editor.scene?.id ?? 'new'}
          scene={editor.scene}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}