export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function bytesPerSecond(bps: number): string {
  const value = Number(bps) || 0;
  if (value >= 1024 ** 3) return (value / 1024 ** 3).toFixed(1) + ' GB/s';
  if (value >= 1024 ** 2) return (value / 1024 ** 2).toFixed(1) + ' MB/s';
  if (value >= 1024) return (value / 1024).toFixed(0) + ' KB/s';
  return value.toFixed(0) + ' B/s';
}

export function bytesShort(bps: number): string {
  const value = Number(bps) || 0;
  if (value >= 1024 ** 2) return (value / 1024 ** 2).toFixed(1) + 'M';
  if (value >= 1024) return (value / 1024).toFixed(0) + 'K';
  return value.toFixed(0) + 'B';
}

export function duration(ms: number, pad = false): string {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return pad ? `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function uptime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days} 天 ${hours} 小时`;
  if (hours > 0) return `${hours} 小时 ${minutes} 分`;
  return `${minutes} 分钟`;
}

export function celsiusTo(unit: 'celsius' | 'fahrenheit', value: number): number {
  return unit === 'fahrenheit' ? Math.round((value * 9) / 5 + 32) : Math.round(value);
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function dateLine(date = new Date()): string {
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 · ${WEEKDAYS[date.getDay()]}`;
}

export function clockParts(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return { hh, mm, ss };
}

const WEATHER: Record<number, [string, string]> = {
  0: ['☀️', '晴'], 1: ['🌤️', '少云'], 2: ['⛅', '多云'], 3: ['☁️', '阴'],
  45: ['🌫️', '雾'], 48: ['🌫️', '雾凇'],
  51: ['🌦️', '毛毛雨'], 53: ['🌦️', '毛毛雨'], 55: ['🌦️', '毛毛雨'],
  61: ['🌧️', '小雨'], 63: ['🌧️', '中雨'], 65: ['🌧️', '大雨'],
  66: ['🌧️', '冻雨'], 67: ['🌧️', '冻雨'],
  71: ['❄️', '小雪'], 73: ['❄️', '中雪'], 75: ['❄️', '大雪'], 77: ['🌨️', '米雪'],
  80: ['🌦️', '阵雨'], 81: ['🌧️', '阵雨'], 82: ['⛈️', '强阵雨'],
  85: ['🌨️', '阵雪'], 86: ['🌨️', '阵雪'],
  95: ['⛈️', '雷阵雨'], 96: ['⛈️', '雷阵雨'], 99: ['⛈️', '雷暴冰雹'],
};

export function weatherLabel(code: number): { icon: string; text: string } {
  const [icon, text] = WEATHER[code] ?? ['🌡️', '—'];
  return { icon, text };
}

export function pct(used: number, total: number): number {
  return total > 0 ? clamp(Math.round((used / total) * 100), 0, 100) : 0;
}