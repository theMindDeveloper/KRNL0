/**
 * Not connected, and the guided setup (health-biometrics F45-F50, owner
 * 2026-12-11: "show the user all the steps and then do the steps with him step
 * by step, showing him some images"). One calm intro; then an overview of the
 * steps; then one step at a time with a picture of the Google page and the
 * thing to click ringed, what to type with copy buttons, Open this page,
 * Back / Next and a progress bar. The key-file step watches Downloads and moves
 * on by itself. It ends with Connect and the first sync. Errors in plain words.
 * Footers are the frame standard (kw-foot, kw-action).
 */

import { useEffect, useRef, useState } from 'react';
import { SETUP_STEPS, withProject } from '../../../../shared/health/setupSteps';
import { AirStill } from './AirStill';
import { ConsoleArt } from './ConsoleArt';
import { HIcon } from './icons';

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
type Res = { ok: boolean; message: string; reason?: string };

/** What a failed connect means, in plain words (never the technical message). */
export function plainError(r: Res): string {
  switch (r.reason) {
    case 'notSetUp': return 'KRNL0 does not have your key yet. The last step picks it up from Downloads.';
    case 'signIn': return 'The Google sign-in did not finish. Press Connect to try again.';
    case 'notLinked': return 'Google has no health data for this account yet. Open the Google Health (Fitbit) app on your phone once with this account, then press Connect again.';
    case 'scope': return 'Some health data was not allowed. Press Connect again and tick every box Google shows.';
    default: return 'Google did not answer just now. Try again in a minute.';
  }
}

export function SetupIntro({ stage }: { stage: 'lime' | 'dark' }): JSX.Element {
  return (
    <div className="hw-body hw-v-intro" data-testid="health-intro">
      <div className={`hw-intro-air hw-stage-${stage}`}><AirStill /></div>
      <div className="hw-intro-text">
        <h2>See what your work does to your body</h2>
        <p>Connect a Fitbit through Google Health. KRNL0 shows how hard each work session is on you, when your hours are calmest, and when a real break is due.</p>
        <div className="hw-factsrow"><span><HIcon name="lock" size={14} />Stays on this computer</span><span><HIcon name="watch" size={14} />Fitbit Air and other Fitbits</span></div>
      </div>
    </div>
  );
}

export interface SetupState { step: number; project: string | null }

/** Step numbers: 0 overview, 1-6 the steps, 7 connect, 8 the first sync. */
export const CONNECT_STEP = SETUP_STEPS.length + 1;
export const SYNC_STEP = SETUP_STEPS.length + 2;

export interface WizardProps {
  state: SetupState;
  set: (s: SetupState | null) => void;
  onNote: (m: string) => void;
}

