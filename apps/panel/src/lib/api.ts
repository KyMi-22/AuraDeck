import type {
  DeckState,
  ExtensionManifest,
  MediaInfo,
  ProcGroup,
  PublicConfig,
  SceneDraft,
  SceneInfo,
  VoiceStatus,
  VolumeInfo,
  WeatherInfo,
} from './types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { cache: 'no-store', ...init });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch { /* not JSON */ }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const post = (path: string) => request<unknown>(path, { method: 'POST' });

export const api = {
  state: () => request<DeckState>('/api/state'),
  processes: (top = 20, sort: 'cpu' | 'ram' = 'cpu') =>
    request<{ processes: ProcGroup[]; total: number }>(`/api/processes?top=${top}&sort=${sort}`),
  kill: (name: string) => post(`/api/processes/kill?name=${encodeURIComponent(name)}`),
  media: (action: 'playpause' | 'next' | 'prev') => post(`/api/media/${action}`),
  seek: (ms: number) => post(`/api/media/seek?ms=${Math.max(0, Math.round(ms))}`),
  mediaInfo: () => request<MediaInfo | null>('/api/media'),
  weather: () => request<WeatherInfo | null>('/api/weather'),
  lyrics: () => request<import('./types').LyricsInfo>('/api/lyrics'),
  scenes: () => request<{ active: string | null; scenes: SceneInfo[] }>('/api/scenes'),
  sceneHistory: () => request<import('./types').SceneHistoryEntry[]>('/api/scenes/history'),
  activate: (id: string) => post(`/api/scenes/${encodeURIComponent(id)}/activate`),
  leave: () => post('/api/scenes/leave'),
  createScene: (scene: SceneDraft & { id?: string }) =>
    request<SceneInfo>('/api/scenes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(scene),
    }),
  updateScene: (id: string, scene: SceneDraft) =>
    request<{ ok: boolean }>(`/api/scenes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...scene, id }),
    }),
  deleteScene: (id: string) =>
    request<{ ok: boolean }>(`/api/scenes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  volume: (level?: number, muted?: boolean) =>
    request<VolumeInfo>(`/api/volume${level != null ? `?level=${Math.round(level)}` : ''}${muted != null ? `${level != null ? '&' : '?'}muted=${muted}` : ''}`,
      level != null || muted != null ? { method: 'POST' } : undefined),
  quickActions: () => request<import('./types').QuickAction[]>('/api/quick'),
  quick: (id: string) => post(`/api/quick/${encodeURIComponent(id)}`),
  voice: () => request<VoiceStatus>('/api/voice'),
  voiceStart: () => request<VoiceStatus>('/api/voice/start', { method: 'POST' }),
  voiceStop: () => request<VoiceStatus>('/api/voice/stop', { method: 'POST' }),
  shortcuts: () => request<PublicConfig['shortcuts']>('/api/shortcuts'),
  run: (id: string) => post(`/api/shortcuts/${encodeURIComponent(id)}/run`),
  config: () => request<PublicConfig>('/api/config'),
  saveSettings: (body: { allowProcessKill?: boolean; lyricsEnabled?: boolean; voiceEnabled?: boolean; weather?: PublicConfig['weather'] }) =>
    request<unknown>('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  extensions: () => request<ExtensionManifest[]>('/api/extensions'),
  qoder: () => request<unknown>('/api/qoder'),
};

export function artUrl(rev: number): string | null {
  return rev > 0 ? `/api/art?rev=${rev}` : null;
}