import { useRef } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { clamp } from '../lib/format';

interface Props {
  level: number;
  muted: boolean;
  onChange: (level: number) => void;
  onToggleMute: () => void;
}

export function VolumeRail({ level, muted, onChange, onToggleMute }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const shown = muted ? 0 : level;

  const setFromY = (clientY: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.height === 0) return;
    onChange(clamp(Math.round((1 - (clientY - rect.top) / rect.height) * 100), 0, 100));
  };

  return (
    <div className="flex h-full flex-col items-center justify-between gap-2" style={{ color: '#FFFCE1' }}>
      <span className="font-mono text-xs font-semibold tabular">{shown}%</span>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="系统音量"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        onPointerDown={(event) => {
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          setFromY(event.clientY);
        }}
        onPointerMove={(event) => { if (dragging.current) setFromY(event.clientY); }}
        onPointerUp={(event) => {
          dragging.current = false;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp') { event.preventDefault(); onChange(clamp(level + 2, 0, 100)); }
          if (event.key === 'ArrowDown') { event.preventDefault(); onChange(clamp(level - 2, 0, 100)); }
        }}
        className="relative w-3 flex-1 cursor-ns-resize touch-none rounded-full outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        style={{ background: '#2A302C' }}
      >
        <div className="absolute inset-x-0 bottom-0 rounded-full" style={{ height: `${shown}%`, background: 'var(--accent)' }} />
        <div
          className="absolute left-1/2 h-4 w-7 -translate-x-1/2 rounded-[4px] border border-[#0E100F]"
          style={{ bottom: `calc(${shown}% - 8px)`, background: '#FFFCE1' }}
        />
      </div>
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={muted ? '取消静音' : '静音'}
        className="flex h-9 w-9 items-center justify-center rounded-tile"
        style={{ background: '#1F2421', color: muted ? '#B9B8A8' : '#FFFCE1' }}
      >
        {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
      </button>
      <span className="font-mono text-[9px] tracking-[0.2em] text-[#B9B8A8]">VOL</span>
    </div>
  );
}