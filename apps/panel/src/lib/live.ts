import { useEffect } from 'react';
import { api } from './api';
import { KNOWN_PAGES, useApp } from '../store';
import type { DeckState, PageId, SceneEvent } from './types';

function handleVoice(event: { text?: string; intent: string; target?: string | null }) {
  const app = useApp.getState();
  const level = app.state?.volume.level ?? 0;
  const note = `语音 · ${event.text ?? event.intent}`;
  const fail = (error: unknown) => app.toast(error instanceof Error ? error.message : String(error), 'danger');

  switch (event.intent) {
    case 'media.playpause':
      void api.media('playpause').then(() => app.toast(note, 'ok')).catch(fail);
      break;
    case 'media.next':
      void api.media('next').then(() => app.toast(note, 'ok')).catch(fail);
      break;
    case 'media.prev':
      void api.media('prev').then(() => app.toast(note, 'ok')).catch(fail);
      break;
    case 'page':
      if (event.target) app.setPage(event.target as never);
      app.toast(note, 'ok');
      break;
    case 'scene.leave':
      void api.leave().then(() => app.toast(note, 'ok')).catch(fail);
      break;
    case 'volume.mute':
      void api.volume(undefined, event.target === 'true').then(() => app.toast(note, 'ok')).catch(fail);
      break;
    case 'volume.step': {
      const next = Math.max(0, Math.min(100, level + (event.target === 'up' ? 5 : -5)));
      void api.volume(next).then(() => app.toast(`${note} · ${next}%`, 'ok')).catch(fail);
      break;
    }
    default:
      app.toast(note, 'ok');
  }
}

let sceneReturnPage: PageId | null = null;
let sceneTargetPage: PageId | null = null;

function asPage(value: string | undefined): PageId | null {
  return value && (KNOWN_PAGES as string[]).includes(value) ? value as PageId : null;
}

function sceneLeaveText(reason?: string): string {
  switch (reason) {
    case 'process ended': return '已退出场景 · 进程结束';
    case 'gate ended': return '已退出场景 · 条件失效';
    case 'fullscreen ended': return '已退出场景 · 全屏结束';
    default: return '已退出场景';
  }
}

function handleScene(event: SceneEvent) {
  const state = useApp.getState();
  if (event.kind === 'leave') {
    state.setActiveScene(null);
    // Restore the page the scene navigated away from, but never hijack a manual detour.
    if (sceneTargetPage && sceneReturnPage && state.page === sceneTargetPage) {
      state.setPage(sceneReturnPage);
    }
    sceneTargetPage = null;
    sceneReturnPage = null;
    state.toast(sceneLeaveText(event.reason), 'ok');
    return;
  }

  const enterPage = state.page;
  state.setActiveScene(event.sceneId ?? null);
  if (event.name) state.toast(`${event.name}${event.manual ? ' 已激活' : ' 场景触发'}`, 'ok');

  let navigated: PageId | null = null;
  for (const action of event.actions ?? []) {
    if (action.type === 'navigate') {
      const target = asPage(action.target);
      if (target) {
        navigated = target;
        state.setPage(target);
      }
    }
    if (action.type === 'toast' && action.message) state.toast(action.message, 'ok');
  }

  if (navigated && navigated !== enterPage) {
    sceneReturnPage = enterPage;
    sceneTargetPage = navigated;
  } else {
    sceneReturnPage = null;
    sceneTargetPage = null;
  }
}

export function useLiveState() {
  useEffect(() => {
    const { setState, setConnected } = useApp.getState();
    let pollTimer: number | undefined;
    let source: EventSource | null = null;

    const startPolling = () => {
      if (pollTimer) return;
      const tick = async () => {
        try {
          const state = await api.state();
          setState(state);
          setConnected(true);
        } catch {
          setConnected(false);
        }
      };
      void tick();
      pollTimer = window.setInterval(tick, 2000);
    };

    const stopPolling = () => {
      if (pollTimer) window.clearInterval(pollTimer);
      pollTimer = undefined;
    };

    try {
      source = new EventSource('/api/stream');
      source.addEventListener('open', () => {
        setConnected(true);
        stopPolling();
      });
      source.addEventListener('state', (event) => {
        try { setState(JSON.parse((event as MessageEvent).data) as DeckState); } catch { /* keep previous */ }
      });
      source.addEventListener('scene', (event) => {
        try { handleScene(JSON.parse((event as MessageEvent).data) as SceneEvent); } catch { /* ignore */ }
      });
      source.addEventListener('voice', (event) => {
        try { handleVoice(JSON.parse((event as MessageEvent).data) as { text?: string; intent: string; target?: string | null }); } catch { /* ignore */ }
      });
      source.addEventListener('extensions', () => {
        void api.extensions()
          .then((list) => useApp.getState().setExtensions(list))
          .catch(() => { /* agent offline */ });
      });
      source.addEventListener('notice', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { text?: string; level?: string };
          if (payload.text) useApp.getState().toast(payload.text, payload.level === 'warn' ? 'danger' : 'ok');
        } catch { /* ignore */ }
      });
      source.addEventListener('spectrum', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { bands?: number[] };
          if (Array.isArray(payload.bands)) useApp.getState().setSpectrum(payload.bands);
        } catch { /* ignore */ }
      });
      source.addEventListener('error', () => {
        setConnected(false);
        startPolling();
      });
    } catch {
      startPolling();
    }

    startPolling();
    return () => {
      source?.close();
      stopPolling();
    };
  }, []);
}

export function useWeather() {
  useEffect(() => {
    const { setWeather } = useApp.getState();
    const load = async () => {
      try { setWeather(await api.weather()); } catch { /* offline */ }
    };
    void load();
    const timer = window.setInterval(load, 15 * 60_000);
    return () => window.clearInterval(timer);
  }, []);
}

export function useLyrics() {
  const media = useApp((s) => s.state?.media ?? null);
  const setLyrics = useApp((s) => s.setLyrics);
  const key = media ? `${media.title}|${media.artist}|${media.durMs}` : '';

  useEffect(() => {
    if (!media?.title) { setLyrics(null); return; }

    // A new track must never keep showing the previous track's lyrics while LRCLIB
    // is still answering. Requests are sequenced so a slow old response is ignored.
    let alive = true;
    let request = 0;
    setLyrics(null);

    const load = async () => {
      const id = ++request;
      try {
        const result = await api.lyrics();
        if (alive && id === request) setLyrics(result);
      } catch {
        if (alive && id === request) {
          setLyrics({ status: 'error', synced: null, plain: null, instrumental: false, title: null, artist: null });
        }
      }
    };

    void load();
    const timer = window.setInterval(load, 60_000);
    return () => { alive = false; request++; window.clearInterval(timer); };
  }, [key, setLyrics, media?.title]);
}

export function useConfig() {
  useEffect(() => {
    const { setConfig } = useApp.getState();
    const load = async () => {
      try { setConfig(await api.config()); } catch { /* agent offline */ }
    };
    void load();
    const timer = window.setInterval(load, 60_000);
    return () => window.clearInterval(timer);
  }, []);
}

export function useScenes() {
  useEffect(() => {
    const { setScenes } = useApp.getState();
    const load = async () => {
      try {
        const result = await api.scenes();
        setScenes(result.scenes);
        useApp.getState().setActiveScene(result.active);
      } catch { /* agent offline */ }
    };
    void load();
    const timer = window.setInterval(load, 30_000);
    return () => window.clearInterval(timer);
  }, []);
}