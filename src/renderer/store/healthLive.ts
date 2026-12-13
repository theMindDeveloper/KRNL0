// Live heart rate over Bluetooth, the window's half (health-biometrics
// F63-F69). Installed once for the whole app, not in the Health window: the
// window can be hidden while a session runs.
//
//  1. Tells the main process whether the timer runs (it connects on running
//     and lets go on pause, a break or stop), at start and on every change.
//  2. (0.21.1: the radio, Web Bluetooth, runs in its own hidden window now,
//     src/renderer/radio/, so the main process can replace it when stuck.)
//  3. Keeps the newest view and this session's readings in a small store read
//     only by the heart-rate readout and the live chart, so the rest of the
//     Health window does not redraw every second.

import { create } from 'zustand';
import { useBoardStore } from './boardStore';
import { MAX_SESSION_SAMPLES, OFF_VIEW, type LiveDevice, type LiveSample, type LiveView } from '../../shared/health/liveHr';

interface LiveState { view: LiveView; samples: LiveSample[]; found: LiveDevice[] }

export const useLiveHr = create<LiveState>(() => ({ view: OFF_VIEW, samples: [], found: [] }));

const isView = (v: unknown): v is LiveView => !!v && typeof v === 'object' && typeof (v as LiveView).status === 'string';
const isSample = (v: unknown): v is LiveSample => !!v && typeof v === 'object' && typeof (v as LiveSample).t === 'number' && typeof (v as LiveSample).bpm === 'number';
const isDevices = (v: unknown): v is LiveDevice[] => Array.isArray(v) && v.every((d) => d && typeof d.id === 'string' && typeof d.name === 'string');

// The radio itself (Web Bluetooth) runs in its own hidden window: src/renderer/radio/.
export { makeWebBluetoothRadio, type LiveRadioApi } from '../radio/webBluetoothRadio';

// ── install ──────────────────────────────────────────────────────────────────

const pomoRunning = (board: ReturnType<typeof useBoardStore.getState>['board']): boolean =>
  (board?.nodes.find((n) => n.kind === 'pomo' && n.isMother)?.state as { status?: string } | undefined)?.status === 'running';

let installed: (() => void) | null = null;

export function installHealthLive(): () => void {
  if (installed) return installed;
  const api = window.krnl;
  if (!api?.healthLive) { installed = () => { installed = null; }; return installed; }
  const offs: Array<() => void> = [];
  offs.push(api.onHealthLive?.((v) => {
    if (!isView(v)) return;
    useLiveHr.setState((s) => ({ view: v, samples: v.status === 'off' || v.status === 'waiting' ? [] : s.samples }));
  }) ?? (() => undefined));
  offs.push(api.onHealthLiveSample?.((smp) => {
    if (!isSample(smp)) return;
    useLiveHr.setState((s) => {
      const next = s.samples.length >= MAX_SESSION_SAMPLES ? s.samples.slice(-MAX_SESSION_SAMPLES + 1) : s.samples.slice();
      next.push(smp);
      return { samples: next };
    });
  }) ?? (() => undefined));
  offs.push(api.onHealthLiveFound?.((l) => { if (isDevices(l)) useLiveHr.setState({ found: l }); }) ?? (() => undefined));
  void api.healthLive('view').then((v) => { if (isView(v)) useLiveHr.setState({ view: v }); }).catch(() => undefined);
  void api.healthLive('samples').then((l) => { if (Array.isArray(l)) useLiveHr.setState({ samples: l.filter(isSample) }); }).catch(() => undefined);

  // F83: a reload (Ctrl+R) while the setup was open leaves nothing open in main
  void api.healthLive('endTest').catch(() => undefined);

  // the timer's state, now and on every change. F83: nothing is reported until a board is loaded:
  // a reload during a session would otherwise say "not running" and end the session's chart
  const first = useBoardStore.getState().board;
  let running: boolean | null = first ? pomoRunning(first) : null;
  if (running !== null) api.healthLiveSession?.(running);
  offs.push(useBoardStore.subscribe((state) => {
    try {
      if (!state.board) return;
      const r = pomoRunning(state.board);
      if (r !== running) { running = r; api.healthLiveSession?.(r); }
    } catch { /* never break the store */ }
  }));

  installed = () => { for (const off of offs) off(); installed = null; };
  return installed;
}
