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
import { BEFORE_YOU_START, SETUP_STEPS, withProject } from '../../../../shared/health/setupSteps';
import { aiSetupPrompt, aiStepWords, isAiStep, type AiLogEntry, type AiOs } from '../../../../shared/health/aiSetup';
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

/** Step numbers: 0 overview, 1-4 the steps, 5 connect, 6 the first sync; AI_STEP: "Let my AI help". */
export const CONNECT_STEP = SETUP_STEPS.length + 1;
export const SYNC_STEP = SETUP_STEPS.length + 2;
export const AI_STEP = 99;

/** F87: the AI's log as a fixed checklist of the six steps (it never grows, so it always fits). */
const AI_ROWS: ReadonlyArray<readonly [AiLogEntry['step'], string]> = [
  ['twostep', '2-Step Verification'], ['personal', 'Your personal key'], ['api', 'Google Health API'],
  ['key', 'Key handed to KRNL0'], ['connect', 'Google sign-in'], ['done', 'Connected'],
];
type AiRow = { step: string; label: string; state: 'todo' | 'done' | 'now' | 'wait'; note?: string; at?: number };
export function aiRows(log: readonly AiLogEntry[]): AiRow[] {
  const idx = (st: string): number => AI_ROWS.findIndex(([k]) => k === st);
  let now = -1; const at: Record<number, number> = {};
  for (const e of log) { const i = idx(e.step); if (i >= 0) { now = Math.max(now, i); at[i] = e.at; } }
  const last = log[log.length - 1];
  const waiting = !!last && (last.step === 'user' || last.step === 'stuck');
  const allDone = last?.step === 'done';
  const cur = waiting ? Math.max(now, 0) : now;
  const note = [...log].reverse().find((e) => e.note)?.note;
  return AI_ROWS.map(([step, label], i) => {
    const state: AiRow['state'] = allDone || i < cur ? 'done' : i === cur ? (waiting ? 'wait' : 'now') : 'todo';
    return { step, label, state, ...(i === cur && note && !allDone ? { note } : {}), ...(at[i] ? { at: at[i] } : {}) };
  });
}

