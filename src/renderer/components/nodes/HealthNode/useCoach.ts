// The study coach's answer for the Health window (Decision 75, IPC coach:get).
// Reloads when health data changes, every minute, and after an answer the
// window sends through `krnl coach …` (sys:run).

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoachOutput } from '../../../../shared/coach';
import type { LiveSpanInput } from '../../../../shared/health/window';

/** The last answer, kept outside React: a window shown again has it at once and asks again after it is drawn. */
let last: CoachOutput | null = null;
const AFTER_DRAWN_MS = 500;

export interface CoachState {
  out: CoachOutput | null;
  reload: () => void;
  /** Answer through the CLI (rule 8): `krnl coach try|dismiss|rate …`; returns its message. */
  act: (argv: string[]) => Promise<{ ok: boolean; message: string }>;
}

/** `inView`: the Coach view is open (a natural moment for the day's idea, even while a block runs). */
export function useCoach(live: LiveSpanInput | null, inView = false): CoachState {
  const [out, setOut] = useState<CoachOutput | null>(() => last);
  const api = typeof window !== 'undefined' ? window.krnl : undefined;
  const seq = useRef(0);
  const reload = useCallback(() => {
    if (!api?.coachGet) return;
    const mine = ++seq.current;
    void api.coachGet(live && !inView ? 'in-block' : 'open', live ? { start: live.start, label: live.label, tag: live.tag } : null)
      .then((d) => { last = d as CoachOutput; if (mine === seq.current) setOut(last); })
      .catch(() => { /* keep what is shown */ });
  }, [api, inView, live?.start, live?.label, live?.tag]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setTimeout(reload, last ? AFTER_DRAWN_MS : 60);
    return () => clearTimeout(t);
  }, [reload]);
  useEffect(() => {
    const off = api?.onHealthChanged?.(reload);
    const t = setInterval(reload, 60_000);
    return () => { off?.(); clearInterval(t); };
  }, [api, reload]);
  const act = useCallback(async (argv: string[]) => {
    const r = api?.sysRun ? await api.sysRun(argv).catch((e: unknown) => ({ ok: false, message: String(e) })) : { ok: false, message: 'Answer the coach in the KRNL0 desktop app: it does what you choose there.' };
    reload();
    return r;
  }, [api, reload]);
  return { out, reload, act };
}
