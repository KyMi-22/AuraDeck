import { useRef } from 'react';
import { clamp } from '../lib/format';

interface Props {
  level: number;
  muted: boolean;
  onChange: (level: number) => void;
  onToggleMute: () => void;
  size?: number;
}

export function VolumeKnob({ level, muted, onChange, onToggleMute, size = 64 }: Props) {
  const drag = useRef<{ x: number; start: number } | null>(null);
  const shown = muted ? 0 : level;
  const angle = -135 + shown * 2.7;
  const arc = 2 * Math.PI * 42 * 0.75;

  const updateFrom = (value: number) => onChange(clamp(Math.round(value), 0, 100));

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="系统音量"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={shown}
      title="左右拖动调节 · 双击静音"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, start: shown };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        updateFrom(drag.current.start + (event.clientX - drag.current.x) * 0.7);
      }}
      onPointerUp={(event) => {
        drag.current = null;
        event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onDoubleClick={onToggleMute}
      onWheel={(event) => {
        event.stopPropagation();
        updateFrom(shown + (event.deltaY < 0 ? 2 : -2));
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') { event.preventDefault(); updateFrom(shown + 2); }
        if (event.key === 'ArrowLeft') { event.preventDefault(); updateFrom(shown - 2); }
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onToggleMute(); }
      }}
      className="relative shrink-0 cursor-ew-resize touch-none select-none rounded-full outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full">
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--line)" strokeWidth="9" strokeDasharray={`${arc} 999`} transform="rotate(135 50 50)" strokeLinecap="round" />
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--accent)" strokeWidth="9" strokeDasharray={`${(shown / 100) * arc} 999`} transform="rotate(135 50 50)" strokeLinecap="round" />
        <line x1="50" y1="50" x2="50" y2="20" stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" transform={`rotate(${angle} 50 50)`} />
        <circle cx="50" cy="50" r="5" fill="var(--ink)" />
      </svg>
      <span className="absolute inset-x-0 bottom-[16%] text-center font-mono text-[10px] font-semibold tabular text-muted">
        {muted ? 'MUTE' : `${level}%`}
      </span>
    </div>
  );
}