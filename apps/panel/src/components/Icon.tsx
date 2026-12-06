import {
  Activity, AppWindow, Boxes, Calculator, Camera, Cpu, Disc3, Download, FileText, Folder,
  Gamepad2, Globe, Layers, ListChecks, Lock, MemoryStick, Monitor, Music, Pause, Play, Scan,
  Settings, SkipBack, SkipForward, Sparkles, Terminal, VolumeX, Zap,
} from 'lucide-react';

const MAP: Record<string, typeof Activity> = {
  activity: Activity,
  'app-window': AppWindow,
  boxes: Boxes,
  calculator: Calculator,
  camera: Camera,
  cpu: Cpu,
  disc: Disc3,
  download: Download,
  'file-text': FileText,
  folder: Folder,
  'gamepad-2': Gamepad2,
  globe: Globe,
  layers: Layers,
  list: ListChecks,
  lock: Lock,
  'memory-stick': MemoryStick,
  monitor: Monitor,
  music: Music,
  pause: Pause,
  play: Play,
  scan: Scan,
  settings: Settings,
  'skip-back': SkipBack,
  'skip-forward': SkipForward,
  sparkles: Sparkles,
  terminal: Terminal,
  'volume-x': VolumeX,
  zap: Zap,
};

export function Icon({ name, size = 18, className = '' }: { name: string; size?: number; className?: string }) {
  const Component = MAP[name] ?? Sparkles;
  return <Component size={size} strokeWidth={1.8} className={className} />;
}