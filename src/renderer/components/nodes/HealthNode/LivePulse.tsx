/**
 * Live heart rate in the Health window (health-biometrics F64, F65). The
 * Bluetooth reading changes every second, so only these small parts listen to
 * it: the readout beside the watch, its one-line form, the device card's line
 * and the live chart. When no reading came in the last 10 seconds they show
 * Google's reading with its age, without a word about it (F64).
 */

import { useEffect, useMemo, useState } from 'react';
import type { BaselineSummary } from '../../../../shared/health/engine';
import { calmAt, LIVE_STALE_MS, livePulseOf, liveTraceOf } from '../../../../shared/health/liveHr';
import type { Pulse } from '../../../../shared/health/pulse';
import { loadOf } from '../../../../shared/health/session';
import { useLiveHr } from '../../../store/healthLive';
import { PulseInline, PulseReadout } from './Pulse';

/** A tick every two seconds while `on`, so a reading that stops coming goes stale on screen. */
function useTick(on: boolean): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return undefined;
    const h = window.setInterval(() => setT(Date.now()), 2000);
    return () => window.clearInterval(h);
  }, [on]);
  return t;
}

/** The live reading (null unless readings are arriving now). Redraws on every reading. */
export function useLivePulse(baseline: BaselineSummary | null | undefined): Pulse | null {
  const samples = useLiveHr((s) => s.samples);
  const live = useLiveHr((s) => s.view.status === 'live');
  const tick = useTick(live || samples.length > 0);
  // a dropped link shows Google's reading at once, not the last Bluetooth one
  return useMemo(() => (live ? livePulseOf(samples, baseline, Math.max(tick, Date.now())) : null), [live, samples, baseline, tick]);
}

/** Readings are arriving now (changes rarely, safe for the whole window). */
export function useLiveOn(): boolean {
  const status = useLiveHr((s) => s.view.status);
  const at = useLiveHr((s) => s.view.at);
  const tick = useTick(status === 'live');
  return status === 'live' && at !== null && tick - at < LIVE_STALE_MS + 2000;
}

/**
 * The effort now from the last 30 seconds of readings, rounded to 5 so the
 * window redraws only when it moves; null when nothing is live.
 */
export function useLiveLoad(baseline: BaselineSummary | null | undefined): number | null {
  const on = useLiveOn();
  return useLiveHr((s) => {
    if (!on) return null;
    const last = s.samples[s.samples.length - 1];
    if (!last) return null;
    const calm = calmAt(baseline, last.t);
    if (calm === null) return null;
    const recent = s.samples.filter((x) => x.t > last.t - 30_000);
    const mean = recent.reduce((a, x) => a + x.bpm, 0) / recent.length;
    return Math.round(loadOf(mean - calm) / 5) * 5;
  });
}

/** The session's effort from the per-second readings, redrawn every five readings. */
export function useLiveTrace(sessionStart: number | null, baseline: BaselineSummary | null | undefined): Array<[number, number]> {
  const step = useLiveHr((s) => Math.floor(s.samples.length / 5));
  return useMemo(() => (sessionStart === null ? [] : liveTraceOf(useLiveHr.getState().samples, sessionStart, baseline)), [step, sessionStart, baseline]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The readout beside the watch: live when the watch is sending, else Google's newest reading with its age. */
export function PulseNow({ cloud, baseline, inline = false, className }: { cloud: Pulse | null | undefined; baseline: BaselineSummary | null | undefined; inline?: boolean; className?: string }): JSX.Element | null {
  const live = useLivePulse(baseline);
  const p = live ?? cloud ?? null;
  if (!p) return null;
  return inline ? <PulseInline pulse={p} /> : <PulseReadout pulse={p} {...(className ? { className } : {})} />;
}
