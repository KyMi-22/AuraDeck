import { create } from 'zustand';
import type { DeckState, ExtensionManifest, LyricsInfo, PageId, PublicConfig, SceneInfo, ThemeId, WeatherInfo } from './lib/types';

export const PAGE_ORDER: PageId[] = ['home', 'monitor', 'scenes', 'studio'];
export const KNOWN_PAGES: PageId[] = [...PAGE_ORDER, 'media'];

export interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'danger';
}

interface AppStore {
  state: DeckState | null;
  weather: WeatherInfo | null;
  lyrics: LyricsInfo | null;
  scenes: SceneInfo[];
  config: PublicConfig | null;
  extensions: ExtensionManifest[];
  page: PageId;
  theme: ThemeId;
  connected: boolean;
  activeScene: string | null;
  spectrum: number[];
  toasts: Toast[];
  setState: (state: DeckState) => void;
  setWeather: (weather: WeatherInfo | null) => void;
  setLyrics: (lyrics: LyricsInfo | null) => void;
  setScenes: (scenes: SceneInfo[]) => void;
  setConfig: (config: PublicConfig) => void;
  setExtensions: (extensions: ExtensionManifest[]) => void;
  setPage: (page: PageId) => void;
  stepPage: (dir: 1 | -1) => void;
  setTheme: (theme: ThemeId) => void;
  setConnected: (connected: boolean) => void;
  setActiveScene: (id: string | null) => void;
  setSpectrum: (bands: number[]) => void;
  toast: (text: string, tone?: 'ok' | 'danger') => void;
  dismiss: (id: number) => void;
}

const LEGACY_THEMES: Record<string, ThemeId> = { obsidian: 'carbon', alabaster: 'paper', ember: 'neon' };
const VALID_THEMES: ThemeId[] = ['solar', 'macaron', 'aurora', 'graphite', 'carbon', 'paper', 'neon'];
const storedTheme = (() => {
  const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('auradeck.theme') : null;
  if (!raw) return null;
  if (raw in LEGACY_THEMES) return LEGACY_THEMES[raw];
  return (VALID_THEMES as string[]).includes(raw) ? (raw as ThemeId) : null;
})();
const hashPage = typeof location !== 'undefined' ? location.hash.slice(1) : '';
const initialPage = (KNOWN_PAGES as string[]).includes(hashPage) ? (hashPage as PageId) : 'home';

let toastId = 0;

function syncHash(page: PageId) {
  if (typeof history !== 'undefined' && location.hash !== `#${page}`) {
    history.replaceState(null, '', `#${page}`);
  }
}

export const useApp = create<AppStore>((set) => ({
  state: null,
  weather: null,
  lyrics: null,
  scenes: [],
  config: null,
  extensions: [],
  page: initialPage,
  theme: storedTheme ?? 'paper',
  connected: false,
  activeScene: null,
  spectrum: [],
  toasts: [],

  setState: (state) => set({ state, activeScene: state.activeScene ?? null }),
  setWeather: (weather) => set({ weather }),
  setLyrics: (lyrics) => set({ lyrics }),
  setScenes: (scenes) => set({ scenes }),
  setConfig: (config) => set({ config }),
  setExtensions: (extensions) => set({ extensions }),
  setPage: (page) => {
    syncHash(page);
    set({ page });
  },
  stepPage: (dir) => set((s) => {
    const index = PAGE_ORDER.indexOf(s.page);
    if (index < 0) return { page: s.page };
    const next = PAGE_ORDER[Math.min(PAGE_ORDER.length - 1, Math.max(0, index + dir))];
    syncHash(next);
    return { page: next };
  }),
  setTheme: (theme) => {
    localStorage.setItem('auradeck.theme', theme);
    set({ theme });
  },
  setConnected: (connected) => set({ connected }),
  setActiveScene: (activeScene) => set({ activeScene }),
  setSpectrum: (spectrum) => set({ spectrum }),

  toast: (text, tone = 'ok') => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
    window.setTimeout(() => useApp.getState().dismiss(id), 3200);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));