/**
 * The Health window (Decision 73, health-biometrics F18-F27). Owner-approved
 * design (2026-12-11): the Fitbit Air, a Blender render, turning on the
 * KRNL0-lime stage; solid stat cards; the day's heart rate with each study
 * session's lift; nights; patterns. The standard frame (window-frame.md):
 * header with Day / Nights / Patterns, a time row, no footer unless not
 * connected. Every view's rows add up to the window (F20).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { MotherFrame, MOTHER_WIDTH, MOTHER_TOTAL } from '../MotherFrame';
import { WindowName } from '../WindowName';
import type { NodeProps } from '../types';
import { addDaysYMD, localYMD } from '../../../../shared/ymd';
import type { HealthWindowData } from '../../../../shared/health/window';
import type { SessionScore } from '../../../../shared/health/session';
import { AirTurntable, replayAirIntro } from './AirTurntable';
import { HIcon, tagIcon, type HealthIconName } from './icons';
import { ClimbChart, Heartline, NightsChart, SessionBars, bandOf, heatOf, hm, tagColor } from './HealthCharts';
import { useHealthData } from './useHealthData';
import { consumeConsentRequest, onConsentRequest } from '../../../store/healthMother';
import { defaultHealthState, type HealthConfig, type HealthNodeState, type HealthView } from './types';
import './health.css';

export const HEALTH_CANVAS_HEIGHT = 700;

const V = { lime: '#c9f158', cyan: '#5fd6e0', amber: '#f2c14e', orange: '#f4a35e', coral: '#f08a6c', sky: '#8fc8ff', peri: '#a3b3ff', mint: '#7ee0a6', sand: '#d8cfb6' };
const heatV = (l: number): string => (l >= 75 ? V.coral : l >= 50 ? V.orange : l >= 25 ? V.amber : V.cyan);
const stateV: Record<string, string> = { recovered: V.mint, normal: V.peri, strained: V.coral, unknown: V.sand };
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const dur = (m: number): string => { const r = Math.round(m); return r >= 60 ? `${Math.floor(r / 60)}h ${String(r % 60).padStart(2, '0')}m` : `${r}m`; };
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
const ago = (iso?: string): string => {
  if (!iso) return 'not synced yet';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? 'synced just now' : m < 60 ? `synced ${m} min ago` : m < 1440 ? `synced ${Math.round(m / 60)} h ago` : `synced ${Math.round(m / 1440)} d ago`;
};
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

type Overlay = null | 'device' | 'session' | 'ai' | 'own';

const OWN_STEPS: Array<[string, string]> = [
  ['Make a project', 'https://console.cloud.google.com/projectcreate'],
  ['Turn on the Google Health API', 'https://console.cloud.google.com/apis/library/health.googleapis.com'],
  ['Name the app, set it to In production', 'https://console.cloud.google.com/auth/audience'],
  ['Allow the four health permissions', 'https://console.cloud.google.com/auth/scopes'],
  ['Make a Desktop key and download it', 'https://console.cloud.google.com/auth/clients'],
];

function Stat({ c, icon, k, v, unit }: { c: string; icon: HealthIconName; k: string; v: string | number; unit?: string }) {
  return (
    <div className="hw-stat" style={{ background: c }}>
      <span className="hw-ic"><HIcon name={icon} size={15} /></span>
      <span className="hw-k">{k}</span>
      <span className="hw-v">{v}{unit ? <small>{unit}</small> : null}</span>
    </div>
  );
}

export function HealthWindow({ node, onCommand }: NodeProps<HealthNodeState, HealthConfig>): JSX.Element {
  const state = { ...defaultHealthState(), ...(node.state ?? {}) };
  const today = localYMD(new Date());
  const [date, setDate] = useState(today);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [sessIdx, setSessIdx] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const { data, unavailable, reload } = useHealthData(date, state.rangeDays);
  const api = window.krnl;

  useEffect(() => {
    if (consumeConsentRequest()) setOverlay('ai');
    return onConsentRequest(() => setOverlay('ai'));
  }, []);
  // The watch turns once each time the window opens.
  useEffect(() => { replayAirIntro(); }, []);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 4500); return () => clearTimeout(t); }, [note]);

  const set = useCallback((patch: Partial<HealthNodeState>) => onCommand('health.set', patch as Record<string, unknown>), [onCommand]);
  const run = useCallback(async (p: Promise<{ ok: boolean; message: string }> | undefined) => {
    if (!p) return;
    const r = await p.catch((e: unknown) => ({ ok: false, message: String(e) }));
    setNote(r.message); reload();
  }, [reload]);

  const connected = !!data?.state.connected;
  const hasData = !!data && (data.storedDays > 0 || data.state.demo === true);
  const offline = !!data && !connected && !hasData;
  const device = data?.state.devices?.[0];
  const live = connected && !!data?.state.lastSyncAt && Date.now() - Date.parse(data.state.lastSyncAt) < 30 * 60_000;

  // ── header and time row (window-frame.md) ──
  const views: Array<[HealthView, string]> = [['day', 'Day'], ['nights', 'Nights'], ['patterns', 'Patterns']];
  const header = (
    <div className="krnl-node-header kw-head hw-head">
      <span className={`kw-dot${live ? ' hw-live' : ''}`} aria-hidden />
      <WindowName testId="health-title">Health</WindowName>
      {offline ? <span className="kw-ctx">Not connected</span> : null}
      <span className="kw-sp" />
      {!offline && (
        <span className="kw-views nodrag" role="group" aria-label="View" data-testid="health-views">
          {views.map(([v, label]) => (
            <button key={v} type="button" aria-pressed={state.view === v} onClick={(e) => { stop(e); set({ view: v }); }} onMouseDown={stop}>{label}</button>
          ))}
        </span>
      )}
      {connected && (
        <button type="button" className="kw-btn nodrag" title="Sync now" aria-label="Sync now" onClick={(e) => { stop(e); void run(api?.healthSync?.()); }} onMouseDown={stop}>
          <HIcon name="sync" size={15} />
        </button>
      )}
      <button type="button" className="kw-btn nodrag" data-testid="health-device" title="Device and settings" aria-label="Device and settings" onClick={(e) => { stop(e); setOverlay(offline ? 'own' : 'device'); }} onMouseDown={stop}>
        <HIcon name="sliders" size={15} />
      </button>
    </div>
  );

  const report = data?.report;
  const day = data?.day;
  const dayRow = report?.days.find((d) => d.date === date);

  let rangeRow: JSX.Element | null = null;
  let body: JSX.Element;
  let foot: JSX.Element | null = null;

  if (unavailable) {
    body = <div className="hw-body hw-v-off"><p className="hw-empty">Health runs in the KRNL0 desktop app.</p></div>;
  } else if (!data) {
    body = <div className="hw-body" />;
  } else if (offline) {
    body = (
      <div className="hw-body hw-v-off">
        <div className={`hw-hero hw-stage-${state.stage}`}><AirTurntable kind="hero" /></div>
        <div className="hw-hello">
          <h2>See what studying does to your body</h2>
          <p>Connect your Fitbit through Google Health. KRNL0 lays your heart rate, sleep and steps over every study session.</p>
          <div className="hw-factsrow"><span><HIcon name="lock" size={14} />Stored only on this computer</span><span><HIcon name="watch" size={14} />Fitbit Air and other Fitbits</span></div>
        </div>
      </div>
    );
    foot = (
      <div className="kw-foot hw-foot">
        <button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); void run(api?.healthConnect?.('shared')); }}><HIcon name="cloud" size={15} />Connect Google Health</button>
        <button type="button" className="hw-quiet nodrag" onClick={(e) => { stop(e); setOverlay('own'); }}>Use my own Google project</button>
      </div>
    );
  } else if (state.view === 'day') {
    const d = day!;
    const study = d.sessions.reduce((a, s) => a + s.minutes, 0);
    const loads = d.sessions.filter((s) => s.load !== null).map((s) => s.load!);
    const avg = loads.length ? Math.round(mean(loads)) : null;
    const night = dayRow?.readiness;
    rangeRow = (
      <div className="kw-range hw-range">
        <button type="button" className="kw-btn nodrag" aria-label="Earlier day" onClick={(e) => { stop(e); setDate(addDaysYMD(date, -1)); }}><HIcon name="left" size={14} /></button>
        <span className="kw-range__label">{date === today ? 'Today, ' : ''}{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</span>
        <span className="kw-sp" />
        <button type="button" className="kw-btn nodrag" aria-pressed={date === today} onClick={(e) => { stop(e); setDate(today); }}>Today</button>
        <button type="button" className="kw-btn nodrag" aria-label="Later day" disabled={date >= today} onClick={(e) => { stop(e); setDate(addDaysYMD(date, 1)); }}><HIcon name="right" size={14} /></button>
      </div>
    );
    const deviceMeta = (
      <>
        <div className="hw-dname">{device?.model ?? 'Fitbit Air'}</div>
        <div className="hw-dline"><span className="hw-dot" />{data.state.demo ? 'Demo data' : ago(data.state.lastSyncAt)}</div>
        <div className="hw-dline">{device?.battery !== undefined ? <><HIcon name="battery" size={14} />{device.battery}%</> : null}<HIcon name="steps" size={14} />{d.steps.toLocaleString()} steps</div>
      </>
    );
    const nowEl = d.nowHr !== null ? <div className="hw-nowhr"><span className="hw-v"><HIcon name="heart" size={20} />{d.nowHr}</span><small>bpm now</small></div> : null;
    body = (
      <div className="hw-body hw-v-day">
        <div className={`hw-pan hw-device hw-stage-${state.stage}`}>
          <AirTurntable kind="hero" className="hw-air-strip" />
          <AirTurntable kind="hero" className="hw-air-big" />
          <div className="hw-dmeta">{deviceMeta}</div>
          {nowEl}
        </div>
        <div className="hw-stats" data-testid="health-stats">
          <Stat c={V.lime} icon="timer" k="Study" v={dur(study)} />
          <Stat c={avg === null ? V.sand : heatV(avg)} icon="activity" k="Load" v={avg ?? '–'} unit={avg === null ? '' : bandOf(avg)} />
          <Stat c={V.cyan} icon="heart" k="Calm" v={d.calm !== null ? Math.round(d.calm) : '–'} unit="bpm" />
          <Stat c={stateV[night?.state ?? 'unknown']!} icon="moon" k="Night" v={night && night.state !== 'unknown' ? cap(night.state) : '–'} />
        </div>
        <div className="hw-pan hw-chartpan">
          <div className="hw-ph"><b>Heart rate</b><span className="hw-legend"><span><i className="hw-lg-heat" />Lift while studying</span><span><i style={{ background: 'var(--hw-walk)' }} />Walks</span></span></div>
          {d.curve.some((v) => v !== null)
            ? <Heartline day={d} onPickSession={(i) => { setSessIdx(i); setOverlay('session'); }} />
            : <div className="hw-fig hw-empty">No heart rate for this day yet. It shows here once your watch syncs.</div>}
        </div>
        <div className="hw-pan hw-sess">
          <div className="hw-ph"><b>Sessions</b><span>{d.sessions.length ? `${d.sessions.length} sessions, ${dur(study)}` : ''}</span></div>
          <div className="hw-slist">
            {d.sessions.length === 0 && <p className="hw-empty">No study sessions this day.</p>}
            {d.sessions.map((s, i) => <SessionRow key={s.id} s={s} onOpen={() => { setSessIdx(i); setOverlay('session'); }} />)}
          </div>
        </div>
      </div>
    );
  } else if (state.view === 'nights') {
    const nights = report!.days.slice(-14);
    const lastN = nights[nights.length - 1];
    const r = lastN?.readiness;
    const slept = nights.map((n) => n.sleepMin).filter((x): x is number => x !== null);
    rangeRow = <div className="kw-range hw-range"><span className="kw-range__label">The last {nights.length} nights</span></div>;
    const facts: Array<[HealthIconName, string, string]> = r ? [
      ['activity', 'HRV, 7 nights', r.hrv.avg7 !== null ? `${r.hrv.avg7} ms` : '–'],
      ['layers', 'Your usual band', r.hrv.bandLow !== null ? `${Math.round(r.hrv.bandLow)} to ${Math.round(r.hrv.bandHigh!)} ms` : '–'],
      ['heart', 'Resting heart rate', r.restingHr.tonight !== null ? `${r.restingHr.tonight} bpm` : '–'],
      ['moon', 'Slept', r.sleep.minutes !== null ? dur(r.sleep.minutes) : '–'],
      ['check', 'Readiness', r.score !== null ? `${r.score} / 100` : '–'],
    ] : [];
    body = (
      <div className="hw-body hw-v-ngt">
        <div className="hw-stats" data-testid="health-stats">
          <Stat c={V.peri} icon="activity" k="HRV" v={r?.hrv.avg7 ?? '–'} unit="ms" />
          <Stat c={V.coral} icon="heart" k="Resting" v={r?.restingHr.tonight ?? '–'} unit="bpm" />
          <Stat c={V.sky} icon="moon" k="Sleep" v={slept.length ? dur(mean(slept)) : '–'} />
          <Stat c={V.amber} icon="down" k="Strained" v={nights.filter((n) => n.readiness.state === 'strained').length} unit={`of ${nights.length}`} />
        </div>
        <div className="hw-pan hw-chartpan">
          <div className="hw-ph"><b>Sleep and HRV</b><span className="hw-legend"><span><i style={{ background: 'var(--hw-deep)' }} />Deep</span><span><i style={{ background: 'var(--hw-rem)' }} />REM</span><span><i style={{ background: 'var(--hw-light)' }} />Light</span></span></div>
          <NightsChart days={nights} stages={data.stages} />
        </div>
        <div className="hw-pan hw-facts">
          <div className="hw-ph"><b>Last night</b>{r && <span className="hw-pill" style={{ ['--c' as string]: stateV[r.state] }}><i />{cap(r.state)}{r.score !== null ? `, ${r.score}` : ''}</span>}</div>
          {facts.map(([i, k, v]) => <div key={k} className="hw-fact"><HIcon name={i} size={15} /><span className="hw-fk">{k}</span><span className="hw-fv">{v}</span></div>)}
          <ul className="hw-why">{(r?.reasons ?? ['No nights stored yet.']).map((t) => <li key={t}><HIcon name="bulb" size={14} />{cap(t)}</li>)}</ul>
        </div>
      </div>
    );
  } else {
    const scored = report!.sessions.filter((s) => s.load !== null);
    const avg = scored.length ? Math.round(mean(scored.map((s) => s.load!))) : null;
    const climb = report!.findings.find((f) => f.kind === 'climb');
    const climbAt = (climb?.data['climbAt'] as number | null | undefined) ?? null;
    const rec = report!.findings.find((f) => f.kind === 'recovery');
    const recV = rec?.data['medianRecovery'] as number | undefined;
    rangeRow = (
      <div className="kw-range hw-range">
        {[14, 30, 90].map((r) => <button key={r} type="button" className="kw-btn nodrag" aria-pressed={state.rangeDays === r} onClick={(e) => { stop(e); set({ rangeDays: r as HealthNodeState['rangeDays'] }); }}>{r} days</button>)}
        <span className="kw-sp" />
        <span className="hw-muted">{report!.quality.sessions} sessions with the watch on</span>
      </div>
    );
    const tags = report!.tags.filter((t) => t.meanLoad !== null).slice(0, 5);
    body = (
      <div className="hw-body hw-v-pat">
        <div className="hw-stats" data-testid="health-stats">
          <Stat c={V.lime} icon="timer" k="Sessions" v={report!.quality.sessions} />
          <Stat c={avg === null ? V.sand : heatV(avg)} icon="activity" k="Load" v={avg ?? '–'} unit={avg === null ? '' : bandOf(avg)} />
          <Stat c={V.coral} icon="up" k="Climbs at" v={climbAt ?? '–'} unit={climbAt !== null ? 'min' : ''} />
          <Stat c={V.cyan} icon="down" k="Recovery" v={recV !== undefined ? recV : '–'} unit={recV !== undefined ? 'bpm' : ''} />
        </div>
        <div className="hw-pan hw-tags">
          <div className="hw-ph"><b>Load by tag</b><span>bpm over calm</span></div>
          <div className="hw-bars">
            {tags.length === 0 && <p className="hw-empty">Load by tag shows after a few scored sessions.</p>}
            {tags.map((t) => (
              <div key={t.tag} className="hw-brow">
                <span className="hw-ic hw-ic-sm" style={{ ['--c' as string]: tagColor(t.tag) }}><HIcon name={tagIcon(t.tag)} size={13} /></span>
                <span>{cap(t.tag)}</span>
                <span className="hw-track"><i style={{ width: `${t.meanLoad}%`, background: heatOf(t.meanLoad!) }} /></span>
                <span className="hw-bv">{Math.round(t.meanLoad!)} <span>{t.meanElevation !== null ? `+${t.meanElevation}` : ''}</span></span>
              </div>
            ))}
          </div>
        </div>
        <div className="hw-pan hw-chartpan hw-climbpan">
          <div className="hw-ph"><b>Where sessions start to climb</b><span>minutes in</span></div>
          <ClimbChart bins={(climb?.data['bins'] as Array<{ at: number; rise: number }> | undefined) ?? []} climbAt={climbAt} />
        </div>
        <div className="hw-pan hw-finds" style={{ ['--n' as string]: Math.max(1, report!.findings.length) }}>
          <div className="hw-ph"><b>What stands out</b><span>{state.rangeDays} days</span></div>
          {report!.findings.length === 0 && <p className="hw-empty">Patterns need about two weeks of study sessions with the watch on.</p>}
          {report!.findings.map((f) => (
            <div key={f.id} className="hw-find">
              <span className="hw-ic hw-ic-plain"><HIcon name={f.kind === 'sleep' ? 'moon' : f.kind === 'climb' ? 'up' : f.kind === 'recovery' ? 'down' : f.kind === 'tag' ? 'tag' : 'bulb'} size={15} /></span>
              <p>{f.title}<small>{f.evidence}<span className="hw-conf" title={`${cap(f.confidence)} confidence`}>{[1, 2, 3].map((j) => <i key={j} className={j <= ({ low: 1, medium: 2, high: 3 } as const)[f.confidence] ? 'on' : ''} />)}</span></small></p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ── cards ──
  let card: JSX.Element | null = null;
  const close = <button type="button" className="hw-x nodrag" aria-label="Close" onClick={(e) => { stop(e); setOverlay(null); }}><HIcon name="x" size={14} /></button>;
  if (overlay === 'device' && data) {
    card = (
      <section className="hw-card" aria-label="Device">
        <div className="hw-ctop"><span className="hw-ic hw-ic-plain"><HIcon name="watch" size={15} /></span><h2>{device?.model ?? 'Fitbit Air'}</h2>{close}</div>
        <div className={`hw-cardart hw-stage-${state.stage}`}><AirTurntable kind="hero" /></div>
        <div className="hw-block">
          {device?.battery !== undefined && <div className="hw-line"><HIcon name="battery" /><span>Battery</span><span className="hw-lv"><span className="hw-batt"><i style={{ width: `${device.battery}%` }} /></span>{device.battery}%</span></div>}
          <div className="hw-line"><HIcon name="sync" /><span>Synced to KRNL0</span><span className="hw-lv">{data.state.lastSyncAt ? hm(new Date(data.state.lastSyncAt).getHours() * 60 + new Date(data.state.lastSyncAt).getMinutes()) : '–'}</span></div>
          {data.state.account && <div className="hw-line"><HIcon name="user" /><span>Account</span><span className="hw-lv hw-lw">{data.state.account}</span></div>}
          <div className="hw-line"><HIcon name="bot" /><span>Assistant</span><span className="hw-seg">{([['allowed', 'May read'], ['denied', 'Off']] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={data.state.assistant === v} onClick={(e) => { stop(e); void api?.healthAssistantConsent?.(v === 'allowed').then(() => reload()); }}>{label}</button>)}</span></div>
          <div className="hw-line"><HIcon name="layers" /><span>Stage</span><span className="hw-seg">{(['lime', 'dark'] as const).map((s) => <button key={s} type="button" aria-pressed={state.stage === s} onClick={(e) => { stop(e); set({ stage: s }); }}>{cap(s)}</button>)}</span></div>
        </div>
        {connected
          ? <div className="hw-pair"><button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); void run(api?.healthSync?.()); }}><HIcon name="sync" size={15} />Sync now</button><button type="button" className="hw-quiet hw-danger nodrag" onClick={(e) => { stop(e); void run(api?.healthDisconnect?.()); setOverlay(null); }}>Disconnect</button></div>
          : <div className="hw-pair"><button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); void run(api?.healthConnect?.('shared')); }}><HIcon name="cloud" size={15} />Connect</button><button type="button" className="hw-quiet nodrag" onClick={(e) => { stop(e); setOverlay('own'); }}>Own project</button></div>}
      </section>
    );
  } else if (overlay === 'session' && day && day.sessions[sessIdx]) {
    const s = day.sessions[sessIdx]!;
    const a = new Date(s.start), startMin = a.getHours() * 60 + a.getMinutes();
    card = (
      <section className="hw-card" aria-label={s.label}>
        <div className="hw-ctop"><span className="hw-ic" style={{ ['--c' as string]: tagColor(s.tag) }}><HIcon name={tagIcon(s.tag)} size={15} /></span><h2>{s.label || '(no task)'}</h2>{close}</div>
        <div className="hw-pan hw-binspan"><SessionBars bins={s.bins} /></div>
        <div className="hw-block">
          <div className="hw-line"><HIcon name="clock" /><span>Time</span><span className="hw-lv">{hm(startMin)} to {hm(startMin + s.minutes)}</span></div>
          <div className="hw-line"><HIcon name="activity" /><span>Load</span><span className="hw-lv">{s.load !== null ? <span className="hw-pill" style={{ ['--c' as string]: heatOf(s.load) }}><i />{s.load}, {bandOf(s.load)}</span> : 'not enough heart rate'}</span></div>
          <div className="hw-line"><HIcon name="heart" /><span>Over your calm</span><span className="hw-lv">{s.elevation !== null ? `+${s.elevation} bpm` : '–'}</span></div>
          <div className="hw-line"><HIcon name="up" /><span>Climb</span><span className="hw-lv">{s.drift !== null ? `${s.drift > 0 ? '+' : ''}${s.drift} bpm / 10 min` : '–'}</span></div>
          <div className="hw-line"><HIcon name="down" /><span>Came down after</span><span className="hw-lv">{s.recovery !== null ? `${s.recovery} bpm` : '–'}</span></div>
        </div>
      </section>
    );
  } else if (overlay === 'ai') {
    card = (
      <section className="hw-card" aria-label="Assistant access">
        <div className="hw-ctop"><span className="hw-ic hw-ic-plain"><HIcon name="bot" size={15} /></span><h2>Let the assistant read your health data?</h2>{close}</div>
        <div className="hw-block">
          <div className="hw-line"><HIcon name="file" /><span>It reads</span><span className="hw-lv hw-lw">A summary: sessions, nights, patterns</span></div>
          <div className="hw-line"><HIcon name="cloud" /><span>It goes to</span><span className="hw-lv hw-lw">Your AI provider, in the chat</span></div>
          <div className="hw-line"><HIcon name="sliders" /><span>Change it</span><span className="hw-lv hw-lw">krnl health assistant</span></div>
        </div>
        <div className="hw-pair">
          <button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); void api?.healthAssistantConsent?.(true); setNote('The assistant may read your health data.'); setOverlay(null); }}><HIcon name="check" size={15} />Allow</button>
          <button type="button" className="hw-quiet nodrag" onClick={(e) => { stop(e); void api?.healthAssistantConsent?.(false); setOverlay(null); }}>Not now</button>
        </div>
      </section>
    );
  } else if (overlay === 'own') {
    card = (
      <section className="hw-card" aria-label="Your own Google project">
        <div className="hw-ctop"><span className="hw-ic hw-ic-plain"><HIcon name="cloud" size={15} /></span><h2>Use your own Google project</h2>{close}</div>
        <div className="hw-block">
          {OWN_STEPS.map(([t, url], i) => (
            <div key={t} className="hw-line hw-step"><span className="hw-num">{i + 1}</span><span>{t}</span><button type="button" className="hw-mini nodrag" onClick={(e) => { stop(e); void api?.healthOpenConsole?.(url); }}>Open<HIcon name="link" size={13} /></button></div>
          ))}
          <div className="hw-line hw-step"><span className="hw-num">6</span><span>Key file from Downloads</span><button type="button" className="hw-mini nodrag" onClick={(e) => { stop(e); void run(api?.healthFindClient?.()); }}>Find it<HIcon name="file" size={13} /></button></div>
        </div>
        <button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); void run(api?.healthConnect?.('own')); setOverlay(null); }}><HIcon name="cloud" size={15} />Connect with my project</button>
      </section>
    );
  }

  return (
    <div className="hw-root" data-testid="health-root" data-view={offline ? 'off' : state.view}>
      {header}
      {rangeRow}
      {body}
      {foot}
      {note && <div className="hw-note" role="status">{note}</div>}
      {card && <div className="hw-scrim nodrag" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }} onMouseDown={stop}>{card}</div>}
    </div>
  );
}

function SessionRow({ s, onOpen }: { s: SessionScore; onOpen: () => void }) {
  const a = new Date(s.start);
  return (
    <button type="button" className="hw-srow nodrag" onClick={(e) => { stop(e); onOpen(); }} onMouseDown={stop}>
      <span className="hw-ic" style={{ ['--c' as string]: tagColor(s.tag) }}><HIcon name={tagIcon(s.tag)} size={15} /></span>
      <span className="hw-nm"><b>{s.label || '(no task)'}</b><span>{hm(a.getHours() * 60 + a.getMinutes())}, {dur(s.minutes)}{s.elevation !== null ? `, +${s.elevation} bpm` : ''}</span></span>
      {s.load !== null ? <span className="hw-pill" style={{ ['--c' as string]: heatOf(s.load) }}><i />{s.load} {bandOf(s.load)}</span> : <span className="hw-muted">not scored</span>}
    </button>
  );
}

export function HealthMother(props: NodeProps<HealthNodeState, HealthConfig>): JSX.Element {
  const { node, slotIndex = 8, slotTotal = MOTHER_TOTAL } = props;
  const inner = useMemo(() => <HealthWindow {...props} />, [props]);
  if (!node.isMother) return inner;
  return (
    <MotherFrame nodeId={node.id} slotIndex={slotIndex} slotTotal={slotTotal} width={MOTHER_WIDTH} position={node.position} minHeight={HEALTH_CANVAS_HEIGHT}>
      <div data-testid="health-mother" style={{ flex: 1, minHeight: 0, display: 'flex' }}>{inner}</div>
    </MotherFrame>
  );
}

export type { HealthWindowData };