/** This computer's system, for the prompt's path to `krnl`. */
const thisOs = (): AiOs => (/Windows/i.test(navigator.userAgent) ? 'win' : /Mac/i.test(navigator.userAgent) ? 'mac' : 'linux');
const hhmm = (t: number): string => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** F86: the AI tool's log, live (entries from main; never anything the AI did not report). */
function useAiLog(on: boolean): AiLogEntry[] {
  const api = window.krnl;
  const [log, setLog] = useState<AiLogEntry[]>([]);
  useEffect(() => {
    if (!on) return undefined;
    const keep = (list: Array<{ at: number; step: string; agent?: string; note?: string }>): void => setLog(list.filter((e): e is AiLogEntry => isAiStep(e.step)));
    void api?.healthSetupLog?.().then(keep).catch(() => undefined);
    return api?.onHealthSetupLog?.(keep) ?? undefined;
  }, [on, api]);
  return log;
}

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
  const [copied, setCopied] = useState<string | null>(null);
  const stepStart = useRef(Date.now());
  const go = (n: number): void => { setErr(null); stepStart.current = Date.now(); set({ step: n, project }); };

  // the key step: watch Downloads for a key newer than this step, and move on by itself
  const s = step >= 1 && step <= SETUP_STEPS.length ? SETUP_STEPS[step - 1]! : null;
  const watchKey = s?.id === 'file' || step === AI_STEP;
  const aiLog = useAiLog(step === AI_STEP);
  const last = aiLog[aiLog.length - 1];
  const aiOn = useRef(false); aiOn.current = step === AI_STEP;
  const aiCount = useRef(0); aiCount.current = aiLog.length;
  // the AI connected KRNL0 itself: on to the first sync
  useEffect(() => { if (step === AI_STEP && last?.step === 'done') go(SYNC_STEP); }, [step, last?.step]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!watchKey || !api?.healthFindClient) return undefined;
    let live = true;
    const since = stepStart.current - 30 * 60_000; // a key downloaded in an earlier step counts
    const tick = async (): Promise<void> => {
      const r = await api.healthFindClient!(since).catch(() => ({ ok: false, message: '' }));
      if (!live || !r.ok) return;
      live = false; clearInterval(t);
      onNote('KRNL0 found your key.');
      // an AI that is connected goes on to Connect itself; the person keeps watching its log
      if (!(aiOn.current && aiCount.current > 0)) go(CONNECT_STEP);
    };
    const t = setInterval(() => { void tick(); }, 2500);
    void tick();
    return () => { live = false; clearInterval(t); };
  }, [watchKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = (label: string, value: string): void => {
    void navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopied(label); window.setTimeout(() => setCopied((c) => (c === label ? null : c)), 1600);
  };
  const open = (url: string): void => { void api?.healthOpenConsole?.(withProject(url, project)); };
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
  const copyBtn = (label: string, value: string, text: string, testid?: string): JSX.Element => (
    <button type="button" className="hw-sx-dark nodrag" data-testid={testid} onClick={(e) => { stop(e); copy(label, value); }} onMouseDown={stop}>
      <HIcon name={copied === label ? 'check' : 'file'} size={15} />{copied === label ? 'Copied' : text}
    </button>
  );
  if (step === 0) {
    body = (
      <div className="hw-body hw-v-setup hw-sx-over" data-testid="health-setup">
        <div className="hw-sx-title"><h2>Set up Google Health</h2><p>About 3 minutes, once. Google makes a key that works only for you, so your data goes from Google to this computer. No website or domain needed.</p></div>
        <div className="hw-sx-choices">
          <button type="button" className="hw-sx-choice nodrag" style={{ ['--c' as string]: 'var(--hw-c-lime)' }} onClick={(e) => { stop(e); go(1); }} onMouseDown={stop}>
            <span className="hw-sx-ctop"><b>Do it myself</b><HIcon name="user" size={22} /></span>
            <span className="hw-sx-csub">Four steps in your browser. Each one shows every click.</span>
            <ol className="hw-sx-csteps">{SETUP_STEPS.map((x, i) => <li key={x.id}><i>{i + 1}</i><span>{x.title}</span></li>)}</ol>
            <span className="hw-sx-cgo">Start<HIcon name="right" size={14} /></span>
          </button>
          <button type="button" className="hw-sx-choice nodrag" data-testid="health-setup-ai" style={{ ['--c' as string]: 'var(--hw-c-peri)' }} onClick={(e) => { stop(e); go(AI_STEP); }} onMouseDown={stop}>
            <span className="hw-sx-ctop"><b>Let my AI help</b><HIcon name="bot" size={22} /></span>
            <span className="hw-sx-csub">Claude Code, Codex or another AI tool on this computer does it with you, and clicks through Google for you if it can use your browser.</span>
            <ol className="hw-sx-csteps"><li><i>1</i><span>Copy one prompt</span></li><li><i>2</i><span>Paste it into your AI</span></li><li><i>3</i><span>Watch it work here</span></li></ol>
            <span className="hw-sx-cgo">Get the prompt<HIcon name="right" size={14} /></span>
          </button>
        </div>
        <p className="hw-sx-note"><HIcon name="watch" size={14} />Before you start: {BEFORE_YOU_START[0]}</p>
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action nodrag" onClick={(e) => { stop(e); set(null); }} onMouseDown={stop}>Cancel</button>
      </div>
    );
  } else if (s) {
    const watching = s.id === 'file';
    body = (
      <div className="hw-body hw-v-setup hw-sx-step" data-testid="health-setup">
        {progress}
        <div className="hw-sx-stepgrid">
          <div className="hw-block hw-sx-how">
            <span className="hw-setup-k">Step {step} of {SETUP_STEPS.length}</span>
            <h2>{s.title}</h2>
            <p>{s.text}</p>
            <ol aria-label="What to do">{s.details.map((d, i) => <li key={i}><i>{i + 1}</i><span>{d}</span></li>)}</ol>
            <div className="hw-sx-acts">
              {s.links.map((l) => <button key={l.url} type="button" className="hw-sx-dark hw-sx-open nodrag" onClick={(e) => { stop(e); open(l.url); }} onMouseDown={stop}><HIcon name="link" size={15} />{l.label}</button>)}
              {s.copy.map((c) => <span key={c.label}>{copyBtn(c.label, c.value, `Copy \u201c${c.display ?? c.value}\u201d`)}</span>)}
              {watching && <span className="hw-setup-watch" role="status"><i />Watching your Downloads folder{'\u2026'}</span>}
            </div>
          </div>
          <div className="hw-sx-stage"><ConsoleArt step={s.id} /></div>
        </div>
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action nodrag" aria-label="Back" onClick={(e) => { stop(e); go(step - 1); }} onMouseDown={stop}><HIcon name="left" size={14} /><span className="hw-tl">Back</span></button>
        {s.links[0] && <button type="button" className="kw-action nodrag hw-sx-footopen" aria-label={s.links[0].label} onClick={(e) => { stop(e); open(s.links[0]!.url); }} onMouseDown={stop}><HIcon name="link" size={14} />Open</button>}
        {watching
          ? <button type="button" className="kw-action kw-action--primary nodrag" onClick={(e) => { stop(e); void api?.healthFindClient?.().then((r) => (r.ok ? go(CONNECT_STEP) : setErr('No key in Downloads yet. Download it in step 2 (Download JSON), then come back.'))); }} onMouseDown={stop}>Find it now</button>
          : <button type="button" className="kw-action kw-action--primary nodrag" onClick={(e) => { stop(e); go(step + 1); }} onMouseDown={stop}>Next<HIcon name="right" size={14} className="hw-arrow" /></button>}
      </div>
    );
    if (err) body = <>{body}<p className="hw-setup-err hw-setup-err-float" role="alert">{err}</p></>;
  } else if (step === AI_STEP) {
    const waiting = aiLog.length === 0;
    const agent = aiLog.find((e) => e.agent)?.agent ?? 'Your AI';
    const nowNote = last?.step === 'done' ? undefined : [...aiLog].reverse().find((e) => e.note)?.note;
    body = (
      <div className="hw-body hw-v-setup hw-sx-ai" data-testid="health-setup-ai-view">
        <div className="hw-sx-title"><h2>Let your AI set it up with you</h2></div>
        <div className="hw-sx-aigrid">
          <div className="hw-sx-aileft">
            <div className="hw-sx-solid" style={{ ['--c' as string]: 'var(--hw-c-peri)' }}>
              <span className="hw-sx-ctop"><b>Copy the prompt</b><HIcon name="bot" size={22} /></span>
              <span className="hw-sx-csub">Paste it into Claude Code, Codex or any AI tool that can run commands on this computer. It connects to KRNL0 and does the setup with you.</span>
              {copyBtn('prompt', aiSetupPrompt(thisOs()), 'Copy prompt', 'health-setup-ai-copy')}
            </div>
            <div className="hw-block hw-sx-you">
              <b>You still do these yourself</b>
              <ul>
                <li><HIcon name="user" size={15} />Sign in to Google</li>
                <li><HIcon name="lock" size={15} />Type the 2-Step Verification code</li>
                <li><HIcon name="check" size={15} />Tick Google{'\u2019'}s agreement box</li>
                <li><HIcon name="heart" size={15} />Press Allow at the end</li>
              </ul>
            </div>
          </div>
          <div className="hw-block hw-sx-log">
            <div className={`hw-ph${nowNote ? ' hw-has-note' : ''}`}><b>{waiting ? 'Your AI' : agent}</b><span className={`hw-sx-state hw-sx-state-${waiting ? 'off' : last?.step === 'done' ? 'done' : last?.step === 'user' || last?.step === 'stuck' ? 'wait' : 'on'}`}>{waiting ? 'Waiting for you to paste the prompt' : last?.step === 'done' ? 'Done' : last?.step === 'user' || last?.step === 'stuck' ? 'Needs you' : 'Connected, working'}</span>{nowNote ? <span className={`hw-sx-nownote hw-sx-state-${last?.step === 'user' || last?.step === 'stuck' ? 'wait' : 'on'}`}>{nowNote}</span> : null}</div>
            <ol className="hw-sx-checks" role="log" aria-live="polite" aria-label="What your AI did">
              {aiRows(aiLog).map((r, i) => (
                <li key={r.step} className={`hw-ck-${r.state}`}>
                  <i>{r.state === 'done' ? <HIcon name="check" size={13} /> : i + 1}</i>
                  <span className="hw-ck-w"><b>{r.label}</b>{r.note ? <span>{r.note}</span> : null}</span>
                  {r.at ? <span className="hw-log-t">{hhmm(r.at)}</span> : null}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="kw-action nodrag" aria-label="Back" onClick={(e) => { stop(e); go(0); }} onMouseDown={stop}><HIcon name="left" size={14} /><span className="hw-tl">Back</span></button>
        <button type="button" className="kw-action nodrag" onClick={(e) => { stop(e); go(1); }} onMouseDown={stop}>Do it myself instead</button>
      </div>
    );
  } else if (step === CONNECT_STEP) {
    body = (
      <div className="hw-body hw-v-setup hw-setup-done" data-testid="health-setup">
        {progress}
        <span className="hw-setup-ok"><HIcon name="check" size={22} /></span>
        <div className="hw-setup-head"><h2>Your key is in. Connect.</h2><p>Your browser opens Google's sign-in. Pick the same account, tick every box (heart rate is needed) and press Continue. When Google says you can close the page, come back here.</p></div>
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
