import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { WifiOff, X } from 'lucide-react';
import gsap from 'gsap';
import { SolidDecor } from './components/SolidDecor';
import { Rail } from './components/Rail';
import { Toasts } from './components/Toasts';
import { ExtensionPreview } from './components/ExtensionPreview';
import { HomeScene } from './scenes/Home';

const MonitorScene = lazy(() => import('./scenes/Monitor').then((module) => ({ default: module.MonitorScene })));
const MediaScene = lazy(() => import('./scenes/Media').then((module) => ({ default: module.MediaScene })));
const ScenesScene = lazy(() => import('./scenes/Scenes').then((module) => ({ default: module.ScenesScene })));
const StudioScene = lazy(() => import('./scenes/Studio').then((module) => ({ default: module.StudioScene })));
import { useApp, KNOWN_PAGES } from './store';
import { useConfig, useLiveState, useLyrics, useScenes, useWeather } from './lib/live';
import { PAGER_GAP, useDampedPager } from './lib/useDampedPager';
import { solarDay } from './lib/themes';
import { cycleTheme, togglePlayback } from './input/actions';
import { api } from './lib/api';
import type { ExtensionManifest, PageId } from './lib/types';

const PAGES: Record<PageId, React.ComponentType> = {
  home: HomeScene,
  monitor: MonitorScene,
  media: MediaScene,
  scenes: ScenesScene,
  studio: StudioScene,
};

const PAGER_ORDER: PageId[] = ['home', 'monitor', 'scenes'];

