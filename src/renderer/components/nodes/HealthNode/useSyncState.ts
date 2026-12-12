// health-biometrics F53: the sync button's state. The main process tells the
// window when any sync begins and ends (Sync now, the 15-minute one, the
// 5-minute one while a session runs), so the button spins for every sync and
// says how each one ended.

import { useCallback, useEffect, useRef, useState } from 'react';

export interface SyncView {
  running: boolean;
  /** When the sync began (ms). */
  since: number;
  ok?: boolean;
  message?: string;
  /** The sync ended in the last few seconds: the button shows the result. */
  fresh: boolean;
  /** When it ended (ms), once it has. */
  endedAt?: number;
}

const asState = (s: unknown): Omit<SyncView, 'fresh'> | null => {
  if (!s || typeof s !== 'object') return null;
  const o = s as Record<string, unknown>;
  if (typeof o['running'] !== 'boolean' || typeof o['since'] !== 'number') return null;
  return {
    running: o['running'], since: o['since'],
    ...(typeof o['ok'] === 'boolean' ? { ok: o['ok'] } : {}),
    ...(typeof o['message'] === 'string' ? { message: o['message'] } : {}),
  };
};

/** How long the result stays on the button after a sync ends. */
export const SYNC_RESULT_MS = 3000;

export function useSyncState(onEnded: (s: SyncView) => void): [SyncView | null, () => void] {
  const [view, setView] = useState<SyncView | null>(null);
  const ended = useRef(onEnded); ended.current = onEnded;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const apply = useCallback((raw: unknown, initial = false) => {
    const s = asState(raw); if (!s) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const fresh = !s.running && !initial;
    const v: SyncView = { ...s, fresh, ...(s.running ? {} : { endedAt: Date.now() }) };
    setView(v);
    if (fresh) {
      ended.current(v);
      timer.current = setTimeout(() => setView((p) => (p && !p.running ? { ...p, fresh: false } : p)), SYNC_RESULT_MS);
    }
  }, []);
  useEffect(() => {
    const api = window.krnl;
    void api?.healthSyncState?.().then((s) => apply(s, true));
    const off = api?.onHealthSyncState?.((s) => apply(s));
    return () => { off?.(); if (timer.current) clearTimeout(timer.current); };
  }, [apply]);
  const start = useCallback(() => {
    const api = window.krnl;
    if (!api?.healthSync) return;
    // shown at once; the main process confirms it (or says one was already running)
    setView((p) => ({ running: true, since: p?.running ? p.since : Date.now(), fresh: false }));
    void api.healthSync().then((r) => {
      // a bridge without sync events (older builds): end it from the answer
      if (!api.onHealthSyncState) apply({ running: false, since: Date.now(), ok: r.ok, message: r.message });
    }).catch((e: unknown) => apply({ running: false, since: Date.now(), ok: false, message: String(e) }));
  }, [apply]);
  return [view, start];
}

/** F56: what the watch light shows from the sync, first match wins: a failure (until seen), a running sync, a sync that just ended well; null hands back to the normal light. */
export function ledStatusOf(sync: SyncView | null, errorSeen: boolean): 'error' | 'sync' | 'saved' | null {
  if (!sync) return null;
  if (!sync.running && sync.ok === false && !errorSeen) return 'error';
  if (sync.running) return 'sync';
  if (sync.fresh && sync.ok) return 'saved';
  return null;
}
