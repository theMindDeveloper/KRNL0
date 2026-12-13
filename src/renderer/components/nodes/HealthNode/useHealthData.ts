// Loads what the Health window draws (IPC health:data) and reloads it when the
// health service stores new data (health:changed) and every five minutes.
//
// The last answer for each day and range is kept here, outside React, so a
// window that mounts again (a layout switch, Station <-> Free) draws its
// content in its first frame. `healthReady` says when the first answer came,
// so the window's frame can wait for it and both appear together.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { HealthWindowData, LiveSpanInput } from '../../../../shared/health/window';

export interface HealthDataState {
  data: HealthWindowData | null;
  /** The app is not the desktop app (web, tests): there is no health service. */
  unavailable: boolean;
  reload: () => void;
}

const cache = new Map<string, HealthWindowData>();
const keyOf = (date: string, rangeDays: number): string => `${date}|${rangeDays}`;

let ready = false;
const readySubs = new Set<() => void>();
function markReady(): void {
  if (ready) return;
  ready = true;
  readySubs.forEach((f) => f());
}
/** True once the first health answer arrived (or there is no health service). */
export function healthReady(): boolean {
  return ready || typeof window === 'undefined' || !window.krnl?.healthData;
}
export function onHealthReady(f: () => void): () => void {
  readySubs.add(f);
  return () => { readySubs.delete(f); };
}

export function useHealthData(date: string, rangeDays: number, live: LiveSpanInput | null = null): HealthDataState {
  const [data, setData] = useState<HealthWindowData | null>(() => cache.get(keyOf(date, rangeDays)) ?? null);
  const api = typeof window !== 'undefined' ? window.krnl : undefined;
  const unavailable = !api?.healthData;
  const seq = useRef(0);

  const reload = useCallback(() => {
    if (!api?.healthData) return;
    const mine = ++seq.current;
    const key = keyOf(date, rangeDays);
    const known = cache.get(key);
    if (known) setData(known);
    void api.healthData(date, rangeDays, live).then((d) => {
      cache.set(key, d as HealthWindowData);
      if (mine === seq.current) setData(d as HealthWindowData);
      markReady();
    }).catch(() => { markReady(); /* keep what is shown */ });
  }, [api, date, rangeDays, live?.start, live?.label, live?.tag]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const off = api?.onHealthChanged?.(reload);
    // a running session updates every minute (the main process caches and syncs every 5)
    const t = setInterval(reload, live ? 60_000 : 5 * 60_000);
    return () => { off?.(); clearInterval(t); };
  }, [api, reload, live]);

  return { data, unavailable, reload };
}
