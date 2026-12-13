/**
 * The live heart rate setup (health-biometrics F64), in the style of the
 * Google Health setup: one step at a time with a picture, Back / Next and a
 * progress bar, no links. 1: turn on Share heart rate in the Google Health app
 * (Always visible on). 2: pick the watch from an app-styled list of watches
 * sharing heart rate nearby; KRNL0 connects to test it and moves on by itself
 * when the first reading comes. 3: done, with the reading live.
 */

import { useEffect, useRef, useState } from 'react';
import type { BaselineSummary } from '../../../../shared/health/engine';
import type { LiveDevice } from '../../../../shared/health/liveHr';
import { useLiveHr } from '../../../store/healthLive';
import { LinkArt, ShareArt } from './LiveArt';
import { useLivePulse } from './LivePulse';
import { PulseReadout } from './Pulse';
import { HIcon } from './icons';

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
const STEPS = ['Share heart rate', 'Pick your watch', 'Done'] as const;
/** After this long with no watch in the list, the step says what to check. */
const HINT_MS = 25_000;

export function LiveSetup({ step, set, onNote, baseline }: { step: number; set: (s: number | null) => void; onNote: (m: string) => void; baseline: BaselineSummary | null | undefined }): JSX.Element {
  const api = window.krnl;
  const found = useLiveHr((s) => s.found);
  const status = useLiveHr((s) => s.view.status);
  const picked = useLiveHr((s) => s.view.device?.name ?? null);
  const pickedId = useLiveHr((s) => s.view.device?.id ?? null);
  const bpm = useLiveHr((s) => s.view.bpm);
  const fake = useLiveHr((s) => s.view.fake);
  const pulse = useLivePulse(baseline);
  const [chosen, setChosen] = useState<LiveDevice | null>(null);
  const [hint, setHint] = useState(false);
  const [round, setRound] = useState(0);
  const chosenAt = useRef(0);

  // the setup holds the watch while it is open; closing it lets go (unless a session wants it)
  useEffect(() => () => { void api?.healthLive?.('endTest'); }, [api]);

  // step 2: look for watches sharing heart rate
  useEffect(() => {
    if (step !== 2) return undefined;
    setChosen(null); setHint(false);
    useLiveHr.setState({ found: [] });
    void api?.healthLive?.('scan');
    const t = window.setTimeout(() => setHint(true), HINT_MS);
    return () => window.clearTimeout(t);
  }, [step, round, api]);

  // the first reading from the chosen watch moves on by itself
  useEffect(() => {
    // F83: the chosen watch itself (its id: another may share the name) sent a reading after the choice
    if (step === 2 && chosen && pickedId === chosen.id && bpm !== null && status === 'live') set(3);
  }, [step, chosen, pickedId, bpm, status, set]);

  // a chosen watch that sends nothing in 20 s: say what to try
  const [noData, setNoData] = useState(false);
  useEffect(() => {
    if (!chosen) { setNoData(false); return undefined; }
    chosenAt.current = Date.now();
    const t = window.setTimeout(() => setNoData(true), 20_000);
    return () => window.clearTimeout(t);
  }, [chosen]);

  const choose = (d: LiveDevice): void => { setChosen(d); void api?.healthLive?.('choose', d); };
  const again = (): void => { setRound((r) => r + 1); };

  const progress = (
    <div className="hw-setup-prog" role="progressbar" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={step} aria-label="Setup progress">
      {STEPS.map((x, i) => <i key={x} className={i + 1 < step ? 'done' : i + 1 === step ? 'now' : ''} />)}
    </div>
  );
  const close = (msg?: string): void => { if (msg) onNote(msg); set(null); };

  let body: JSX.Element;
  let foot: JSX.Element;
  if (step <= 1) {
    body = (
      <div className="hw-body hw-v-setup" data-testid="health-live-setup">
        {progress}
        <div className="hw-setup-head"><span className="hw-setup-k">Step 1 of 3</span><h2>Turn on Share heart rate</h2><p>On your phone, open Google Health. Tap Connections, then your Fitbit Air, then Share heart rate, and turn on Always visible, so KRNL0 finds the watch when a session starts.</p></div>
        <div className="hw-setup-pic"><ShareArt /></div>
        <p className="hw-setup-note"><HIcon name="battery" size={14} />Sharing uses some of the watch's battery. KRNL0 only listens while a session runs.</p>
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action nodrag" onClick={(e) => { stop(e); close(); }} onMouseDown={stop}>Cancel</button>
        <button type="button" className="kw-action kw-action--primary nodrag" onClick={(e) => { stop(e); set(2); }} onMouseDown={stop}>Next<HIcon name="right" size={14} className="hw-arrow" /></button>
      </div>
    );
  } else if (step === 2) {
    const looking = !chosen;
    body = (
      <div className="hw-body hw-v-setup hw-lhr-pick" data-testid="health-live-setup">
        {progress}
        <div className="hw-setup-head"><span className="hw-setup-k">Step 2 of 3</span><h2>Pick your watch</h2><p>Keep the watch near this computer. Watches sharing heart rate show here.</p></div>
        <div className="hw-setup-pic"><LinkArt /></div>
        <div className="hw-lhr-list" role="list" aria-label="Watches sharing heart rate">
          {found.map((d) => {
            const isChosen = chosen?.id === d.id;
            return (
              <button key={d.id} type="button" role="listitem" className="hw-lhr-dev nodrag" aria-pressed={isChosen} disabled={!!chosen && !isChosen} onClick={(e) => { stop(e); if (!chosen) choose(d); }} onMouseDown={stop}>
                <HIcon name="watch" size={16} />
                <span className="hw-lhr-name">{d.name}</span>
                <span className="hw-lhr-act">{isChosen ? (status === 'live' && bpm !== null ? `${bpm} bpm` : 'Connecting…') : found.length === 1 ? 'Nearby' : 'Use this watch'}</span>
              </button>
            );
          })}
          {looking && found.length === 0 && <span className="hw-setup-watch" role="status"><i />{hint ? 'No watch yet. Is Share heart rate on, with Always visible?' : 'Looking for your watch…'}</span>}
          {chosen && noData && <p className="hw-setup-err" role="alert">No heart rate came yet. If Windows asks to pair, allow it. Or pair the watch once in Windows Settings, under Bluetooth and devices, then look again.</p>}
        </div>
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action nodrag" aria-label="Back" onClick={(e) => { stop(e); set(1); }} onMouseDown={stop}><HIcon name="left" size={14} /><span className="hw-tl">Back</span></button>
        <button type="button" className={`kw-action nodrag${found.length === 1 && !chosen ? '' : ' kw-action--primary'}`} aria-label="Look again" title="Look again" onClick={(e) => { stop(e); again(); }} onMouseDown={stop}><HIcon name="sync" size={14} /><span className={found.length === 1 && !chosen ? 'hw-tlo' : undefined}>Look again</span></button>
        {found.length === 1 && !chosen && <button type="button" className="kw-action kw-action--primary nodrag" onClick={(e) => { stop(e); choose(found[0]!); }} onMouseDown={stop}>Use this watch<HIcon name="right" size={14} className="hw-arrow" /></button>}
      </div>
    );
  } else {
    body = (
      <div className="hw-body hw-v-setup hw-setup-done hw-lhr-done" data-testid="health-live-setup">
        <span className="hw-setup-ok"><HIcon name="check" size={22} /></span>
        <div className="hw-setup-head"><h2>Live heart rate is on</h2><p>When a session starts, KRNL0 connects to {picked ?? 'your watch'} and reads your heart rate every second. It lets go when you pause or stop. If the link drops, it tries again on its own.</p></div>
        {pulse ? <PulseReadout pulse={pulse} className="hw-lhr-big" /> : <span className="hw-setup-watch"><i />Waiting for the next reading…</span>}
        {fake && <span className="hw-muted">Fake source (development)</span>}
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action kw-action--primary nodrag" onClick={(e) => { stop(e); close(); }} onMouseDown={stop}>Done</button>
      </div>
    );
  }
  return <>{body}{foot}</>;
}
