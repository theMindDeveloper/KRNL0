// Loads what the Health window draws (IPC health:data) and reloads it when the
// health service stores new data (health:changed) and every five minutes.
//
// The last answer for each day and range is kept here, outside React, so a
// window that mounts again (shown after it was hidden, a layout switch, Station
// <-> Free) draws its content in its first frame and asks for a newer one only
// once that frame is on screen. `warmHealth` gets the first answer while the
// app is idle, so also the first opening has it. `healthReady` says when the
// first answer came, so the window's frame can wait for it and both appear together.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { HealthWindowData, LiveSpanInput } from '../../../../shared/health/window';
import { localYMD } from '../../../../shared/ymd';

export interface HealthDataState {
  data: HealthWindowData | null;
  /** The app is not the desktop app (web, tests): there is no health service. */
  unavailable: boolean;
  reload: () => void;
}

interface Known { data: HealthWindowData; at: number; live: string }
const cache = new Map<string, Known>();
const keyOf = (date: string, rangeDays: number): string => `${date}|${rangeDays}`;
const liveKeyOf = (live: LiveSpanInput | null): string => (live ? `${live.start}|${live.label}|${live.tag}` : '');
/** An answer this fresh is not asked for again when the window opens. */
const FRESH_MS = 20_000;
/** Long enough for the window to be drawn and its opening to have settled. */
const AFTER_DRAWN_MS = 400;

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

/** Asks for today once, ahead of the window (App, when idle). */
export function warmHealth(rangeDays: number): void {
  const api = typeof window !== 'undefined' ? window.krnl : undefined;
  const date = localYMD(new Date());
  const key = keyOf(date, rangeDays);
  if (!api?.healthData || cache.has(key)) return;
  void api.healthData(date, rangeDays, null).then((d) => {
    if (!cache.has(key)) cache.set(key, { data: d as HealthWindowData, at: Date.now(), live: '' });
    markReady();
  }).catch(() => undefined);
}

export function useHealthData(date: string, rangeDays: number, live: LiveSpanInput | null = null): HealthDataState {
  const [data, setData] = useState<HealthWindowData | null>(() => cache.get(keyOf(date, rangeDays))?.data ?? null);
  const api = typeof window !== 'undefined' ? window.krnl : undefined;
  const unavailable = !api?.healthData;
  const seq = useRef(0);

  const reload = useCallback(() => {
    if (!api?.healthData) return;
    const mine = ++seq.current;
    const key = keyOf(date, rangeDays);
    void api.healthData(date, rangeDays, live).then((d) => {
      cache.set(key, { data: d as HealthWindowData, at: Date.now(), live: liveKeyOf(live) });
      if (mine === seq.current) setData(d as HealthWindowData);
      markReady();
    }).catch(() => { markReady(); /* keep what is shown */ });
  }, [api, date, rangeDays, live?.start, live?.label, live?.tag]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const known = cache.get(keyOf(date, rangeDays));
    if (!known) { reload(); return undefined; }
    setData(known.data);
    if (known.live === liveKeyOf(live) && Date.now() - known.at < FRESH_MS) return undefined;
    const t = setTimeout(reload, AFTER_DRAWN_MS);
    return () => clearTimeout(t);
  }, [reload]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const off = api?.onHealthChanged?.(reload);
    // a running session updates every minute (the main process caches and syncs every 5)
    const t = setInterval(reload, live ? 60_000 : 5 * 60_000);
    return () => { off?.(); clearInterval(t); };
  }, [api, reload, live]);

  return { data, unavailable, reload };
}
