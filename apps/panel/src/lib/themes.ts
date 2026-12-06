import type { ThemeId } from './types';

export const THEMES: { id: ThemeId; label: string; hint: string; swatch: string }[] = [
  { id: 'solar', label: '日出日落 · 自动', hint: '06:00–18:00 白昼，其余夜间', swatch: '#FF8A3D' },
  { id: 'macaron', label: '马卡龙奶油', hint: '奶油底 + 粉/薄荷/薰衣草', swatch: '#FF8FA3' },
  { id: 'aurora', label: '极光渐变', hint: '深空渐变 + 荧光薄荷', swatch: '#6EF3D6' },
  { id: 'graphite', label: '高级灰', hint: '石墨灰 + 银/琥珀', swatch: '#D4D9E0' },
  { id: 'carbon', label: '碳黑', hint: 'GSAP 黑 + 荧光绿', swatch: '#0AE448' },
  { id: 'paper', label: '纸白', hint: '奶油纸 + 橙', swatch: '#FF8709' },
  { id: 'neon', label: '霓虹', hint: '黑 + 粉/紫', swatch: '#FEC5FB' },
];

export const THEME_LABELS: Record<ThemeId, string> = Object.fromEntries(
  THEMES.map((theme) => [theme.id, theme.label]),
) as Record<ThemeId, string>;

export function solarDay(date = new Date()): boolean {
  const minutes = date.getHours() * 60 + date.getMinutes();
  return minutes >= 6 * 60 && minutes < 18 * 60;
}