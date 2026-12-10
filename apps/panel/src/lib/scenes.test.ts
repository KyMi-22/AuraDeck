import { describe, expect, it } from 'vitest';
import { sceneReasonLabel, timeWindowIncomplete, timeWindowLabel } from './scenes';

describe('scene helpers', () => {
  it('requires both time window ends', () => {
    expect(timeWindowIncomplete('', '')).toBe(false);
    expect(timeWindowIncomplete('09:00', '18:00')).toBe(false);
    expect(timeWindowIncomplete('09:00', '')).toBe(true);
    expect(timeWindowIncomplete('', '18:00')).toBe(true);
  });

  it('labels complete windows and all-day windows', () => {
    expect(timeWindowLabel('', '18:00')).toBe('');
    expect(timeWindowLabel('09:00', '18:00')).toBe('09:00–18:00');
    expect(timeWindowLabel('09:00', '09:00')).toBe('全天');
  });

  it('translates agent reasons', () => {
    expect(sceneReasonLabel('process ended')).toBe('进程结束');
    expect(sceneReasonLabel('fullscreen ended')).toBe('全屏结束');
    expect(sceneReasonLabel('refresh')).toBe('配置更新');
    expect(sceneReasonLabel('custom')).toBe('custom');
    expect(sceneReasonLabel(null)).toBe('—');
  });
});
