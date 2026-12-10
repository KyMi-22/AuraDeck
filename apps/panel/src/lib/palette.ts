export interface CoverPalette {
  primary: [number, number, number];
  secondary: [number, number, number];
  /** Tiny, pre-blurred cover thumbnail; scaling it up is far cheaper than a runtime CSS blur. */
  backdrop: string | null;
}

function average(pixels: number[][]): [number, number, number] | null {
  if (pixels.length === 0) return null;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const pixel of pixels) { r += pixel[0]; g += pixel[1]; b += pixel[2]; }
  return [Math.round(r / pixels.length), Math.round(g / pixels.length), Math.round(b / pixels.length)];
}

/** Samples a same-origin cover image into a dominant + average colour pair. */
export function sampleCoverPalette(image: HTMLImageElement): CoverPalette | null {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, size, size);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, size, size).data;
  } catch {
    return null;
  }

  const buckets = new Map<number, { weight: number; pixels: number[][] }>();
  const all: number[][] = [];
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha < 160) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;
    const light = (r + g + b) / 765;
    // Ignore almost-black and blown-out pixels; they do not describe the cover colour.
    if (light < 0.06 || light > 0.96) continue;
    all.push([r, g, b]);
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key) ?? { weight: 0, pixels: [] };
    bucket.weight += 0.2 + saturation * 2.2;
    bucket.pixels.push([r, g, b]);
    buckets.set(key, bucket);
  }

  const secondary = average(all);
  if (!secondary) return null;
  let best: { weight: number; pixels: number[][] } | null = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.weight > best.weight) best = bucket;
  }
  const primary = best ? average(best.pixels) : secondary;

  // Bake the blur + sampled tint + dark overlay into one tiny image. Scaling this single
  // layer is much cheaper than compositing several full-screen gradients/blur filters.
  let backdrop: string | null = null;
  try {
    const size = 480;
    const small = document.createElement('canvas');
    small.width = size;
    small.height = size;
    const smallCtx = small.getContext('2d');
    if (smallCtx) {
      smallCtx.fillStyle = '#07090a';
      smallCtx.fillRect(0, 0, size, size);
      smallCtx.filter = 'blur(14px) saturate(1.4) brightness(0.78)';
      smallCtx.drawImage(image, -24, -24, size + 48, size + 48);
      smallCtx.filter = 'none';

      const p = primary ?? secondary;
      const s = secondary;
      const radial = smallCtx.createRadialGradient(size * 0.18, size * 0.12, 0, size * 0.18, size * 0.12, size * 0.9);
      radial.addColorStop(0, `rgba(${p[0]},${p[1]},${p[2]},0.34)`);
      radial.addColorStop(1, `rgba(${p[0]},${p[1]},${p[2]},0)`);
      smallCtx.fillStyle = radial;
      smallCtx.fillRect(0, 0, size, size);

      const radial2 = smallCtx.createRadialGradient(size, size, 0, size, size, size * 0.9);
      radial2.addColorStop(0, `rgba(${s[0]},${s[1]},${s[2]},0.24)`);
      radial2.addColorStop(1, `rgba(${s[0]},${s[1]},${s[2]},0)`);
      smallCtx.fillStyle = radial2;
      smallCtx.fillRect(0, 0, size, size);

      const shade = smallCtx.createLinearGradient(0, 0, 0, size);
      shade.addColorStop(0, 'rgba(4,6,8,0.34)');
      shade.addColorStop(0.55, 'rgba(4,6,8,0.66)');
      shade.addColorStop(1, 'rgba(4,6,8,0.9)');
      smallCtx.fillStyle = shade;
      smallCtx.fillRect(0, 0, size, size);
      backdrop = small.toDataURL('image/jpeg', 0.72);
    }
  } catch {
    backdrop = null;
  }

  return { primary: primary ?? secondary, secondary, backdrop };
}
