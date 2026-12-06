import { useApp } from '../store';
import { api } from '../lib/api';
import { THEMES, THEME_LABELS, solarDay } from '../lib/themes';

export function cycleTheme(dir: 1 | -1 = 1) {
  const { theme, setTheme, toast } = useApp.getState();
  const index = THEMES.findIndex((item) => item.id === theme);
  const next = THEMES[(index + dir + THEMES.length) % THEMES.length];
  setTheme(next.id);
  const suffix = next.id === 'solar' ? ` · ${solarDay() ? '白昼' : '夜间'}` : '';
  toast(`主题：${THEME_LABELS[next.id]}${suffix}`, 'ok');
}

export async function togglePlayback() {
  const { state, toast } = useApp.getState();
  if (!state?.media?.title) {
    toast('桌面媒体未在播放', 'danger');
    return;
  }
  try { await api.media('playpause'); } catch (error) { toast(String(error), 'danger'); }
}

export async function runShortcut(id: string, label: string) {
  const { toast } = useApp.getState();
  try {
    await api.run(id);
    toast(`已触发 · ${label}`, 'ok');
  } catch (error) {
    toast(`${label} 失败：${error instanceof Error ? error.message : error}`, 'danger');
  }
}