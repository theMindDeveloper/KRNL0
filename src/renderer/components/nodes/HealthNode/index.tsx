/**
 * The Health window (Decision 73, health-biometrics F18-F34). What the body
 * says about the work (owner, 2026-12-11): Today answers "can I do hard work,
 * how did my sessions go, what now"; Patterns answers "when am I at my best,
 * when should I stop, what drains me, how much sleep do I need". Heart rate,
 * HRV and sleep only feed those answers. The standard frame (window-frame.md):
 * header with Today / Patterns, a time row, no footer unless not connected.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { MotherFrame, MOTHER_WIDTH, MOTHER_TOTAL } from '../MotherFrame';
import { WindowName } from '../WindowName';
import type { NodeProps } from '../types';
import { addDaysYMD, localYMD } from '../../../../shared/ymd';
import type { HealthWindowData } from '../../../../shared/health/window';
import { effortOf, hhmm, hoursText } from '../../../../shared/health/meaning';
import { AirStill } from './AirStill';
import { HIcon, tagIcon, type HealthIconName } from './icons';
import { DayPlot, EffortLegend, HoursChart, SleepChart, TagBars, ThroughChart, stepOf, tagColor } from './MeaningCharts';
import { useHealthData } from './useHealthData';
import { consumeConsentRequest, onConsentRequest } from '../../../store/healthMother';
import { defaultHealthState, viewOf, type HealthConfig, type HealthNodeState, type HealthView } from './types';
import './health.css';

export const HEALTH_CANVAS_HEIGHT = 700;

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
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

export function HealthWindow({ node, onCommand }: NodeProps<HealthNodeState, HealthConfig>): JSX.Element {
  const state = { ...defaultHealthState(), ...(node.state ?? {}) };
  const today = localYMD(new Date());
  const [date, setDate] = useState(today);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [sessId, setSessId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { data, unavailable, reload } = useHealthData(date, state.rangeDays);
  const api = window.krnl;

  useEffect(() => {
    if (consumeConsentRequest()) setOverlay('ai');
    return onConsentRequest(() => setOverlay('ai'));
  }, []);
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
  const view = viewOf(state.view);
  const views: Array<[HealthView, string]> = [['today', 'Today'], ['patterns', 'Patterns']];
  const header = (
    <div className="krnl-node-header kw-head hw-head">
      <span className={`kw-dot${live ? ' hw-live' : ''}`} aria-hidden />
      <WindowName testId="health-title">Health</WindowName>
      {offline ? <span className="kw-ctx">Not connected</span> : null}
      <span className="kw-sp" />
      {!offline && (
        <span className="kw-views nodrag" role="group" aria-label="View" data-testid="health-views">
          {views.map(([v, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={(e) => { stop(e); set({ view: v }); }} onMouseDown={stop}>{label}</button>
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
  const sessRow = sessId ? data?.meaning.rows.find((r) => r.id === sessId) ?? null : null;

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
        <div className={`hw-hero hw-stage-${state.stage}`}><AirStill /></div>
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
  } else if (view === 'today') {
    const m = data.meaning;
    const isToday = date === today;
    rangeRow = (
      <div className="kw-range hw-range">
        <button type="button" className="kw-btn nodrag" aria-label="Earlier day" onClick={(e) => { stop(e); setDate(addDaysYMD(date, -1)); }}><HIcon name="left" size={14} /></button>
        <span className="kw-range__label">{isToday ? 'Today, ' : ''}{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        <span className="kw-sp" />
        {data.state.demo && <span className="hw-muted">Demo data</span>}
        <button type="button" className="kw-btn nodrag" aria-pressed={isToday} onClick={(e) => { stop(e); setDate(today); }}>Today</button>
        <button type="button" className="kw-btn nodrag" aria-label="Later day" disabled={date >= today} onClick={(e) => { stop(e); setDate(addDaysYMD(date, 1)); }}><HIcon name="right" size={14} /></button>
      </div>
    );
    const nowMin = isToday ? new Date().getHours() * 60 + new Date().getMinutes() : null;
    const sofar: Array<[HealthIconName, string, string]> = [
      ['clock', 'Worked', hoursText(m.soFar.workedMin)],
      ['spark', 'In your best hours', m.soFar.inBestMin !== null ? hoursText(m.soFar.inBestMin) : '–'],
      ['coffee', 'Breaks', String(m.soFar.breaks)],
      ['timer', 'Longest without a break', hoursText(m.soFar.longestMin)],
    ];
    body = (
      <div className="hw-body hw-v-today">
        <div className={`hw-verdict hw-stage-${state.stage}`} data-testid="health-verdict">
          <div className="hw-vtxt">
            <h2>{m.verdict.title}</h2>
            <div className="hw-why">{m.verdict.reasons.map((r) => <span key={r.text}><HIcon name={r.icon} size={14} />{r.text}</span>)}</div>
          </div>
          <div className="hw-watch"><AirStill /></div>
        </div>
        <div className="hw-pan hw-daypan" data-testid="health-stats">
          <div className="hw-ph"><b>How hard each session was on you</b><EffortLegend /></div>
          <DayPlot rows={m.rows} best={m.best} nowMin={nowMin} onOpen={(id) => { setSessId(id); setOverlay('session'); }} />
        </div>
        <div className="hw-pan hw-sofar">
          <div className="hw-ph"><b>{isToday ? 'So far today' : 'That day'}</b></div>
          {sofar.map(([i, k, v]) => <div key={k} className="hw-sorow"><HIcon name={i} size={15} /><span>{k}</span><b>{v}</b></div>)}
        </div>
        {m.advice && (
          <div className="hw-pan hw-advice" data-testid="health-advice">
            <span className="hw-aic"><HIcon name={m.advice.icon} size={16} /></span>
            <p><b>{m.advice.lead}</b> {m.advice.text}</p>
          </div>
        )}
      </div>
    );
  } else {
    const m = data.meaning;
    rangeRow = (
      <div className="kw-range hw-range">
        {[14, 30, 90].map((r) => <button key={r} type="button" className="kw-btn nodrag" aria-pressed={state.rangeDays === r} onClick={(e) => { stop(e); set({ rangeDays: r as HealthNodeState['rangeDays'] }); }}>{r} days</button>)}
        <span className="kw-sp" />
        <span className="hw-muted">{report!.quality.sessions} sessions with the watch on</span>
      </div>
    );
    const top = m.tags[0], least = m.tags[m.tags.length - 1];
    const cards: Array<[string, string, string, string]> = [
      ['var(--hw-c-teal)', 'Best hours', m.best ? `${hhmm(m.best.from)}–${hhmm(m.best.to)}` : '–', m.best ? 'calmest at work' : 'needs more sessions'],
      ['var(--hw-c-sand)', 'Break after', m.breakAfter !== null ? `${m.breakAfter} min` : '–', m.breakAfter !== null ? 'before it climbs' : 'no climb seen yet'],
      ['var(--hw-c-coral)', 'Drains you most', top ? cap(top.tag) : '–', top && least && least !== top ? `${cap(least.tag)} least` : 'needs more sessions'],
      ['var(--hw-c-peri)', 'Sleep you need', m.sleepNeedH !== null ? `${m.sleepNeedH} h+` : '–', m.sleepNeedH !== null ? 'less costs you' : 'needs more nights'],
    ];
    body = (
      <div className="hw-body hw-v-pat">
        <div className="hw-cards" data-testid="health-stats">
          {cards.map(([c, k, v, sub]) => <div key={k} className="hw-card4" style={{ background: c }}><span className="hw-k">{k}</span><span className="hw-v">{v}</span><span className="hw-s">{sub}</span></div>)}
        </div>
        <div className="hw-pan hw-chartpan hw-c-hours"><div className="hw-ph"><b>Effort by hour</b><span>lower is easier</span></div><HoursChart hours={m.hours} best={m.best} /></div>
        <div className="hw-pan hw-chartpan hw-c-sess"><div className="hw-ph"><b>Through a session</b><span>minutes in</span></div><ThroughChart through={m.through} breakAfter={m.breakAfter} /></div>
        <div className="hw-pan hw-chartpan hw-c-tags"><div className="hw-ph"><b>Effort by kind of work</b></div><TagBars tags={m.tags} /></div>
        <div className="hw-pan hw-chartpan hw-c-sleep"><div className="hw-ph"><b>The day after</b><span>by hours slept</span></div><SleepChart buckets={m.sleep} /></div>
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
        <div className={`hw-cardart hw-stage-${state.stage}`}><AirStill /></div>
        <div className="hw-block">
          {device?.battery !== undefined && <div className="hw-line"><HIcon name="battery" /><span>Battery</span><span className="hw-lv"><span className="hw-batt"><i style={{ width: `${device.battery}%` }} /></span>{device.battery}%</span></div>}
          <div className="hw-line"><HIcon name="sync" /><span>Synced to KRNL0</span><span className="hw-lv">{data.state.lastSyncAt ? hhmm(new Date(data.state.lastSyncAt).getHours() * 60 + new Date(data.state.lastSyncAt).getMinutes()) : '–'}</span></div>
          {data.state.account && <div className="hw-line"><HIcon name="user" /><span>Account</span><span className="hw-lv hw-lw">{data.state.account}</span></div>}
          <div className="hw-line"><HIcon name="bot" /><span>Assistant</span><span className="hw-seg">{([['allowed', 'May read'], ['denied', 'Off']] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={data.state.assistant === v} onClick={(e) => { stop(e); void api?.healthAssistantConsent?.(v === 'allowed').then(() => reload()); }}>{label}</button>)}</span></div>
          <div className="hw-line"><HIcon name="layers" /><span>Stage</span><span className="hw-seg">{(['lime', 'dark'] as const).map((s) => <button key={s} type="button" aria-pressed={state.stage === s} onClick={(e) => { stop(e); set({ stage: s }); }}>{cap(s)}</button>)}</span></div>
        </div>
        {connected
          ? <div className="hw-pair"><button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); void run(api?.healthSync?.()); }}><HIcon name="sync" size={15} />Sync now</button><button type="button" className="hw-quiet hw-danger nodrag" onClick={(e) => { stop(e); void run(api?.healthDisconnect?.()); setOverlay(null); }}>Disconnect</button></div>
          : <div className="hw-pair"><button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); void run(api?.healthConnect?.('shared')); }}><HIcon name="cloud" size={15} />Connect</button><button type="button" className="hw-quiet nodrag" onClick={(e) => { stop(e); setOverlay('own'); }}>Own project</button></div>}
      </section>
    );
  } else if (overlay === 'session' && data && sessRow) {
    const r = sessRow;
    const sc = report?.sessions.find((x) => x.id === r.id);
    const after = sc?.recovery ?? null;
    card = (
      <section className="hw-card" aria-label={r.name}>
        <div className="hw-ctop"><span className="hw-ic" style={{ ['--c' as string]: tagColor(r.tag) }}><HIcon name={tagIcon(r.tag)} size={15} /></span><h2>{r.name}</h2>{close}</div>
        <div className="hw-cstrip" aria-hidden>{r.efforts.map((v, i) => <i key={i} style={{ background: v === null ? 'var(--paper-3)' : stepOf(v) }} />)}</div>
        <div className="hw-block">
          <div className="hw-line"><HIcon name="clock" /><span>Time</span><span className="hw-lv">{hhmm(r.from)} to {hhmm(r.to)}</span></div>
          <div className="hw-line"><HIcon name="activity" /><span>Effort</span><span className="hw-lv">{r.load !== null ? <span className="hw-pill" style={{ ['--c' as string]: stepOf(r.load) }}><i />{effortOf(r.load)}</span> : 'not enough heart rate'}</span></div>
          <div className="hw-line"><HIcon name="up" /><span>How it went</span><span className="hw-lv hw-lw">{r.story}</span></div>
          <div className="hw-line"><HIcon name="down" /><span>After you stopped</span><span className="hw-lv hw-lw">{after === null ? 'not measured' : after >= 5 ? 'came back down quickly' : 'stayed up a while'}</span></div>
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
    <div className="hw-root" data-testid="health-root" data-view={offline ? 'off' : view}>
      {header}
      {rangeRow}
      {body}
      {foot}
      {note && <div className="hw-note" role="status">{note}</div>}
      {card && <div className="hw-scrim nodrag" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }} onMouseDown={stop}>{card}</div>}
    </div>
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
