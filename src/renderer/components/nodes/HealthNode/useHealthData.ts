// Loads what the Health window draws (IPC health:data) and reloads it when the
// health service stores new data (health:changed) and every five minutes.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { HealthWindowData } from '../../../../shared/health/window';

export interface HealthDataState {
  data: HealthWindowData | null;
  /** The app is not the desktop app (web, tests): there is no health service. */
  unavailable: boolean;
  reload: () => void;
}

export function useHealthData(date: string, rangeDays: number): HealthDataState {
  const [data, setData] = useState<HealthWindowData | null>(null);
  const api = typeof window !== 'undefined' ? window.krnl : undefined;
  const unavailable = !api?.healthData;
  const seq = useRef(0);

  const reload = useCallback(() => {
    if (!api?.healthData) return;
    const mine = ++seq.current;
    void api.healthData(date, rangeDays).then((d) => {
      if (mine === seq.current) setData(d as HealthWindowData);
    }).catch(() => { /* keep what is shown */ });
  }, [api, date, rangeDays]);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const off = api?.onHealthChanged?.(reload);
    const t = setInterval(reload, 5 * 60_000);
    return () => { off?.(); clearInterval(t); };
  }, [api, reload]);

  return { data, unavailable, reload };
}
