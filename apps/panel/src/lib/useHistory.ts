import { useEffect, useRef, useState } from 'react';

/** A rolling window of samples for sparklines; bounded, so a long session cannot grow it. */
export function useHistory(value: number, size = 60): number[] {
  const [values, setValues] = useState<number[]>([]);
  const last = useRef(value);

  useEffect(() => {
    if (value === last.current && values.length > 0) return;
    last.current = value;
    setValues((previous) => [...previous, value].slice(-size));
  }, [value, size, values.length]);

  return values;
}