interface Props {
  values: number[];
  max?: number;
  width?: number;
  height?: number;
  color?: string;
  fill?: boolean;
}

export function Sparkline({ values, max, width = 120, height = 36, color = 'var(--accent)', fill = true }: Props) {
  if (values.length === 0) return <svg width={width} height={height} aria-hidden="true" />;
  if (values.length === 1) {
    const y = height - 3 - Math.min(1, values[0] / Math.max(max ?? 1, 0.001)) * (height - 6);
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        <line x1={0} y1={y} x2={width} y2={y} stroke={color} strokeWidth={1.6} strokeLinecap="round" />
      </svg>
    );
  }
  const ceiling = Math.max(max ?? 1, ...values, 0.001);
  const step = width / (values.length - 1);
  const y = (value: number) => height - 3 - Math.min(1, value / ceiling) * (height - 6);
  const points = values.map((value, index) => `${(index * step).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  const area = `0,${height} ${points} ${width},${height}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      {fill && <polygon points={area} fill={color} opacity={0.1} />}
      <polyline points={points} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}