export function SetupWizard({ state, set, onNote }: WizardProps): JSX.Element {
  const api = window.krnl;
  const { step, project } = state;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [gc, setGc] = useState<{ installed: boolean; account: string | null } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const stepStart = useRef(Date.now());
  const go = (n: number): void => { setErr(null); stepStart.current = Date.now(); set({ step: n, project }); };
  useEffect(() => { if (step === 0) void api?.healthGcloud?.().then(setGc).catch(() => setGc(null)); }, [step, api]);

  // the key step: watch Downloads for a key newer than this step, and move on by itself
  const s = step >= 1 && step <= SETUP_STEPS.length ? SETUP_STEPS[step - 1]! : null;
  useEffect(() => {
    if (s?.id !== 'file' || !api?.healthFindClient) return undefined;
    let live = true;
    const since = stepStart.current - 10 * 60_000; // a key downloaded during step 5 counts
    const tick = async (): Promise<void> => {
      const r = await api.healthFindClient!(since).catch(() => ({ ok: false, message: '' }));
      if (!live) return;
      if (r.ok) { onNote('KRNL0 found your key.'); go(CONNECT_STEP); }
    };
    void tick();
    const t = setInterval(() => { void tick(); }, 2500);
    return () => { live = false; clearInterval(t); };
  }, [s?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = (label: string, value: string): void => {
    void navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopied(label); window.setTimeout(() => setCopied((c) => (c === label ? null : c)), 1600);
  };
  const open = (url: string): void => { void api?.healthOpenConsole?.(withProject(url, project)); };
  const byGcloud = async (): Promise<void> => {
    setBusy(true); setErr(null);
    const r: { ok: boolean; message: string; project?: string } | undefined = await api?.healthGcloudSetup?.().catch(() => ({ ok: false, message: 'gcloud did not answer. Do steps 1 and 2 in the browser.' }));
    setBusy(false);
    if (r?.ok) { onNote(r.message); stepStart.current = Date.now(); set({ step: 3, project: r.project ?? null }); }
    else setErr(r?.message ?? 'gcloud did not answer. Do steps 1 and 2 in the browser.');
  };
  const connect = async (): Promise<void> => {
    setBusy(true); setErr(null);
    const r = (await api?.healthConnect?.('own').catch(() => ({ ok: false, message: '' }))) as Res | undefined;
    setBusy(false);
    if (r?.ok) go(SYNC_STEP); else setErr(plainError(r ?? { ok: false, message: '' }));
  };

  const progress = (
    <div className="hw-setup-prog" role="progressbar" aria-valuemin={0} aria-valuemax={SETUP_STEPS.length} aria-valuenow={Math.min(step, SETUP_STEPS.length)} aria-label="Setup progress">
      {SETUP_STEPS.map((x, i) => <i key={x.id} className={i + 1 < step || step >= CONNECT_STEP ? 'done' : i + 1 === step ? 'now' : ''} />)}
    </div>
  );

  let body: JSX.Element;
  let foot: JSX.Element;
  if (step === 0) {
    body = (
      <div className="hw-body hw-v-setup hw-setup-over" data-testid="health-setup">
        <div className="hw-setup-head"><h2>Set up Google Health</h2><p>About 5 minutes, once. You make a small Google project of your own, so your health data goes from Google to this computer and nowhere else.</p></div>
        <ol className="hw-setup-list">
          {SETUP_STEPS.map((x, i) => <li key={x.id}><span className="hw-num">{i + 1}</span><span>{x.title}</span></li>)}
        </ol>
        <p className="hw-setup-note"><HIcon name="watch" size={14} />Before you start: open the Google Health (Fitbit) app on your phone once, with the same Google account.</p>
        {gc?.installed && <button type="button" className="kw-action hw-setup-gc nodrag" disabled={busy} onClick={(e) => { stop(e); void byGcloud(); }} onMouseDown={stop}><HIcon name="zap" size={14} />{busy ? 'Working on steps 1 and 2…' : 'Do steps 1 and 2 for me (gcloud)'}</button>}
        {err && <p className="hw-setup-err" role="alert">{err}</p>}
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action nodrag" onClick={(e) => { stop(e); set(null); }} onMouseDown={stop}>Cancel</button>
        <button type="button" className="kw-action kw-action--primary nodrag" onClick={(e) => { stop(e); go(1); }} onMouseDown={stop}>Start<HIcon name="right" size={14} className="hw-arrow" /></button>
      </div>
    );
  } else if (s) {
    const watching = s.id === 'file';
    body = (
      <div className="hw-body hw-v-setup" data-testid="health-setup">
        {progress}
        <div className="hw-setup-head"><span className="hw-setup-k">Step {step} of {SETUP_STEPS.length}</span><h2>{s.title}</h2><p>{s.text}</p></div>
        <div className="hw-setup-pic"><ConsoleArt step={s.id} /></div>
        {(s.copy.length > 0 || s.links.length > 1 || watching) && (
          <div className="hw-setup-do">
            {s.copy.map((c) => (
              <button key={c.label} type="button" className="kw-action hw-copy nodrag" onClick={(e) => { stop(e); copy(c.label, c.value); }} onMouseDown={stop} title={`Copy: ${c.value}`} aria-label={`Copy ${c.label}`}>
                <span className="hw-copy-k">{c.label}</span><span className="hw-copy-v">{c.display ?? c.value}</span><span className="hw-copy-b">{copied === c.label ? <><HIcon name="check" size={13} /><span>Copied</span></> : <><HIcon name="file" size={13} /><span>Copy</span></>}</span>
              </button>
            ))}
            {s.links.length > 1 && s.links.map((l) => <button key={l.url} type="button" className="kw-action nodrag" title={l.label} onClick={(e) => { stop(e); open(l.url); }} onMouseDown={stop}><HIcon name="link" size={14} />{l.label.replace(/^Open /, '')}</button>)}
            {watching && <span className="hw-setup-watch" role="status"><i />Watching your Downloads folder…</span>}
          </div>
        )}
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action nodrag" aria-label="Back" onClick={(e) => { stop(e); go(step - 1); }} onMouseDown={stop}><HIcon name="left" size={14} /><span className="hw-tl">Back</span></button>
        {s.links.length === 1 && <button type="button" className="kw-action nodrag" aria-label="Open this page" title="Open this page" onClick={(e) => { stop(e); open(s.links[0]!.url); }} onMouseDown={stop}><HIcon name="link" size={14} /><span className="hw-tlo">Open this page</span></button>}
        {watching
          ? <button type="button" className="kw-action kw-action--primary nodrag" onClick={(e) => { stop(e); void api?.healthFindClient?.().then((r) => (r.ok ? go(CONNECT_STEP) : setErr('No key in Downloads yet. Download it in step 5 (Download JSON), then come back.'))); }} onMouseDown={stop}>Find it now</button>
          : <button type="button" className="kw-action kw-action--primary nodrag" onClick={(e) => { stop(e); go(step + 1); }} onMouseDown={stop}>Next<HIcon name="right" size={14} className="hw-arrow" /></button>}
      </div>
    );
    if (err) body = <>{body}<p className="hw-setup-err hw-setup-err-float" role="alert">{err}</p></>;
  } else if (step === CONNECT_STEP) {
    body = (
      <div className="hw-body hw-v-setup hw-setup-done" data-testid="health-setup">
        {progress}
        <span className="hw-setup-ok"><HIcon name="check" size={22} /></span>
        <div className="hw-setup-head"><h2>Your key is in. Connect.</h2><p>Your browser opens Google's sign-in. Google will say it has not verified this app: it is your own app, so choose Advanced, then Go to KRNL0, and allow every box.</p></div>
        {err && <p className="hw-setup-err" role="alert">{err}</p>}
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action nodrag" aria-label="Back" onClick={(e) => { stop(e); go(SETUP_STEPS.length - 1); }} onMouseDown={stop}><HIcon name="left" size={14} /><span className="hw-tl">Back</span></button>
        <button type="button" className="kw-action kw-action--primary nodrag" disabled={busy} onClick={(e) => { stop(e); void connect(); }} onMouseDown={stop}><HIcon name="cloud" size={15} />{busy ? 'Waiting for Google…' : 'Connect'}</button>
      </div>
    );
  } else {
    body = (
      <div className="hw-body hw-v-setup hw-setup-done" data-testid="health-setup">
        <span className="hw-setup-ok"><HIcon name="sync" size={22} /></span>
        <div className="hw-setup-head"><h2>Connected. Reading your last 14 days…</h2><p>This takes a minute and runs in the background. Your sessions show here as soon as it is done.</p></div>
        <div className="hw-setup-sync" role="progressbar" aria-label="First sync"><i /></div>
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action kw-action--primary nodrag" onClick={(e) => { stop(e); set(null); }} onMouseDown={stop}>Done</button>
      </div>
    );
  }
  return <>{body}{foot}</>;
}
