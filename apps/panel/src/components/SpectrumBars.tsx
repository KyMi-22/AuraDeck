interface Props {
  bands: number[];
  playing: boolean;
  variant?: 'mini' | 'full';
}

const FALLBACK = Array.from({ length: 32 }, (_, i) => 0.08 + (i % 5) * 0.025);

export function SpectrumBars({ bands, playing, variant = 'full' }: Props) {
  const values = (bands.length ? bands : FALLBACK).slice(0, variant === 'mini' ? 24 : 32);
  return (
    <div className={`flex h-full w-full items-end gap-[2px] ${variant === 'mini' ? 'min-h-[70px]' : ''}`} aria-hidden="true">
      {values.map((value, index) => {
        const height = Math.max(3, Math.min(100, value * 100));
        return (
          <span
            key={index}
            className="min-w-0 flex-1 rounded-t-[2px]"
            style={{
              height: `${height}%`,
              background: index % 3 === 0 ? 'var(--accent2)' : 'var(--accent)',
              opacity: playing ? 1 : 0.35,
              transition: 'height 90ms linear',
            }}
          />
        );
      })}
    </div>
  );
}