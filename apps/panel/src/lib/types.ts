export type PageId = 'home' | 'monitor' | 'media' | 'scenes' | 'studio';
export type ThemeId = 'solar' | 'macaron' | 'aurora' | 'graphite' | 'carbon' | 'paper' | 'neon';

export interface DiskInfo {
  name: string;
  totalGb: number;
  usedGb: number;
}

export interface MediaKind {
  kind?: 'music' | 'video';
}

export interface MediaInfo {
  title: string;
  artist: string;
  album: string;
  app: string;
  playing: boolean;
  posMs: number;
  durMs: number;
  artRev: number;
  rate: number;
  kind?: 'music' | 'video';
}

export interface ProcGroup {
  name: string;
  title: string;
  count: number;
  cpu: number;
  memMb: number;
  locked: boolean;
}

export interface VolumeInfo {
  level: number;
  muted: boolean;
}

export interface DeckState {
  ts: number;
  host: string;
  os: string;
  uptimeSec: number;
  cpu: number;
  cpuName: string;
  ramUsedGb: number;
  ramTotalGb: number;
  netDownBps: number;
  netUpBps: number;
  disks: DiskInfo[];
  media: MediaInfo | null;
  processes: ProcGroup[];
  totalProcesses: number;
  activeScene: string | null;
  allowProcessKill: boolean;
  volume: VolumeInfo;
  gpu?: { name: string; util: number | null; memUsedMb: number | null; memTotalMb: number | null };
  cpuVendor?: string;
  netLabel?: string;
  foreground?: { process: string; title: string; fullscreen: boolean };
  version: string;
}

export interface QuickAction {
  id: string;
  label: string;
  icon: string;
  description: string;
}

export interface WeatherInfo {
  tempC: number;
  code: number;
  windKmh: number;
  updatedAt: number;
  city: string;
}

export type SceneActionType = 'navigate' | 'toast' | 'volume' | 'brightness' | 'media';

export interface SceneAction {
  type: SceneActionType;
  target: string;
  message: string;
  value?: number | null;
}

export interface SceneInfo {
  id: string;
  name: string;
  icon: string;
  accent: string;
  enabled: boolean;
  processes: string[];
  actions: SceneAction[];
  restoreVolume: boolean;
  fullscreenOnly: boolean;
  timeStart: string;
  timeEnd: string;
  power: '' | 'ac' | 'battery';
  cooldownSec: number;
}

export interface SceneHistoryEntry {
  ts: number;
  kind: 'enter' | 'leave';
  sceneId: string;
  name: string;
  reason: string;
  manual: boolean;
}

export type SceneDraft = Omit<SceneInfo, 'id'>;

export interface VoiceStatus {
  enabled: boolean;
  running: boolean;
  available: boolean;
  culture: string | null;
  recognizers: string[];
  lastText: string | null;
  error: string | null;
}

export interface SceneEvent {
  kind: 'enter' | 'leave';
  sceneId?: string;
  name?: string;
  accent?: string;
  actions?: SceneAction[];
  reason?: string;
  manual?: boolean;
}

export interface PublicConfig {
  version: number;
  configPath: string;
  extensionsPath: string;
  allowProcessKill: boolean;
  lyricsEnabled: boolean;
  voiceEnabled: boolean;
  weather: { city: string; lat: number; lon: number; unit: 'celsius' | 'fahrenheit' };
  shortcuts: { id: string; label: string; icon: string; kind: string; action: string }[];
}

export interface LyricsInfo {
  status: 'ok' | 'off' | 'idle' | 'notfound' | 'error';
  synced: string | null;
  plain: string | null;
  instrumental: boolean;
  title: string | null;
  artist: string | null;
}

export interface ExtensionManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  icon: string;
  entry: string;
  width: number;
  height: number;
  permissions: string[];
}