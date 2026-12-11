/**
 * The Health window (Decision 73, health-biometrics F18-F42), design v4
 * (owner-approved 2026-12-11). Three views answer what a person at work asks:
 * Now (the running session: how hard is it, keep going or break?), Today (can
 * I do hard work, how did the day go?), Patterns (when am I at my best, when
 * should I stop, what drains me, how much sleep do I need?). Each view opens
 * with a row of answer cards; a card opens over the window in its colour with
 * the detail. The Fitbit Air's status light shows your effort now, and paces a
 * one-minute breather. Heart rate, HRV and sleep only feed these answers.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MotherFrame, MOTHER_WIDTH, MOTHER_TOTAL } from '../MotherFrame';
import { WindowName } from '../WindowName';
import type { NodeProps } from '../types';
import { addDaysYMD, localYMD } from '../../../../shared/ymd';
import type { HealthWindowData } from '../../../../shared/health/window';
import { LIVE_ID, effortOf, hhmm, hoursText, type HealthMeaning } from '../../../../shared/health/meaning';
import { useBoardStore } from '../../../store/boardStore';
import { boardTagLibrary, spanTagColor } from '../../../store/spanTags';
import { makeCommandHandler } from '../../Canvas/commandDispatch';
import { blockedByOtherBoard } from '../../../store/boardsInfo';
import { AirStill } from './AirStill';
import { AirHead, lightOf } from './AirHead';
import { HIcon, tagIcon, type HealthIconName } from './icons';
import { DayRibbon, LiveChart, SleepBars, TagRows, UsualChart, WeekMap, WorkChart, cap, stepColor, stepIx } from './V4Charts';
import { cardDetail, type CardId } from './CardDetail';
import { useHealthData } from './useHealthData';
import { useLiveSession } from './useLiveSession';
import { consumeConsentRequest, onConsentRequest } from '../../../store/healthMother';
import { defaultHealthState, viewOf, type HealthConfig, type HealthNodeState, type HealthView } from './types';
import './health.css';

export const HEALTH_CANVAS_HEIGHT = 700;

const TAG_COLORS: Record<string, string> = { study: 'var(--hw-t-study)', writing: 'var(--hw-t-writing)', code: 'var(--hw-t-code)', reading: 'var(--hw-t-reading)' };
const agoMin = (iso?: string): number | null => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)) : null);
const agoText = (m: number | null): string => (m === null ? 'not synced yet' : m < 1 ? 'updated just now' : m < 60 ? `updated ${m} min ago` : m < 1440 ? `updated ${Math.round(m / 60)} h ago` : `updated ${Math.round(m / 1440)} d ago`);
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

type Overlay = null | 'device' | 'session' | 'ai' | 'own';
type CardSpec = { id: CardId; color: string; icon: HealthIconName; label: string; value: string; pic: JSX.Element | null };
type Open = { kind: 'card'; id: CardId; color: string } | { kind: 'breathe' };
type Box = { left: number; top: number; width: number; height: number };

const OWN_STEPS: Array<[string, string]> = [
  ['Make a project', 'https://console.cloud.google.com/projectcreate'],
  ['Turn on the Google Health API', 'https://console.cloud.google.com/apis/library/health.googleapis.com'],
  ['Name the app, set it to In production', 'https://console.cloud.google.com/auth/audience'],
  ['Allow the four health permissions', 'https://console.cloud.google.com/auth/scopes'],
  ['Make a Desktop key and download it', 'https://console.cloud.google.com/auth/clients'],
];

/** A card's small picture: the four effort steps, or how full something is. */
const meter = (load: number | null): JSX.Element => <span className="hw-pic" aria-hidden>{[0, 1, 2, 3].map((s) => <i key={s} className={load !== null && s <= stepIx(load) ? 'on' : ''} />)}</span>;
const fill = (f: number): JSX.Element => <span className="hw-fill" aria-hidden><i style={{ width: `${Math.round(Math.max(0, Math.min(1, f)) * 100)}%` }} /></span>;