export default function App() {
  const page = useApp((s) => s.page);
  const theme = useApp((s) => s.theme);
  const connected = useApp((s) => s.connected);
  const hasState = useApp((s) => Boolean(s.state));
  const setPage = useApp((s) => s.setPage);
  const [extensionOpen, setExtensionOpen] = useState(false);
  const [railExtension, setRailExtension] = useState<ExtensionManifest | null>(null);
  const lastPagerPage = useRef<PageId>(
    (PAGER_ORDER as string[]).includes(page) ? page : 'home',
  );
  const pagerIndex = (PAGER_ORDER as string[]).includes(page) ? PAGER_ORDER.indexOf(page) : -1;
  const pager = useDampedPager({
    count: PAGER_ORDER.length,
    index: Math.max(0, pagerIndex),
    onIndexChange: (next) => setPage(PAGER_ORDER[next]),
    axis: 'y',
    gap: PAGER_GAP,
    enabled: pagerIndex >= 0,
  });

  useLiveState();
  useWeather();
  useLyrics();
  useScenes();
  useConfig();

  useEffect(() => {
    let alive = true;
    api.extensions()
      .then((list) => {
        // Prefer the local Qoder panel when present, otherwise open the first extension.
        if (alive) setRailExtension(list.find((item) => item.id === 'qoder-monitor') ?? list[0] ?? null);
      })
      .catch(() => { /* extension catalog is optional */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const apply = () => {
      const root = document.documentElement;
      root.dataset.theme = theme;
      root.dataset.mode = theme === 'solar' ? (solarDay() ? 'day' : 'night') : '';
    };
    apply();
    const timer = window.setInterval(apply, 60_000);
    return () => window.clearInterval(timer);
  }, [theme]);

  useEffect(() => {
    const onHash = () => {
      const next = location.hash.slice(1);
      if ((KNOWN_PAGES as string[]).includes(next)) setPage(next as PageId);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [setPage]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.closest('input, textarea, select, iframe') !== null)) return;
      const state = useApp.getState();
      if (extensionOpen) {
        if (event.key === 'Escape') setExtensionOpen(false);
        return;
      }
      if (state.page === 'studio' || state.page === 'media') {
        if (event.key === 'Escape' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          state.setPage(lastPagerPage.current);
        }
        return;
      }
      if (event.key === 'ArrowDown') { event.preventDefault(); state.stepPage(1); }
      if (event.key === 'ArrowUp') { event.preventDefault(); state.stepPage(-1); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); cycleTheme(); }
      if (event.key === 'ArrowRight') { event.preventDefault(); cycleTheme(); }
      if (event.code === 'Space') { event.preventDefault(); void togglePlayback(); }
      if (event.key === 'Escape') state.setPage('home');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [extensionOpen]);

  useEffect(() => {
    if (pagerIndex >= 0) lastPagerPage.current = page;
  }, [page, pagerIndex]);

  // Panels and their main controls enter one after another, overshoot, then settle.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let context: gsap.Context | undefined;
    const frame = requestAnimationFrame(() => {
      const root = (PAGER_ORDER as string[]).includes(page)
        ? pager.containerRef.current?.querySelector(`[data-page="${page}"]`)
        : document.querySelector('.fixed.inset-0');
      if (!root) return;
      const items = root.querySelectorAll('.card, .metric-strip > button, .quick-card, .monitor-list > div, .scene-card');
      if (items.length === 0) return;
      context = gsap.context(() => {
        gsap.fromTo(items,
          { y: 30, scale: 0.92, opacity: 0 },
          {
            y: 0,
            scale: 1,
            opacity: 1,
            duration: 0.8,
            delay: 0.12,
            ease: 'elastic.out(1, 0.55)',
            stagger: { each: 0.06, from: 'start' },
            clearProps: 'transform,opacity',
          });
      }, root);
    });
    return () => {
      cancelAnimationFrame(frame);
      context?.revert();
    };
  }, [page]);

  return (
    <div className="app-shell relative flex h-full flex-col overflow-hidden text-ink">
      <SolidDecor />

      {!connected && (
        <div role="status" className="relative z-30 flex shrink-0 items-center justify-center gap-2 bg-danger px-3 py-1.5 text-[11px] font-semibold text-white">
          <WifiOff size={12} />
          {hasState ? 'Agent 离线 · 正在重连…' : 'Agent 离线 · 运行 scripts/run.ps1'}
        </div>
      )}

      <div className="relative z-10 flex min-h-0 flex-1">
        <main
          aria-label="AuraDeck 面板"
          className="app-main relative flex min-h-0 flex-1 flex-col overflow-hidden py-2 md:py-3"
        >
          <div
            ref={pager.containerRef}
            data-pager
            className="pager relative h-full min-h-0 overflow-hidden"
            onPointerDown={pager.onPointerDown}
            onWheel={pager.onWheel}
            onClickCapture={pager.onClickCapture}
          >
            <div ref={pager.trackRef} className="pager-track flex h-full min-h-0 flex-col" style={{ gap: PAGER_GAP }}>
              {PAGER_ORDER.map((id) => {
                const Page = PAGES[id];
                const active = page === id;
                return (
                  <section
                    key={id}
                    data-page={id}
                    aria-label={id}
                    aria-hidden={!active}
                    className={`pager-page flex h-full min-h-0 w-full shrink-0 flex-col overflow-hidden${active ? ' is-active' : ''}`}
                  >
                    <Suspense fallback={<div className="flex flex-1 items-center justify-center rounded-card border border-line bg-surface text-sm text-muted">载入中…</div>}>
                      <Page />
                    </Suspense>
                  </section>
                );
              })}
            </div>
          </div>
        </main>
        <Rail
          extensionOpen={extensionOpen}
          onOpenExtension={() => { if (railExtension) setExtensionOpen(true); }}
        />
      </div>

      {(page === 'studio' || page === 'media') && (
        <div className="fixed inset-0 z-40 flex flex-col bg-bg">
          {page === 'media' ? (
            <div className="relative min-h-0 flex-1">
              <button
                type="button"
                onClick={() => setPage(lastPagerPage.current)}
                aria-label="关闭覆盖层"
                className="absolute right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex h-10 w-10 items-center justify-center rounded-tile outline-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                style={{ background: '#1F2421', color: '#B9B8A8' }}
              >
                <X size={18} />
              </button>
              <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted">载入中…</div>}>
                <MediaScene />
              </Suspense>
            </div>
          ) : (
            <>
              <div className="flex shrink-0 justify-end px-3 pt-3">
                <button
                  type="button"
                  onClick={() => setPage(lastPagerPage.current)}
                  aria-label="关闭覆盖层"
                  className="flex h-10 w-10 items-center justify-center rounded-tile bg-surface2 text-muted outline-none transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="hide-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-6">
                <Suspense fallback={<div className="flex min-h-[320px] items-center justify-center text-sm text-muted">载入中…</div>}>
                  <StudioScene />
                </Suspense>
              </div>
            </>
          )}
        </div>
      )}

      {extensionOpen && railExtension && (
        <ExtensionPreview
          extension={railExtension}
          fullscreen
          onClose={() => setExtensionOpen(false)}
        />
      )}

      <Toasts />
    </div>
  );
}