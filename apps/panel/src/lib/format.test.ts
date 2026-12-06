import { describe, expect, it } from 'vitest';
import { bytesPerSecond, clamp, duration, pct, uptime, weatherLabel } from './format';

describe('format', () => {
  it('formats transfer rates', () => {
    expect(bytesPerSecond(0)).toBe('0 B/s');
    expect(bytesPerSecond(2048)).toBe('2 KB/s');
    expect(bytesPerSecond(3 * 1024 * 1024)).toBe('3.0 MB/s');
  });

  it('formats durations with and without padding', () => {
    expect(duration(65_000)).toBe('1:05');
    expect(duration(65_000, true)).toBe('01:05');
    expect(duration(-5)).toBe('0:00');
  });

  it('formats uptime', () => {
    expect(uptime(59)).toBe('0 分钟');
    expect(uptime(3 * 3600 + 120)).toBe('3 小时 2 分');
    expect(uptime(2 * 86400 + 3600)).toBe('2 天 1 小时');
  });

  it('clamps percentages', () => {
    expect(pct(3, 10)).toBe(30);
    expect(pct(10, 0)).toBe(0);
    expect(clamp(12, 0, 10)).toBe(10);
  });

  it('falls back for unknown weather codes', () => {
    expect(weatherLabel(0).text).toBe('晴');
    expect(weatherLabel(999).text).toBe('—');
  });
});