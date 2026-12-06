import { useState } from 'react';

interface Props {
  name: string;
}

export function ProcessIcon({ name }: Props) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-surface2 font-mono text-sm font-semibold text-muted">
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={`/api/processes/icon?name=${encodeURIComponent(name)}`}
      alt=""
      aria-hidden="true"
      loading="lazy"
      className="h-7 w-7 shrink-0 rounded object-contain"
      onError={() => setFailed(true)}
    />
  );
}
