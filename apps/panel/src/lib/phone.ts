export interface PhoneBattery {
  level: number;
  charging: boolean;
}

interface NativeBridge {
  getBattery(): string;
}

declare global {
  interface Window {
    AuraDeckNative?: NativeBridge;
  }
}

/** Android receiver bridge; desktop/browser panels simply have no native value. */
export function readPhoneBattery(): PhoneBattery | null {
  try {
    const raw = window.AuraDeckNative?.getBattery();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PhoneBattery>;
    if (typeof parsed.level !== 'number' || parsed.level < 0 || parsed.level > 100) return null;
    return { level: Math.round(parsed.level), charging: parsed.charging === true };
  } catch {
    return null;
  }
}