export function HealthWindow({ node, onCommand }: NodeProps<HealthNodeState, HealthConfig>): JSX.Element {
  const state = { ...defaultHealthState(), ...(node.state ?? {}) };
  const view = viewOf(state.view);
  const today = localYMD(new Date());
  const [date, setDate] = useState(today);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [sessId, setSessId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [sw, setSw] = useState<'tags' | 'sleep'>('tags');
  const liveIn = useLiveSession();
  const { data, unavailable, reload } = useHealthData(view === 'now' ? today : date, state.rangeDays, liveIn);
  const board = useBoardStore((s) => s.board);
  const library = useMemo(() => boardTagLibrary(board), [board]);
  const color = useCallback((tag: string | null): string => (tag && TAG_COLORS[tag]) || spanTagColor(library, tag) || 'var(--ink-3)', [library]);
  const api = window.krnl;
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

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
  const startTimer = useCallback(() => {
    const pomo = useBoardStore.getState().board?.nodes.find((n) => n.kind === 'pomo' && n.isMother);
    if (!pomo || blockedByOtherBoard()) return;
    void makeCommandHandler(pomo.id)('pomo.start');
  }, []);

  // ── a card (or the breather) opens over the body: it grows from where it sits ──
  const [open, setOpen] = useState<(Open & { box: Box; from: string; shown: boolean }) | null>(null);
  const openFrom = useRef<HTMLElement | null>(null);
  const geometry = useCallback((el: HTMLElement | null): { box: Box; from: string } | null => {
    const root = rootRef.current, body = bodyRef.current;
    if (!root || !body) return null;
    // On the Free canvas the window is drawn at the canvas zoom: screen rectangles
    // are scaled, the overlay's own pixels are not, so every measure is divided back.
    const rr = root.getBoundingClientRect(), br = body.getBoundingClientRect(), cs = getComputedStyle(body);
    const k = root.offsetWidth > 0 ? rr.width / root.offsetWidth : 1;
    const pl = parseFloat(cs.paddingLeft), pt = parseFloat(cs.paddingTop), pb = parseFloat(cs.paddingBottom);
    const box = { left: (br.left - rr.left) / k + pl, top: (br.top - rr.top) / k + pt, width: br.width / k - pl * 2, height: br.height / k - pt - pb };
    const sc = el?.getBoundingClientRect();
    const c = sc
      ? { left: (sc.left - rr.left) / k, right: (sc.right - rr.left) / k, top: (sc.top - rr.top) / k, bottom: (sc.bottom - rr.top) / k }
      : { left: box.left + box.width / 2, right: box.left + box.width / 2, top: box.top + box.height - 30, bottom: box.top + box.height - 30 };
    const from = `${c.top - box.top}px ${box.left + box.width - c.right}px ${box.top + box.height - c.bottom}px ${c.left - box.left}px`;
    return { box, from };
  }, []);
  const closing = useRef(false);
  const openOver = useCallback((o: Open, el: HTMLElement | null) => {
    const g = geometry(el); if (!g) return;
    closing.current = false;
    openFrom.current = el;
    setOpen({ ...o, ...g, shown: false });
  }, [geometry]);
  const closeOver = useCallback(() => {
    closing.current = true;
    setOpen((cur) => {
      if (!cur) return null;
      const g = geometry(openFrom.current && openFrom.current.isConnected ? openFrom.current : null);
      return { ...cur, from: g?.from ?? cur.from, shown: false };
    });
    window.setTimeout(() => { if (!closing.current) return; closing.current = false; setOpen(null); openFrom.current?.focus?.({ preventScroll: true }); }, 460);
  }, [geometry]);
  // two frames after it mounts at the card's place, it grows to the body (closing sets shown back to false)
  const opening = !!open && !open.shown && !closing.current;
  useLayoutEffect(() => {
    if (!opening) return undefined;
    let raf2 = 0;
    const raf = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setOpen((c) => (c && !c.shown ? { ...c, shown: true } : c))); });
    return () => { cancelAnimationFrame(raf); cancelAnimationFrame(raf2); };
  }, [opening]);
  // the view changing closes what is open
  useEffect(() => { setOpen(null); }, [view]);

  // Switching between Now and the other views, the watch flies between the Now
  // strip (big) and the header (small): it is measured before the switch and
  // played from there to its new place (transform only; still under reduced motion).
  const watchFrom = useRef<DOMRect | null>(null);
  const findWatch = (): HTMLElement | null => rootRef.current?.querySelector<HTMLElement>('.hw-strip-air, .hw-hwatch .hw-head-air') ?? null;
  const switchView = useCallback((v: HealthView) => { watchFrom.current = findWatch()?.getBoundingClientRect() ?? null; set({ view: v }); }, [set]);
  useLayoutEffect(() => {
    const from = watchFrom.current; watchFrom.current = null;
    const el = findWatch(), root = rootRef.current;
    if (!from || !el || !root || !from.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const to = el.getBoundingClientRect();
    if (!to.width || (Math.abs(to.left - from.left) < 1 && Math.abs(to.top - from.top) < 1)) return undefined;
    const k = root.offsetWidth ? root.getBoundingClientRect().width / root.offsetWidth : 1;
    el.style.transition = 'none'; el.style.transformOrigin = '0 0'; el.style.zIndex = '8';
    el.style.transform = `translate(${(from.left - to.left) / k}px, ${(from.top - to.top) / k}px) scale(${from.width / to.width})`;
    void el.offsetWidth;
    el.style.transition = 'transform 0.55s cubic-bezier(0.23, 1, 0.32, 1)';
    el.style.transform = '';
    const t = window.setTimeout(() => { el.style.transition = ''; el.style.transformOrigin = ''; el.style.zIndex = ''; }, 620);
    return () => window.clearTimeout(t);
  }, [view]);
  // Esc, or a click anywhere outside the open card, closes it
  const overRef = useRef<HTMLElement>(null);
  const isOpen = !!open;
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); closeOver(); } };
    const onDown = (e: PointerEvent): void => {
      const t = e.target as Node | null;
      if (!t || overRef.current?.contains(t)) return;
      if (openFrom.current && openFrom.current.contains(t)) return; // its own card toggles it
      closeOver();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onDown, true); };
  }, [isOpen, closeOver]);

  const connected = !!data?.state.connected;
  const hasData = !!data && (data.storedDays > 0 || data.state.demo === true);
  const offline = !!data && !connected && !hasData;
  const device = data?.state.devices?.[0];
  const syncedAgo = agoMin(data?.state.lastSyncAt);
  const fresh = (connected && syncedAgo !== null && syncedAgo < 30) || data?.state.demo === true;
  const m: HealthMeaning | undefined = data?.meaning;
  const liveNow = view === 'now' ? m?.live ?? null : m?.live ?? null;

  // ── header (window-frame.md): the watch, the name, the views ──
  const views: Array<[HealthView, string]> = [['now', 'Now'], ['today', 'Today'], ['patterns', 'Patterns']];
  const header = (
    <div className="krnl-node-header kw-head hw-head">
      {view === 'now' && !offline
        ? <span className={`kw-dot${fresh ? ' hw-live' : ''}`} aria-hidden />
        : <button type="button" className="hw-hwatch nodrag" data-testid="health-watch" onClick={(e) => { stop(e); setOverlay(offline ? 'own' : 'device'); }} onMouseDown={stop}
            title={`${device?.model ?? 'Fitbit Air'}: ${agoText(syncedAgo)}${device?.battery !== undefined ? `, battery ${device.battery}%` : ''}`}>
            <AirHead light={fresh ? 'steady' : 'off'} label={`${device?.model ?? 'Fitbit Air'}, ${fresh ? 'data is fresh' : 'not synced recently'}. Open the device card`} />
          </button>}
      <WindowName testId="health-title">Health</WindowName>
      {offline ? <span className="kw-ctx">Not connected</span> : null}
      <span className="kw-sp" />
      {!offline && (
        <span className="kw-views nodrag" role="group" aria-label="View" data-testid="health-views">
          {views.map(([v, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={(e) => { stop(e); if (v !== view) switchView(v); }} onMouseDown={stop}>
              {v === 'now' && liveIn ? <span className="hw-livedot" aria-label="a session is running" /> : null}{label}
            </button>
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

  const cardRow = (cards: CardSpec[]): JSX.Element => (
    <div className="hw-cards" data-testid="health-stats">
      {cards.map((c) => (
        <button key={c.id} type="button" className="hw-card4 nodrag" data-card={c.id} style={{ ['--c' as string]: c.color }} aria-haspopup="dialog" aria-label={`${c.label}: ${c.value}. Open the details`}
          onClick={(e) => { stop(e); if (open?.kind === 'card' && open.id === c.id) closeOver(); else openOver({ kind: 'card', id: c.id, color: c.color }, e.currentTarget); }} onMouseDown={stop}>
          <span className="hw-k"><HIcon name={c.icon} size={14} />{c.label}</span>
          <span className="hw-v">{c.value}</span>
          {c.pic ?? <span />}
        </button>
      ))}
    </div>
  );

  let rangeRow: JSX.Element | null = null;
  let body: JSX.Element;
  let foot: JSX.Element | null = null;
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();

  if (unavailable) {
    body = <div className="hw-body hw-v-off"><p className="hw-empty">Health runs in the KRNL0 desktop app.</p></div>;
  } else if (!data || !m) {
    body = <div className="hw-body" ref={bodyRef} />;
  } else if (offline) {
    body = (
      <div className="hw-body hw-v-off" ref={bodyRef}>
        <div className={`hw-hero hw-stage-${state.stage}`}><AirStill /></div>
        <div className="hw-hello">
          <h2>See what your work does to your body</h2>
          <p>Connect your Fitbit through Google Health. KRNL0 shows how hard each work session is on you, when you work best, and when to take a break.</p>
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
  } else if (view === 'now') {
    const lv = liveNow;
    const climb = m.climbAt ?? m.breakAfter;
    const strip = (light: ReturnType<typeof lightOf>, title: JSX.Element, sub: string, word: string | null) => (
      <div className="hw-strip">
        <AirHead light={light} className="hw-strip-air" label={`The Fitbit Air; its light shows your effort now${word ? `: ${word}` : ''}`} />
        <span className="hw-who"><b>{title}</b><span>{sub}</span></span>
        {word && <span className={`hw-lightword hw-lc-${light}`}><i />{word}</span>}
      </div>
    );
    if (lv) {
      const cur = lv.now;
      const usualNow = m.usual.find((u) => u.at === Math.min(90, Math.floor(lv.elapsed / 5) * 5))?.mid ?? null;
      const compare = cur === null || usualNow === null ? '' : cur < usualNow - 6 ? 'calmer than usual' : cur > usualNow + 6 ? 'higher than usual' : 'about as usual';
      rangeRow = strip(lightOf(cur), <><span className="hw-tagdot" style={{ background: color(lv.tag) }} />{lv.name}</>, `Started ${hhmm(lv.from)} · ${lv.dataAgeMin === null ? 'waiting for the first sync' : agoText(lv.dataAgeMin)}${device?.battery !== undefined ? ` · battery ${device.battery}%` : ''}`, cur === null ? null : effortOf(cur));
      body = (
        <div key="now" className="hw-body hw-v-now" ref={bodyRef}>
          {cardRow([
            { id: 'effort', color: 'var(--hw-c-coral)', icon: 'activity', label: 'Effort now', value: cur === null ? 'Waiting' : cap(effortOf(cur)), pic: meter(cur) },
            { id: 'blocks', color: 'var(--hw-c-lime)', icon: 'timer', label: 'In this block', value: `${lv.elapsed} min`, pic: fill(climb ? lv.elapsed / climb : 0) },
            { id: 'climb', color: 'var(--hw-c-teal)', icon: 'up', label: lv.climbIn === null ? 'Your climb' : lv.climbIn > 0 ? 'Your climb in' : 'Past your climb', value: lv.climbIn === null ? 'None yet' : lv.climbIn > 0 ? `${lv.climbIn} min` : 'Break now', pic: fill(climb ? Math.min(1, lv.elapsed / climb) : 0) },
            { id: 'focused', color: 'var(--hw-c-sand)', icon: 'target', label: 'Focused', value: hoursText(m.soFar.workedMin), pic: fill(m.soFar.workedMin / 300) },
          ])}
          <div className="hw-pan hw-chartpan hw-p-live"><div className="hw-ph"><b>This session</b><span className="hw-keys"><span className="hw-key"><i />now</span><span className="hw-key"><i className="band" />your usual</span></span></div><LiveChart live={lv} usual={m.usual} climbAt={m.climbAt} /></div>
          <div className="hw-pan hw-chartpan hw-p-day"><div className="hw-ph"><b>Today so far</b></div><WorkChart rows={m.rows} color={color} liveId={LIVE_ID} onOpen={(id) => { setSessId(id); setOverlay('session'); }} /></div>
          <div className="hw-coach" data-testid="health-advice">
            <span className="hw-aic"><HIcon name={cur !== null && cur >= 50 ? 'wind' : 'coffee'} size={15} /></span>
            <p><b>{cur === null ? 'Waiting for your watch.' : `${cap(effortOf(cur))}${compare ? `, ${compare}` : ''}.`}</b> {cur !== null && cur >= 50 ? 'A minute of slow breathing usually brings it down.' : lv.climbIn ? `Your effort usually starts climbing at ${climb} min: plan a break in about ${lv.climbIn} minutes.` : climb !== null ? 'You are past your usual climb: a short break now keeps the next block easier.' : 'Your watch syncs every few minutes while you work.'}</p>
            <button type="button" className="hw-bbtn nodrag" data-breathe onClick={(e) => { stop(e); openOver({ kind: 'breathe' }, e.currentTarget.closest('.hw-coach') as HTMLElement); }} onMouseDown={stop}><HIcon name="wind" size={14} />Breathe</button>
          </div>
        </div>
      );
    } else {
      const last = m.rows[m.rows.length - 1];
      const since = last ? Math.max(0, nowMin - last.to) : null;
      rangeRow = strip(fresh ? 'calm' : 'off', <>No session running</>, `${agoText(syncedAgo)}${device?.battery !== undefined ? ` · battery ${device.battery}%` : ''}`, null);
      body = (
        <div key="idle" className="hw-body hw-v-idle" ref={bodyRef}>
          {cardRow([
            { id: 'focused', color: 'var(--hw-c-sand)', icon: 'target', label: 'Focused', value: hoursText(m.soFar.workedMin), pic: fill(m.soFar.workedMin / 300) },
            { id: 'blocks', color: 'var(--hw-c-lime)', icon: 'coffee', label: 'Since last block', value: since === null ? '–' : hoursText(since), pic: fill(since === null ? 0 : Math.min(1, since / 30)) },
            { id: 'best', color: 'var(--hw-c-yellow)', icon: 'sun', label: 'Best hours', value: m.best ? `${hhmm(m.best.from).slice(0, 2)}–${hhmm(m.best.to).slice(0, 2)}` : '–', pic: fill(0) },
            { id: 'climb', color: 'var(--hw-c-teal)', icon: 'up', label: 'Break after', value: climb !== null ? `${climb} min` : '–', pic: fill(climb ? climb / 90 : 0) },
          ])}
          <div className="hw-pan hw-next">
            <div className="hw-ph"><b>Your next block</b></div>
            <div className="hw-idle">
              <h2>{climb !== null ? `Ready for a ${climb}-minute block` : 'Ready when you are'}</h2>
              <p>{climb !== null ? 'That is how long you usually go before your effort starts climbing. ' : ''}Start the timer and this window follows the session, with your watch's light showing your effort.</p>
              <button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); startTimer(); }} onMouseDown={stop}><HIcon name="play" size={14} />Start a session</button>
            </div>
          </div>
          {m.advice && <div className="hw-coach"><span className="hw-aic"><HIcon name={m.advice.icon} size={15} /></span><p><b>{m.advice.lead}</b> {m.advice.text}</p></div>}
        </div>
      );
    }
  } else if (view === 'today') {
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
    const allLoads = m.rows.filter((r) => r.load !== null).map((r) => r.load!);
    const avg = allLoads.length ? allLoads.reduce((a, b) => a + b, 0) / allLoads.length : null;
    const ready = m.verdict.tone === 'good' ? 'Deep work' : m.verdict.tone === 'normal' ? 'Usual work' : m.verdict.tone === 'easy' ? 'Light work' : 'Not known';
    body = (
      <div key="today" className="hw-body hw-v-today" ref={bodyRef}>
        {cardRow([
          { id: 'ready', color: 'var(--hw-c-lime)', icon: 'zap', label: 'Ready for', value: ready, pic: fill(m.verdict.tone === 'good' ? 0.9 : m.verdict.tone === 'normal' ? 0.6 : m.verdict.tone === 'easy' ? 0.3 : 0) },
          { id: 'effortday', color: 'var(--hw-c-coral)', icon: 'flame', label: 'Effort', value: avg === null ? '–' : cap(effortOf(avg)), pic: meter(avg) },
          { id: 'best', color: 'var(--hw-c-yellow)', icon: 'sun', label: 'In best hours', value: m.soFar.inBestMin === null ? '–' : hoursText(m.soFar.inBestMin), pic: fill(m.best && m.soFar.inBestMin !== null ? m.soFar.inBestMin / (m.best.to - m.best.from) : 0) },
          { id: 'blocks', color: 'var(--hw-c-teal)', icon: 'coffee', label: 'Breaks', value: String(m.soFar.breaks), pic: fill(m.rows.length > 1 ? m.soFar.breaks / (m.rows.length - 1) : 0) },
        ])}
        <div className="hw-pan hw-chartpan hw-p-work"><div className="hw-ph"><b>Your work, back to back</b><span>{hoursText(m.soFar.workedMin)}</span></div><WorkChart rows={m.rows} color={color} liveId={LIVE_ID} onOpen={(id) => { setSessId(id); setOverlay('session'); }} /></div>
        <div className="hw-pan hw-chartpan hw-p-ribbon"><div className="hw-ph"><b>Your day</b><span className="hw-keys"><span className="hw-key"><i className="sleep" />sleep</span><span className="hw-key"><i className="band" />best hours</span></span></div><DayRibbon rows={m.rows} best={m.best} sleep={m.sleepSpans} nowMin={isToday ? nowMin : null} color={color} /></div>
        <div className="hw-pan hw-p-list">
          <div className="hw-ph"><b>Sessions</b><span>{m.rows.length} {m.rows.length === 1 ? 'session' : 'sessions'}</span></div>
          <div className="hw-slist">
            {m.rows.map((r) => (
              <button key={r.id} type="button" className="hw-srow nodrag" onClick={(e) => { stop(e); setSessId(r.id); setOverlay('session'); }} onMouseDown={stop} title={`${r.name}: ${r.story}`}>
                <span className="hw-tg" style={{ background: color(r.tag) }} />
                <span className="hw-nm"><b>{r.name}</b><span>{hhmm(r.from)}–{hhmm(r.to)}</span></span>
                <svg className="hw-spark" viewBox="0 0 72 24" preserveAspectRatio="none" aria-hidden>
                  {r.trace.some((v) => v !== null) && <path d={`M${r.trace.map((v, i) => `${(i / Math.max(1, r.trace.length - 1)) * 72} ${22 - ((v ?? 0) / 100) * 20}`).join('L')}`} />}
                </svg>
                <span className="hw-ef">{r.load !== null && <i style={{ background: stepColor(r.load) }} />}{r.load === null ? '–' : effortOf(r.load)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  } else {
    rangeRow = (
      <div className="kw-range hw-range">
        {[14, 30, 90].map((r) => <button key={r} type="button" className="kw-btn nodrag" aria-pressed={state.rangeDays === r} onClick={(e) => { stop(e); set({ rangeDays: r as HealthNodeState['rangeDays'] }); }}>{r} days</button>)}
        <span className="kw-sp" />
        <span className="hw-muted">{data.report.quality.sessions} sessions with the watch on</span>
      </div>
    );
    const top = m.tags[0];
    const climb = m.climbAt ?? m.breakAfter;
    body = (
      <div key="pat" className="hw-body hw-v-pat" ref={bodyRef}>
        {cardRow([
          { id: 'bestweek', color: 'var(--hw-c-yellow)', icon: 'sun', label: 'Best hours', value: m.best ? `${hhmm(m.best.from).slice(0, 2)}–${hhmm(m.best.to).slice(0, 2)}` : '–', pic: fill(m.best ? (m.best.to - m.best.from) / 720 : 0) },
          { id: 'climb', color: 'var(--hw-c-teal)', icon: 'coffee', label: 'Break after', value: climb !== null ? `${climb} min` : '–', pic: fill(climb ? climb / 90 : 0) },
          { id: 'tags', color: 'var(--hw-c-coral)', icon: 'flame', label: 'Hardest work', value: top ? cap(top.tag) : '–', pic: meter(top?.load ?? null) },
          { id: 'sleep', color: 'var(--hw-c-peri)', icon: 'moon', label: 'Sleep need', value: m.sleepNeedH !== null ? `${m.sleepNeedH} h+` : '–', pic: fill(m.sleepNeedH ? m.sleepNeedH / 9 : 0) },
        ])}
        <div className="hw-pan hw-chartpan hw-p-map"><div className="hw-ph"><b>When work is easiest</b><span className="hw-ramp">calm{[0, 1, 2, 3].map((s) => <i key={s} style={{ background: `var(--hw-e${s})` }} />)}very high</span></div><WeekMap grid={m.grid} best={m.best} /></div>
        <div className="hw-pan hw-chartpan hw-p-small"><div className="hw-ph"><b>Through a session</b></div><UsualChart usual={m.usual} climbAt={m.climbAt} /></div>
        <div className="hw-pan hw-chartpan hw-p-small hw-p-sw" data-sw={sw}>
          <div className="hw-ph"><span className="hw-sw nodrag" role="group" aria-label="Show">{([['tags', 'Kind of work'], ['sleep', 'Sleep']] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={sw === v} onClick={(e) => { stop(e); setSw(v); }} onMouseDown={stop}>{l}</button>)}</span></div>
          {sw === 'tags' ? <TagRows tags={m.tags} color={color} /> : <SleepBars buckets={m.sleep} />}
        </div>
        <div className="hw-pan hw-chartpan hw-p-small hw-p-sleep2"><div className="hw-ph"><b>The day after a night of</b></div><SleepBars buckets={m.sleep} /></div>
      </div>
    );
  }

  // ── what is open over the body ──
  let over: JSX.Element | null = null;
  if (open && m) {
    const short = (rootRef.current?.clientHeight ?? 700) < 560;
    const style = { left: open.box.left, top: open.box.top, width: open.box.width, height: open.box.height, ['--from' as string]: open.from } as React.CSSProperties;
    const closeBtn = <button type="button" className="hw-xclose nodrag" aria-label="Close" onClick={(e) => { stop(e); closeOver(); }} onMouseDown={stop} autoFocus><HIcon name="x" size={16} /></button>;
    if (open.kind === 'breathe') {
      over = (
        <section ref={overRef} className={`hw-xo hw-breathe${open.shown ? ' open' : ''}`} style={style} role="dialog" aria-label="Breathe for a minute" onMouseDown={stop}>
          <div className="hw-xh"><HIcon name="wind" size={22} /><h2>Breathe for a minute<small>Follow the light on your watch</small></h2>{closeBtn}</div>
          <Breather />
        </section>
      );
    } else {
      const d = cardDetail(open.id, m, { short, view, onBreathe: () => openOver({ kind: 'breathe' }, openFrom.current) });
      if (d) {
        over = (
          <section ref={overRef} className={`hw-xo${open.shown ? ' open' : ''}`} style={{ ...style, ['--c' as string]: open.color }} role="dialog" aria-label={d.title} onMouseDown={stop}>
            <div className="hw-xh"><HIcon name={d.icon} size={22} /><h2>{d.title}<small>{d.sub}</small></h2>{closeBtn}</div>
            <div className="hw-xb">{d.body}</div>
          </section>
        );
      }
    }
  }

  // ── the small cards (window-frame card standard) ──
  let card: JSX.Element | null = null;
  const close = <button type="button" className="hw-x nodrag" aria-label="Close" onClick={(e) => { stop(e); setOverlay(null); }}><HIcon name="x" size={14} /></button>;
  const sessRow = sessId && m ? m.rows.find((r) => r.id === sessId) ?? null : null;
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
  } else if (overlay === 'session' && sessRow) {
    const r = sessRow;
    const sc = data?.report.sessions.find((x) => x.id === r.id);
    const after = sc?.recovery ?? null;
    card = (
      <section className="hw-card" aria-label={r.name}>
        <div className="hw-ctop"><span className="hw-ic" style={{ ['--c' as string]: color(r.tag) }}><HIcon name={tagIcon(r.tag)} size={15} /></span><h2>{r.name}</h2>{close}</div>
        <div className="hw-cstrip" aria-hidden>{r.trace.map((v, i) => <i key={i} style={{ background: v === null ? 'var(--paper-3)' : stepColor(v) }} />)}</div>
        <div className="hw-block">
          <div className="hw-line"><HIcon name="clock" /><span>Time</span><span className="hw-lv">{hhmm(r.from)} to {hhmm(r.to)}</span></div>
          <div className="hw-line"><HIcon name="activity" /><span>Effort</span><span className="hw-lv">{r.load !== null ? <span className="hw-pill" style={{ ['--c' as string]: stepColor(r.load) }}><i />{effortOf(r.load)}</span> : 'not enough heart rate'}</span></div>
          <div className="hw-line"><HIcon name="up" /><span>How it went</span><span className="hw-lv hw-lw">{r.story}</span></div>
          {r.id !== LIVE_ID && <div className="hw-line"><HIcon name="down" /><span>After you stopped</span><span className="hw-lv hw-lw">{after === null ? 'not measured' : after >= 5 ? 'came back down quickly' : 'stayed up a while'}</span></div>}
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
    <div className="hw-root" ref={rootRef} data-testid="health-root" data-view={offline ? 'off' : view}>
      {header}
      {rangeRow}
      {body}
      {foot}
      {over}
      {note && <div className="hw-note" role="status">{note}</div>}
      {card && <div className="hw-scrim nodrag" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }} onMouseDown={stop}>{card}</div>}
    </div>
  );
}

/** One minute of slow breathing, paced by the watch's light: four seconds in, six out, six breaths. */
function Breather(): JSX.Element {
  const [t, setT] = useState(0);
  useEffect(() => { if (t > 60) return undefined; const id = window.setTimeout(() => setT((x) => x + 1), 1000); return () => clearTimeout(id); }, [t]);
  const done = t > 60, phase = t % 10 < 4 ? 'Breathe in' : 'Breathe out', breath = Math.min(6, Math.floor(t / 10) + 1);
  return (
    <div className="hw-xb hw-breathbody">
      <AirHead light="calm" breathe={!done} className="hw-breath-air" label="The watch light swells as you breathe in and fades as you breathe out" />
      <div className="hw-phase" aria-live="polite">{done ? 'Done' : phase}</div>
      <div className="hw-dots" aria-hidden>{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < breath ? 'on' : ''} />)}</div>
      <p className="hw-say">{done ? 'Your next reading shows whether it helped.' : 'Four seconds in, six out. Six breaths.'}</p>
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
