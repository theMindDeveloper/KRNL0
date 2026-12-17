/**
 * The Health window (Decision 76, health-biometrics F18-F42), design v4
 * (owner-approved 2026-12-11). Three views answer what a person at work asks:
 * Now (the running session: how hard is it, keep going or break?), Today (can
 * I do hard work, how did the day go?), Patterns (when am I at my best, when
 * should I stop, what drains me, how much sleep do I need?). Each view opens
 * with a row of answer cards; a card opens over the window in its colour with
 * the detail. The Fitbit Air's status light shows your effort now, and paces a
 * one-minute breather. Heart rate, HRV and sleep only feed these answers.
 */

import { StatValue, statLabel } from '../StatValue';
import { OverLayer, OverStore } from './OverLayer';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MotherFrame, MOTHER_WIDTH, MOTHER_TOTAL } from '../MotherFrame';
import { WindowName } from '../WindowName';
import { WindowIcon } from '../../ui/WindowIcon';
import { DateNav } from '../../ui/DateNav';
import { SettingsIcon } from '../../ui/SettingsIcons';
import { PhoneTopEnd } from '../../ui/PhoneTop';
import type { NodeProps } from '../types';
import { addDaysYMD, localYMD } from '../../../../shared/ymd';
import type { HealthWindowData } from '../../../../shared/health/window';
import { LIVE_ID, effortOf, hhmm, hoursText, safeLive, type HealthMeaning } from '../../../../shared/health/meaning';
import { useBoardStore } from '../../../store/boardStore';
import { boardTagLibrary, spanTagColor } from '../../../store/spanTags';
import { makeCommandHandler } from '../../Canvas/commandDispatch';
import { blockedByOtherBoard } from '../../../store/boardsInfo';
import { AirStill } from './AirStill';
import { AirHead, lightOf, type AirLight, type AirStatus } from './AirHead';
import { HIcon, tagIcon, type HealthIconName } from './icons';
import { ChartPane, DayRibbon, HeartChart, LiveChart, type MinRange, SleepBars, TagRows, UsualChart, WeekMap, WorkChart, cap, stepColor, stepIx } from './V4Charts';
import { cardDetail, type CardId, type Detail } from './CardDetail';
import { useHealthData, healthReady, onHealthReady } from './useHealthData';
import { playSwitch, snapOf, type FlipSnap } from './viewMotion';
import { breakOf, pausedOf, useLiveSession } from './useLiveSession';
import { ledStatusOf, useSyncState } from './useSyncState';
import { useCoach } from './useCoach';
import { CoachBox, CoachView, TotRing, useStretchMinutes } from './CoachParts';
import { movePill, useLeaving, useSectionDir, useTabPill } from '../sectionMotion';
import { useQuickNode } from '../quickState';
import { slotFills } from '../cardPalette';
import { PulseNow, useLiveLoad, useLiveOn, useLiveTrace } from './LivePulse';
import { LiveSetup } from './LiveSetup';
import { useLiveHr } from '../../../store/healthLive';
import type { BaselineSummary } from '../../../../shared/health/engine';
import type { LiveSession, UsualPoint } from '../../../../shared/health/meaning';
import { syncCost } from '../../../../shared/health/digest';
import { IS_WEB } from '../../../platform';
import { readServerHealthStatus, type ServerHealthStatus } from '../../../../shared/health/serverLink';
import { SetupIntro, SetupWizard, SYNC_STEP, plainError, type SetupState } from './HealthSetup';
import { type ConfirmRequest, consumeConfirmRequest, consumeConsentRequest, onConfirmRequest, onConsentRequest } from '../../../store/healthMother';
import { defaultHealthState, viewOf, type HealthConfig, type HealthNodeState, type HealthView } from './types';
import { SleepView } from './SleepView';
import './health.css';

/** Its height on the Free canvas: as tall as Analytics, the two together as tall as the Calendar (motherLayout.ts). */
export const HEALTH_CANVAS_HEIGHT = 690;

const agoMin = (iso?: string): number | null => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)) : null);
const agoText = (m: number | null): string => (m === null ? 'not synced yet' : m < 1 ? 'updated just now' : m < 60 ? `updated ${m} min ago` : m < 1440 ? `updated ${Math.round(m / 60)} h ago` : `updated ${Math.round(m / 1440)} d ago`);
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

type Overlay = null | 'device' | 'session' | 'ai' | 'confirm';
/** Each view's icon, shown in place of its name when the window is narrow. */
const VIEW_ICON: Record<HealthView, HealthIconName> = { now: 'activity', today: 'sun', sleep: 'moon', patterns: 'layers', coach: 'bulb' };
type CardSpec = { id: CardId; color: string; icon: HealthIconName; label: string; value: string; pic: JSX.Element | null; detail?: Build };
/** The Sleep view's cards bring their own details (SleepDetail.tsx). */
type Build = (height: number) => Detail;
type Open = { kind: 'card'; id: CardId; color: string; detail?: Build | undefined } | { kind: 'breathe' };
type Box = { left: number; top: number; width: number; height: number };
/** What is open over the body, where it sits and the card's box it grows from. */
type OpenOver = Open & { box: Box; from: string };


/** A card's small picture: the four effort steps, or how full something is. */
const meter = (load: number | null): JSX.Element => <span className="hw-pic" aria-hidden>{[0, 1, 2, 3].map((s) => <i key={s} className={load !== null && s <= stepIx(load) ? 'on' : ''} />)}</span>;
const fill = (f: number): JSX.Element => <span className="hw-fill" aria-hidden><i style={{ width: `${Math.round(Math.max(0, Math.min(1, f)) * 100)}%` }} /></span>;

/** The views, left to right, as the tabs show them. */
const VIEW_ORDER: readonly HealthView[] = ['now', 'today', 'sleep', 'patterns', 'coach'];

export function HealthWindow({ node, onCommand }: NodeProps<HealthNodeState, HealthConfig>): JSX.Element {
  // every choice here (view, day, range, stage) shows at once; the board catches up after (quickState.ts)
  const [quick, cmd] = useQuickNode(node as never, onCommand as never);
  const state = { ...defaultHealthState(), ...((quick as Partial<HealthNodeState> | undefined) ?? {}) };
  const view = viewOf(state.view);
  const today = localYMD(new Date());
  const [date, setDate] = useState(today);
  const [overlay, setOverlay] = useState<Overlay>(null);
  // F82: what the assistant asked to do (forget, demo, disconnect, coach reset), waiting for the user's answer
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [sessId, setSessId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // health-server-sync F21: the KRNL0 server's Google Health sync (null: no server can; undefined: not asked yet)
  const [server, setServer] = useState<ServerHealthStatus | null | undefined>(undefined);
  const [serverBusy, setServerBusy] = useState(false);
  useEffect(() => {
    const api = window.krnl;
    if (overlay !== 'device' || !api?.healthServer) return;
    void api.healthServer('status').then((r) => setServer(readServerHealthStatus((r.data as { server?: unknown } | undefined)?.server))).catch(() => setServer(null));
  }, [overlay]);
  const serverSwitch = (on: boolean): void => {
    const api = window.krnl;
    if (!api?.healthServer || serverBusy) return;
    setServerBusy(true);
    void api.healthServer(on ? 'on' : 'off').then(async (r) => {
      setNote(r.message);
      const s = await api.healthServer?.('status');
      setServer(readServerHealthStatus((s?.data as { server?: unknown } | undefined)?.server));
    }).catch(() => undefined).finally(() => setServerBusy(false));
  };
  const [sw, setSw] = useState<'tags' | 'sleep'>('tags');
  // F54: Today's main chart shows your work or your heart rate; the heart rate zooms
  const [dayChart, setDayChart] = useState<'work' | 'heart'>('work');
  const [zoom, setZoom] = useState<MinRange>([0, 1440]);
  useEffect(() => { setZoom([0, 1440]); }, [date]);
  const [coachSec, setCoachSec] = useState<'learned' | 'trying' | 'history'>('learned');
  // health-biometrics F45-F50: the guided own-project setup, and whether this build has the shared key
  const [setup, setSetup] = useState<SetupState | null>(null);
  const [shared, setShared] = useState<boolean | null>(null);
  // health-biometrics F63-F69: live heart rate over Bluetooth (its setup step, and what changes rarely)
  const [liveSetup, setLiveSetup] = useState<number | null>(null);
  const liveOn = useLiveOn();
  const liveStatus = useLiveHr((s) => s.view.status);
  const liveDevice = useLiveHr((s) => s.view.device?.name ?? null);
  const liveSwitch = useLiveHr((s) => s.view.on);
  const liveIn = useLiveSession();
  // F70: a paused timer is not "no session": Now says so, with the block's minutes (its work is in the time log)
  const pausedLabel = useBoardStore((s) => pausedOf(s.board?.nodes.find((n) => n.kind === 'pomo' && n.isMother)?.state)?.label ?? null);
  const pausedMin = useBoardStore((s) => pausedOf(s.board?.nodes.find((n) => n.kind === 'pomo' && n.isMother)?.state)?.minutes ?? 0);
  // F76: on a pomodoro break Now says so, with minutes left (a tick each 20 s while the break runs)
  const breakStarted = useBoardStore((s) => { const p = s.board?.nodes.find((n) => n.kind === 'pomo' && n.isMother)?.state as { status?: string; startedAt?: string | null } | undefined; return p?.status === 'break' ? p.startedAt ?? '' : null; });
  const [breakTick, setBreakTick] = useState(0);
  useEffect(() => { if (breakStarted === null) return undefined; const t = window.setInterval(() => setBreakTick((x) => x + 1), 20_000); return () => window.clearInterval(t); }, [breakStarted]);
  const breakLeft = useMemo(() => (breakStarted === null ? null : breakOf(useBoardStore.getState().board?.nodes.find((n) => n.kind === 'pomo' && n.isMother)?.state, Date.now())?.leftMin ?? 0), [breakStarted, breakTick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Decision 75: the study coach (its answers go through `krnl coach …`)
  const coach = useCoach(liveIn, view === 'coach');
  const { data, unavailable, reload } = useHealthData(view === 'now' ? today : date, state.rangeDays, liveIn);
  const baseline = data?.report.baseline ?? null;
  const liveLoad = useLiveLoad(baseline);
  const board = useBoardStore((s) => s.board);
  const library = useMemo(() => boardTagLibrary(board), [board]);
  const color = useCallback((tag: string | null): string => spanTagColor(library, tag) || 'var(--ink-3)', [library]);
  const api = window.krnl;
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // the wide layout (>= 780 px, the same line as the CSS) puts the coach's checks beside its rules
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = rootRef.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => setWide(el.offsetWidth >= 780));
    ro.observe(el); setWide(el.offsetWidth >= 780);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (consumeConsentRequest()) setOverlay('ai');
    return onConsentRequest(() => setOverlay('ai'));
  }, []);
  useEffect(() => {
    const show = (r: ConfirmRequest): void => { setConfirmReq(r); setOverlay('confirm'); };
    const waiting = consumeConfirmRequest();
    if (waiting) show(waiting);
    return onConfirmRequest(show);
  }, []);
  // F57: opening the Health window syncs when the last sync is more than 5 minutes old (the main process decides)
  useEffect(() => { void window.krnl?.healthTrigger?.('open')?.catch(() => undefined); }, []);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 4500); return () => clearTimeout(t); }, [note]);

  const set = useCallback((patch: Partial<HealthNodeState>) => cmd('health.set', patch as Record<string, unknown>), [cmd]);
  const run = useCallback(async (p: Promise<{ ok: boolean; message: string }> | undefined) => {
    if (!p) return;
    const r = await p.catch((e: unknown) => ({ ok: false, message: String(e) }));
    setNote(r.message); reload();
  }, [reload]);
  // F53: every sync (yours, the 15-minute one, the 5-minute one in a session) shows on the button;
  // a failure says why, a success needs no message (the button and the times say it)
  const [sync, startSync] = useSyncState((s) => { reload(); if (s.ok === false && s.message) setNote(s.message); });
  // F56: a failed sync holds the watch light red until the next good sync or until you have seen it (the device card)
  const [errSeen, setErrSeen] = useState(false);
  useEffect(() => { if (sync?.running) setErrSeen(false); }, [sync?.running]);
  useEffect(() => { if (overlay === 'device') setErrSeen(true); }, [overlay]);
  // "Start a session" starts the timer, or resumes it when it is paused or on a break
  // F75: "Still working?" Stop ends the running block as the timer's own Stop does
  const stopTimer = useCallback(() => {
    const pomo = useBoardStore.getState().board?.nodes.find((n) => n.kind === 'pomo' && n.isMother);
    if (pomo) void makeCommandHandler(pomo.id)('pomo.stop');
  }, []);
  const startTimer = useCallback(() => {
    const pomo = useBoardStore.getState().board?.nodes.find((n) => n.kind === 'pomo' && n.isMother);
    if (!pomo) { setNote('There is no timer on this board to start.'); return; }
    const status = (pomo.state as { status?: string } | undefined)?.status;
    if (status === 'paused' || status === 'break') { void makeCommandHandler(pomo.id)('pomo.resume'); return; }
    if (status === 'running') return;
    if (blockedByOtherBoard()) return;
    void makeCommandHandler(pomo.id)('pomo.start');
  }, []);

  // ── a card (or the breather) opens over the body: it grows from where it sits ──
  // What is open lives in a small store of its own, read only by <OverLayer>: opening and closing
  // never re-render this window (its charts), and the growth is started by a class in the same
  // frame as the click (owner, 2026-12-13: "you click, and there is like 1 second"). OverLayer.tsx.
  const overStore = useMemo(() => new OverStore<OpenOver>(), []);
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
    // As wide as the row of cards it grew from, so none peeks out beside it.
    const row = el?.closest('.kw-stats')?.getBoundingClientRect();
    if (row && row.width > 0) {
      // a little larger than the row, so no card's edge shows around the open one (as in Analytics)
      box.width = Math.max(box.width, (row.right - rr.left) / k - box.left) + 6;
      box.height += 6; box.left -= 3; box.top -= 3;
    }
    const sc = el?.getBoundingClientRect();
    const c = sc
      ? { left: (sc.left - rr.left) / k, right: (sc.right - rr.left) / k, top: (sc.top - rr.top) / k, bottom: (sc.bottom - rr.top) / k }
      : { left: box.left + box.width / 2, right: box.left + box.width / 2, top: box.top + box.height - 30, bottom: box.top + box.height - 30 };
    const from = `${c.top - box.top}px ${box.left + box.width - c.right}px ${box.top + box.height - c.bottom}px ${c.left - box.left}px`;
    return { box, from };
  }, []);
  const overRef = useRef<HTMLElement>(null);
  const closing = useRef(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const openOver = useCallback((o: Open, el: HTMLElement | null) => {
    const g = geometry(el); if (!g) return;
    window.clearTimeout(closeTimer.current);
    closing.current = false;
    openFrom.current = el;
    overStore.set({ ...o, ...g });
  }, [geometry, overStore]);
  const closeOver = useCallback(() => {
    if (!overStore.get() || closing.current) return;
    closing.current = true;
    const ov = overRef.current;
    if (ov) {
      // the clip comes back (full size, so nothing shows) before it closes into the card, where the card is now
      if (ov.hasAttribute('data-settled')) { ov.style.transition = 'none'; ov.removeAttribute('data-settled'); void ov.offsetWidth; ov.style.transition = ''; }
      const g = geometry(openFrom.current && openFrom.current.isConnected ? openFrom.current : null);
      if (g) ov.style.setProperty('--from', g.from);
      ov.classList.remove('open');
    }
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
    closeTimer.current = window.setTimeout(() => { closing.current = false; overStore.set(null); openFrom.current?.focus?.({ preventScroll: true }); }, still ? 0 : 170); // closes in 150 ms
  }, [geometry, overStore]);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  // the view changing closes what is open
  useEffect(() => { window.clearTimeout(closeTimer.current); closing.current = false; overStore.set(null); }, [view, overStore]);

  // Switching views: the content switches at once; only the watch travels
  // (between the Now strip and the header, viewMotion.ts). Nothing moves under
  // reduced motion.
  const flipFrom = useRef<FlipSnap | null>(null);
  const switchView = useCallback((v: HealthView) => { flipFrom.current = rootRef.current ? snapOf(rootRef.current) : null; set({ view: v }); }, [set]);
  // The settings sheet fills its window, never a hole (owner, 2026-12-12): the watch on top takes
  // the height the rows leave when it can be 100px or more; else, in a wide window, it stands at
  // the left and the rows fill the right; else the sheet scrolls.
  const [sheetEl, setSheetEl] = useState<HTMLElement | null>(null);
  const fitSheet = useRef<() => void>(() => undefined);
  useLayoutEffect(() => { fitSheet.current(); }); // its rows change with the connection
  useLayoutEffect(() => {
    const sheet = sheetEl;
    if (!sheet || typeof ResizeObserver === 'undefined') return undefined;
    const fit = (): void => {
      const grid = sheet.querySelector<HTMLElement>('.hw-setgrid'), block = grid?.querySelector<HTMLElement>('.hw-block');
      const head = sheet.querySelector<HTMLElement>('.kw-sheet__head'), foot = sheet.querySelector<HTMLElement>('.kw-sheet__foot');
      if (!grid || !block || !head || !foot) return;
      delete grid.dataset['layout']; // the rows' own heights, not stretched
      const rows = Array.from(block.children).reduce((h, el) => h + (el as HTMLElement).offsetHeight, 0) + Math.max(0, block.children.length - 1) * (parseFloat(getComputedStyle(block).rowGap) || 0);
      const room = sheet.clientHeight - head.offsetHeight - foot.offsetHeight - 12 * 2 - 12;
      grid.dataset['layout'] = room - rows - 12 >= 100 ? 'stack' : sheet.clientWidth >= 560 ? 'side' : 'scroll';
    };
    fitSheet.current = fit;
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(sheet);
    return () => { ro.disconnect(); fitSheet.current = () => undefined; };
  }, [sheetEl]);

  // the tab's pill slides to the new view, the view settles in from that side (sectionMotion.ts)
  const tabsRef = useTabPill();
  const secDir = useSectionDir(VIEW_ORDER, view);
  // the settings sheet stays a moment as it closes, to slide away
  const [, sheetLeaving] = useLeaving(overlay === 'device', 100);
  // the tour shows the view its words are about (F83: the Coach and Now steps switch the view)
  useEffect(() => {
    const toCoach = (): void => switchView('coach'), toNow = (): void => switchView('now');
    window.addEventListener('krnl:health-view-coach', toCoach);
    window.addEventListener('krnl:health-view-now', toNow);
    return () => { window.removeEventListener('krnl:health-view-coach', toCoach); window.removeEventListener('krnl:health-view-now', toNow); };
  }, [switchView]);
  useLayoutEffect(() => {
    const from = flipFrom.current; flipFrom.current = null;
    const root = rootRef.current;
    if (!from || !root || typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    return playSwitch(root, bodyRef.current, from);
  }, [view]);

  const connected = !!data?.state.connected;
  const hasData = !!data && (data.storedDays > 0 || data.state.demo === true);
  const offline = !!data && !connected && !hasData;
  const device = data?.state.devices?.[0];
  const syncedAgo = agoMin(data?.state.lastSyncAt);
  const fresh = (connected && syncedAgo !== null && syncedAgo < 30) || data?.state.demo === true;
  const m: HealthMeaning | undefined = data?.meaning;
  const clock = (ms: number): string => { const d = new Date(ms); return hhmm(d.getHours() * 60 + d.getMinutes()); };
  const syncLook: 'run' | 'ok' | 'fail' | undefined = sync?.running ? 'run' : sync?.fresh ? (sync.ok ? 'ok' : 'fail') : sync?.ok === false ? 'fail' : undefined;
  const syncWords = sync?.running ? `Syncing since ${clock(sync.since)}` : syncLook === 'ok' ? `Synced ${clock(Date.now())}` : syncLook === 'fail' && sync?.fresh ? 'Sync failed' : '';
  // F56: what the watch light says, first match wins: error, syncing, just saved, then normal
  const ledStatus: AirStatus = ledStatusOf(sync, errSeen);
  const ledWords = ledStatus === 'error' ? `Sync failed: ${(sync?.message ?? 'Google Health did not answer').replace(/\.$/, '')}`
    : ledStatus === 'sync' ? 'Syncing'
    : ledStatus === 'saved' ? `Saved ${clock(sync?.endedAt ?? Date.now())}` : null;
  const syncTitle = sync?.running ? `Syncing since ${clock(sync.since)}…`
    : `${syncLook === 'fail' && sync?.message ? `The last sync failed: ${sync.message} ` : ''}${data?.state.lastSyncAt ? `Synced at ${clock(Date.parse(data.state.lastSyncAt))}${data.state.lastSyncMs !== undefined ? ` (${syncCost(data.state).slice(3)})` : ''}` : 'Not synced yet'}${data?.pulse ? `; newest heart rate from ${clock(Date.parse(data.pulse.at))}` : ''}. KRNL0 syncs by itself every 15 minutes, every 5 while a session runs. Sync now`;
  const liveNow = view === 'now' ? m?.live ?? null : m?.live ?? null;
  // F66: while the watch sends over Bluetooth, the effort now comes from its last 30 seconds
  const nowLoad = liveLoad ?? liveNow?.now ?? null;
  // time on task: one number for the ring, the cards, the coach box and the detail card, from one stretch start
  const stretchNow = useStretchMinutes(liveNow ? safeLive(liveNow).stretchFrom : NaN, liveNow?.stretch ?? 0);
  const breakAfterNow = m?.breakAfter ?? 90;
  const breakInNow = Math.max(0, breakAfterNow - stretchNow);
  // the setup shows until the first sync has stored something (then the views take over)
  // (also when signed out with stored days or demo data: the device card's Own project opens it)
  const inSetup = !!setup && (!connected || (setup.step === SYNC_STEP && !hasData));
  const inLiveSetup = liveSetup !== null && !inSetup && !offline;
  const plain = offline || inSetup || inLiveSetup;
  useEffect(() => { if (offline && shared === null) void api?.healthClients?.().then((c) => setShared(c.shared)).catch(() => setShared(false)); }, [offline, shared, api]);
  useEffect(() => { if (setup && setup.step === SYNC_STEP && hasData) setSetup(null); }, [setup, hasData]);
  useEffect(() => { if (!inSetup || setup?.step !== SYNC_STEP) return undefined; const t = setInterval(reload, 3000); return () => clearInterval(t); }, [inSetup, setup?.step, reload]);
  const connectShared = async (): Promise<void> => {
    const r = await api?.healthConnect?.('shared').catch(() => ({ ok: false, message: '' }));
    if (!r) return;
    if (r.ok) { setSetup({ step: SYNC_STEP, project: null }); reload(); return; }
    const reason = (r as { reason?: string }).reason;
    // no shared key in this build: straight into the guided setup, no notice
    if (reason === 'notSetUp') setSetup({ step: 0, project: null }); else setNote(plainError(r));
  };

  // ── header (window-frame.md): the watch, the name, the views ──
  const views: Array<[HealthView, string]> = [['now', 'Now'], ['today', 'Today'], ['sleep', 'Sleep'], ['patterns', 'Patterns'], ['coach', 'Coach']];
  const header = (
    <div className="krnl-node-header kw-head hw-head">
      {/* window-frame.md: the icon and the name, as every window starts (the watch is the device key at the right) */}
      <WindowIcon kind="health" />
      <WindowName testId="health-title">Health</WindowName>
      {plain ? <span className="kw-ctx hw-offctx">{inSetup ? 'Setup' : inLiveSetup ? 'Live heart rate' : 'Not connected'}</span> : null}
      <span className="kw-sp" />
      {connected && !IS_WEB && (
        <>
          <span className="hw-synctext kw-away" aria-live="polite" data-away={overlay === 'device' || undefined}>{syncWords}</span>
          <button type="button" data-away={overlay === 'device' || undefined} aria-hidden={overlay === 'device' || undefined} className="kw-btn kw-away nodrag hw-syncbtn" data-sync={syncLook} title={syncTitle} aria-label={sync?.running ? 'Syncing' : 'Sync now'} aria-busy={!!sync?.running} onClick={(e) => { stop(e); startSync(); }} onMouseDown={stop}>
            <HIcon name={syncLook === 'ok' ? 'check' : syncLook === 'fail' ? 'info' : 'sync'} size={15} />
          </button>
        </>
      )}
      {inSetup || inLiveSetup
        ? <button type="button" className="kw-btn nodrag" title="Leave the setup" aria-label="Leave the setup" onClick={(e) => { stop(e); setSetup(null); setLiveSetup(null); }} onMouseDown={stop}><HIcon name="x" size={15} /></button>
        : !plain && !unavailable && !IS_WEB && (
          // The device key: the settings mark in every view (owner, 2026-12-12); the watch is shown in Now only.
          <button type="button" className="kw-btn kw-gear nodrag" data-on={overlay === 'device' || undefined} data-testid="health-device" title={overlay === 'device' ? 'Done' : 'Device and settings'} aria-label={overlay === 'device' ? 'Close settings' : 'Device and settings'} aria-expanded={overlay === 'device'} onClick={(e) => { stop(e); setOverlay(overlay === 'device' ? null : 'device'); }} onMouseDown={stop}>
            {overlay === 'device' ? <SettingsIcon name="check" size={12} /> : <SettingsIcon name="settings" size={12} />}
          </button>
        )}
      {/* phone-web F3c — the phone's top ends in the board and the gear, as every view's does. */}
      <PhoneTopEnd />
    </div>
  );

  // the stat card standard (window-frame.css .kw-stat, Analytics' cards too); no colour twice in a row
  const cardRow = (cards: CardSpec[]): JSX.Element => {
    const fills = slotFills(cards.length);
    return (
      <div className="hw-cards kw-stats" data-testid="health-stats">
        {cards.map((c, i) => (
          <button key={c.id} type="button" className="hw-card4 kw-stat nodrag" data-card={c.id} style={{ ['--c' as string]: fills[i] }} aria-haspopup="dialog" aria-label={`${c.label}: ${c.value}. Open the details`}
            onClick={(e) => { stop(e); const cur = overStore.get(); if (cur?.kind === 'card' && cur.id === c.id && !closing.current) closeOver(); else openOver({ kind: 'card', id: c.id, color: fills[i]!, detail: c.detail }, e.currentTarget); }} onMouseDown={stop}>
            {c.pic ? <span className="kw-stat__c">{c.pic}</span> : null}
            <span className="kw-stat__ic" aria-hidden><HIcon name={c.icon} size={24} /></span><span className="kw-stat__l">{statLabel(c.label)}</span>
            <StatValue>{c.value}</StatValue>
          </button>
        ))}
      </div>
    );
  };

  let rangeRow: JSX.Element | null = null;
  /** The fact at the toolbar's right (Analytics: "Focus 17h 23m"). */
  let fact: JSX.Element | null = null;
  let body: JSX.Element;
  let foot: JSX.Element | null = null;
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();

  if (unavailable) {
    body = <div className="hw-body hw-v-off"><p className="hw-empty">Health runs in the KRNL0 desktop app.</p></div>;
  } else if (inSetup && setup) {
    body = <SetupWizard state={setup} set={setSetup} onNote={setNote} />;
  } else if (inLiveSetup && liveSetup !== null) {
    body = <LiveSetup step={liveSetup} set={setLiveSetup} onNote={setNote} baseline={baseline} />;
  } else if (offline && IS_WEB) {
    // Decision 77 phase B: the website shows what a computer synced; Google is connected in the desktop app.
    body = <div className="hw-body hw-v-off" data-testid="health-web-empty"><p className="hw-empty">Your heart rate, nights and sessions show here once KRNL0 on your computer is connected to Google Health and syncs with this server.</p></div>;
  } else if (offline) {
    body = <SetupIntro stage={state.stage} />;
    foot = (
      <div className="kw-foot hw-foot">
        {shared === null ? null : shared
          ? <><button type="button" className="kw-action nodrag" onClick={(e) => { stop(e); setSetup({ step: 0, project: null }); }} onMouseDown={stop}>Use my own project</button>
              <button type="button" className="kw-action kw-action--primary nodrag" data-testid="health-connect" onClick={(e) => { stop(e); void connectShared(); }} onMouseDown={stop}><HIcon name="cloud" size={15} />Connect Google Health</button></>
          : <button type="button" className="kw-action kw-action--primary nodrag" data-testid="health-connect" onClick={(e) => { stop(e); setSetup({ step: 0, project: null }); }} onMouseDown={stop}><HIcon name="cloud" size={15} />Set up Google Health</button>}
      </div>
    );
  } else if (view === 'coach') {
    // Decision 75: what the study coach learned, is trying and offered. It needs no watch.
    fact = <span className="kw-tot"><span>{coach.out?.demo || data?.state.demo ? 'Demo data' : 'At most one idea a day'}</span></span>;
    body = (
      <div key="coach" className={`hw-body hw-v-coach kw-pad kw-sec${wide ? ' hw-wide' : ''}`} ref={bodyRef} data-testid="health-coach">
        <CoachView out={coach.out} section={coachSec} setSection={setCoachSec} act={coach.act} onNote={setNote} wide={wide} />
      </div>
    );
  } else if (!data || !m) {
    body = <div className="hw-body" ref={bodyRef} />;
  } else if (view === 'sleep') {
    body = <SleepView date={date} setDate={setDate} days={data.report.days} bodyRef={bodyRef} cardRow={cardRow} />;
  } else if (view === 'now') {
    // every number checked: never NaN on screen (an older main process may not send a field yet)
    const lv = liveNow ? { ...safeLive(liveNow), stretch: stretchNow, breakIn: breakInNow } : null;
    // breaks come from time on task (research A1): a real break by m.breakAfter minutes in a row
    // F51: the newest heart rate, its last hour and its age, beside the watch (Google has it after the phone syncs)
    const pulse = data.pulse ?? null;
    const wordLight = (w: string | null): AirLight => (w === 'calm' ? 'calm' : w === 'steady' ? 'steady' : w === 'high' ? 'high' : w === 'very high' ? 'vhigh' : 'off');
    const strip = (light: AirLight, title: JSX.Element, sub: string, word: string | null, ring: JSX.Element | null = null) => (
      <div className={`hw-strip${ring ? ' hw-strip-ring' : ''}`}>
        <AirHead light={light} status={ledStatus} className="hw-strip-air" label={`The Fitbit Air: ${ledWords ?? (word ? `your effort now, ${word}` : light === 'dim' ? 'data is fresh' : 'not synced recently')}`} />
        {ring}
        <span className="hw-who"><b>{title}</b><PulseNow cloud={pulse} baseline={baseline} inline /><span>{sub}</span></span>
        <PulseNow cloud={pulse} baseline={baseline} />
        {word && <span className={`hw-lightword hw-lc-${wordLight(word)}`}><i />{word}</span>}
      </div>
    );
    if (lv) {
      const cur = nowLoad;
      const usualNow = m.usual.find((u) => u.at === Math.min(90, Math.floor(lv.elapsed / 5) * 5))?.mid ?? null;
      const compare = cur === null || usualNow === null ? '' : cur < usualNow - 6 ? 'calmer than usual' : cur > usualNow + 6 ? 'higher than usual' : 'about as usual';
      // every view starts with its card row at the same place; the session strip comes under it
      const nowStrip = strip(lightOf(cur), <><span className="hw-tagdot" style={{ background: color(lv.tag) }} />{lv.name}</>, pulse || liveOn ? `Started ${hhmm(lv.from)}` : `Started ${hhmm(lv.from)} · ${lv.dataAgeMin === null ? 'waiting for the first sync' : agoText(lv.dataAgeMin)}`, cur === null ? null : effortOf(cur), <TotRing minutes={stretchNow} due={m.breakAfter} />);
      body = (
        <div key="now" className="hw-body hw-v-now kw-pad kw-sec" ref={bodyRef}>
          {cardRow([
            { id: 'effort', color: 'var(--hw-c-coral)', icon: 'activity', label: 'Effort now', value: cur === null ? 'Waiting' : cap(effortOf(cur)), pic: meter(cur) },
            { id: 'blocks', color: 'var(--hw-c-lime)', icon: 'timer', label: lv.stretch > lv.elapsed ? 'Without a break' : 'In this block', value: `${lv.stretch} min`, pic: fill(lv.stretch / m.breakAfter) },
            { id: 'climb', color: 'var(--hw-c-teal)', icon: 'coffee', label: lv.breakIn > 0 ? 'Break in' : 'Break', value: lv.breakIn > 0 ? `${lv.breakIn} min` : 'Now', pic: fill(Math.min(1, lv.stretch / m.breakAfter)) },
            { id: 'focused', color: 'var(--hw-c-sand)', icon: 'target', label: 'Focused', value: hoursText(m.soFar.workedMin), pic: fill(m.soFar.workedMin / 300) },
          ])}
          {nowStrip}
          <ChartPane className="hw-p-live" title={<b>This session</b>} aside={<span className="hw-keys"><span className="hw-key"><i />now</span><span className="hw-key"><i className="band" />your usual</span></span>}>
            {(read) => <LiveChartLive live={lv} usual={m.usual} breakAt={lv.elapsed + lv.breakIn} onRead={read} start={liveIn?.start ?? null} baseline={baseline} />}
          </ChartPane>
          <ChartPane className="hw-p-day" title={<b>Today so far</b>}>
            {(read) => <WorkChart rows={m.rows} color={color} liveId={LIVE_ID} onOpen={(id) => { setSessId(id); setOverlay('session'); }} onRead={read} />}
          </ChartPane>
          {lv.forgotten && liveIn && !keptRunning.has(liveIn.start) ? <ForgottenBox minutes={lv.elapsed} onStop={stopTimer} onKeep={() => { keptRunning.add(liveIn.start); setNote('Keep going: the timer runs on.'); }} /> : <CoachBox out={coach.out} stretch={lv.stretch} breakAfter={m.breakAfter} act={coach.act} onNote={setNote} onOpenCoach={() => switchView('coach')} onBreathe={(el) => openOver({ kind: 'breathe' }, el)} />}
        </div>
      );
    } else {
      const last = m.rows[m.rows.length - 1];
      const since = last ? Math.max(0, nowMin - last.to) : null;
      // the battery lives in the device card and the header's tooltip; the strip keeps room for the heart rate
      const lastBlock = m.rows[m.rows.length - 1];
      const idleStrip = pausedLabel !== null
        ? strip(fresh ? 'dim' : 'off', <>Paused · {pausedLabel}</>, `${pausedMin} min in this block · saved`, null)
        : breakLeft !== null
          ? strip(fresh ? 'dim' : 'off', <>On a break · {breakLeft} min left</>, lastBlock ? `after ${lastBlock.name}, ${Math.max(0, lastBlock.worked)} min` : 'Breathe, stretch, look away', null)
          : strip(fresh ? 'dim' : 'off', <>No session running</>, agoText(syncedAgo), pulse?.effort ?? null);
      body = (
        <div key="idle" className="hw-body hw-v-idle kw-pad kw-sec" ref={bodyRef}>
          {cardRow([
            { id: 'focused', color: 'var(--hw-c-sand)', icon: 'target', label: 'Focused', value: hoursText(m.soFar.workedMin), pic: fill(m.soFar.workedMin / 300) },
            { id: 'blocks', color: 'var(--hw-c-lime)', icon: 'coffee', label: 'Since last block', value: since === null ? '–' : hoursText(since), pic: fill(since === null ? 0 : Math.min(1, since / 30)) },
            { id: 'best', color: 'var(--hw-c-yellow)', icon: 'sun', label: 'Calmest hours', value: m.best ? `${hhmm(m.best.from).slice(0, 2)}–${hhmm(m.best.to).slice(0, 2)}` : '–', pic: fill(0) },
            { id: 'climb', color: 'var(--hw-c-teal)', icon: 'timer', label: 'Usual stretch', value: m.stretchMin !== null ? `${m.stretchMin} min` : '–', pic: fill(m.stretchMin !== null ? m.stretchMin / m.breakAfter : 0) },
          ])}
          {idleStrip}
          <div className="hw-pan hw-next">
            <div className="hw-ph"><b>Your next block</b></div>
            <div className="hw-idle">
              {breakLeft !== null
                ? <><h2>On a break</h2>
                  <p>{breakLeft > 0 ? `${breakLeft} minutes left. ` : 'The break is over. '}Away from the screen is the break that helps most.</p>
                  <button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); startTimer(); }} onMouseDown={stop}><HIcon name="play" size={14} />Back to work</button></>
                : pausedLabel !== null
                ? <><h2>Paused</h2>
                  <p>Your {pausedMin} minutes on {pausedLabel} are saved. Resume when you are back: a pause under 5 minutes is not a real break.</p>
                  <button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); startTimer(); }} onMouseDown={stop}><HIcon name="play" size={14} />Resume</button></>
                : <><h2>Ready when you are</h2>
                  <p>Start the timer and this window follows the session, with your watch's light showing your effort. A real break about every {m.breakAfter} minutes helps.</p>
                  <button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); startTimer(); }} onMouseDown={stop}><HIcon name="play" size={14} />Start a session</button></>}
            </div>
          </div>
          <CoachBox out={coach.out} stretch={null} breakAfter={m.breakAfter} act={coach.act} onNote={setNote} onOpenCoach={() => switchView('coach')} onBreathe={(el) => openOver({ kind: 'breathe' }, el)} />
        </div>
      );
    }
  } else if (view === 'today') {
    const isToday = date === today;
    fact = <span className="kw-tot">{data.state.demo ? <span className="hw-demo">Demo data</span> : null}<span>Focused <b>{hoursText(m.soFar.workedMin)}</b></span></span>;
    const zoomed = zoom[0] > 0 || zoom[1] < 1440;
    const allLoads = m.rows.filter((r) => r.load !== null).map((r) => r.load!);
    const avg = allLoads.length ? allLoads.reduce((a, b) => a + b, 0) / allLoads.length : null;
    // how rested the body looks, never what work it is ready for (research A4)
    const ready = m.verdict.tone === 'good' ? 'Well rested' : m.verdict.tone === 'normal' ? 'As usual' : m.verdict.tone === 'easy' ? 'Less rested' : 'Not known';
    body = (
      <div key="today" className="hw-body hw-v-today kw-pad kw-sec" ref={bodyRef}>
        {cardRow([
          { id: 'ready', color: 'var(--hw-c-lime)', icon: 'moon', label: 'Rested', value: ready, pic: fill(m.verdict.tone === 'good' ? 0.9 : m.verdict.tone === 'normal' ? 0.6 : m.verdict.tone === 'easy' ? 0.3 : 0) },
          { id: 'effortday', color: 'var(--hw-c-coral)', icon: 'flame', label: 'Effort', value: avg === null ? '–' : cap(effortOf(avg)), pic: meter(avg) },
          { id: 'best', color: 'var(--hw-c-yellow)', icon: 'sun', label: 'In calm hours', value: m.soFar.inBestMin === null ? '–' : hoursText(m.soFar.inBestMin), pic: fill(m.best && m.soFar.inBestMin !== null ? m.soFar.inBestMin / (m.best.to - m.best.from) : 0) },
          { id: 'blocks', color: 'var(--hw-c-teal)', icon: 'coffee', label: 'Breaks', value: String(m.soFar.breaks), pic: fill(m.rows.length > 1 ? m.soFar.breaks / (m.rows.length - 1) : 0) },
        ])}
        <ChartPane className="hw-p-work"
          title={<span className="hw-psw nodrag" role="group" aria-label="Chart" data-testid="health-daychart">
            {([['work', 'Your work'], ['heart', 'Heart rate']] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={dayChart === v} onClick={(e) => { stop(e); setDayChart(v); }} onMouseDown={stop}>{l}</button>)}
          </span>}
          aside={dayChart === 'work' ? <span>{hoursText(m.soFar.workedMin)}</span>
            : zoomed ? <span className="hw-zoom"><span className="hw-zr">{hhmm(zoom[0])}–{hhmm(Math.min(1439, zoom[1]))}</span><button type="button" className="nodrag" onClick={(e) => { stop(e); setZoom([0, 1440]); }} onMouseDown={stop}>Whole day</button></span>
            : <span className="hw-zoom"><span className="hw-hint">Drag across to zoom</span></span>}>
          {(read) => dayChart === 'work'
            ? <WorkChart rows={m.rows} color={color} liveId={LIVE_ID} onOpen={(id) => { setSessId(id); setOverlay('session'); }} onRead={read} />
            : <HeartChart minutes={data.day.minutes ?? []} calm={data.day.calm} rows={m.rows} sleep={m.sleepSpans} nowMin={isToday ? nowMin : null} color={color} range={zoom} onRange={setZoom} onRead={read} />}
        </ChartPane>
        <ChartPane className="hw-p-ribbon" title={<b>Your day</b>} aside={<span className="hw-keys"><span className="hw-key"><i className="sleep" />sleep</span><span className="hw-key"><i className="band" />calmest hours</span></span>}>
          {(read) => <DayRibbon rows={m.rows} best={m.best} sleep={m.sleepSpans} nowMin={isToday ? nowMin : null} color={color} onRead={read} />}
        </ChartPane>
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
    fact = <span className="kw-tot">{data.state.demo ? <span className="hw-demo">Demo data</span> : null}<span><b>{data.report.quality.sessions}</b> {data.report.quality.sessions === 1 ? 'session' : 'sessions'}<span className="hw-count-x"> with your watch</span></span></span>;
    const top = m.tags[0];
    body = (
      <div key="pat" className="hw-body hw-v-pat kw-pad kw-sec" ref={bodyRef}>
        {cardRow([
          { id: 'bestweek', color: 'var(--hw-c-yellow)', icon: 'sun', label: 'Calmest hours', value: m.best ? `${hhmm(m.best.from).slice(0, 2)}–${hhmm(m.best.to).slice(0, 2)}` : '–', pic: fill(m.best ? (m.best.to - m.best.from) / 720 : 0) },
          { id: 'climb', color: 'var(--hw-c-teal)', icon: 'timer', label: 'Usual stretch', value: m.stretchMin !== null ? `${m.stretchMin} min` : '–', pic: fill(m.stretchMin !== null ? m.stretchMin / m.breakAfter : 0) },
          { id: 'tags', color: 'var(--hw-c-coral)', icon: 'flame', label: 'Most effort', value: top ? cap(top.tag) : '–', pic: meter(top?.load ?? null) },
          { id: 'sleep', color: 'var(--hw-c-peri)', icon: 'moon', label: 'Sleep', value: `${m.sleepNeedH ?? 7} h+`, pic: fill((m.sleepNeedH ?? 7) / 9) },
        ])}
        <ChartPane className="hw-p-map" title={<b>When work is calmest</b>} aside={<span className="hw-ramp">calm{[0, 1, 2, 3].map((s) => <i key={s} style={{ background: `var(--hw-e${s})` }} />)}very high</span>}>
          {(read) => <WeekMap grid={m.grid} best={m.best} onRead={read} />}
        </ChartPane>
        <ChartPane className="hw-p-small" title={<b>Through a session</b>}>
          {(read) => <UsualChart usual={m.usual} climbAt={m.climbAt} onRead={read} />}
        </ChartPane>
        <ChartPane className="hw-p-small hw-p-sw" title={<span className="hw-sw nodrag" role="group" aria-label="Show">{([['tags', 'Kind of work'], ['sleep', 'Sleep']] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={sw === v} onClick={(e) => { stop(e); setSw(v); }} onMouseDown={stop}>{l}</button>)}</span>}>
          {(read) => (sw === 'tags' ? <TagRows tags={m.tags} color={color} /> : <SleepBars buckets={m.sleep} onRead={read} />)}
        </ChartPane>
        <ChartPane className="hw-p-small hw-p-sleep2" title={<b>The day after a night of</b>}>
          {(read) => <SleepBars buckets={m.sleep} onRead={read} />}
        </ChartPane>
      </div>
    );
  }

  // ── what is open over the body (drawn by <OverLayer>, which alone re-renders on open and close) ──
  const renderOver = (open: OpenOver): JSX.Element | null => {
    if (!m) return null;
    const short = (rootRef.current?.clientHeight ?? 700) < 560;
    const style = { left: open.box.left, top: open.box.top, width: open.box.width, height: open.box.height, ['--from' as string]: open.from } as React.CSSProperties;
    const closeBtn = <button type="button" className="hw-xclose nodrag" aria-label="Close" onClick={(e) => { stop(e); closeOver(); }} onMouseDown={stop} autoFocus><HIcon name="x" size={16} /></button>;
    if (open.kind === 'breathe') {
      return (
        <section ref={overRef} className="hw-xo hw-breathe" style={style} role="dialog" aria-label="Breathe for a minute" onMouseDown={stop}>
          <div className="hw-xh"><HIcon name="wind" size={22} /><h2>Breathe for a minute<small>Follow the light on your watch</small></h2>{closeBtn}</div>
          <Breather />
        </section>
      );
    }
    const d = open.detail ? open.detail(open.box.height) : cardDetail(open.id, m.live ? { ...m, live: { ...safeLive(m.live), stretch: stretchNow, breakIn: breakInNow } } : m, { short, view, onBreathe: () => openOver({ kind: 'breathe' }, openFrom.current) });
    if (!d) return null;
    return (
      <section ref={overRef} className="hw-xo" style={{ ...style, ['--c' as string]: open.color }} role="dialog" aria-label={d.title} onMouseDown={stop}>
        <div className="hw-xh"><HIcon name={d.icon} size={22} /><h2>{d.title}<small>{d.sub}</small></h2>{closeBtn}</div>
        <div className={`hw-xb${open.detail ? ' hw-xb--sleep' : ''}`}>{d.body}</div>
      </section>
    );
  };

  // ── the small cards (window-frame card standard) ──
  let card: JSX.Element | null = null;
  const close = <button type="button" className="hw-x nodrag" aria-label="Close" onClick={(e) => { stop(e); setOverlay(null); }}><HIcon name="x" size={14} /></button>;
  const sessRow = sessId && m ? m.rows.find((r) => r.id === sessId) ?? null : null;
  if ((overlay === 'device' || sheetLeaving) && data) {
    card = (
      // The settings sheet: Analytics' standard (AnalyticsSettings.tsx), in place of the body, closed with Done or the gear.
      <section ref={setSheetEl} data-leaving={sheetLeaving || undefined} className="hw-setsheet kw-sheet nodrag" role="dialog" aria-label="Health settings" data-testid="health-settings" onMouseDown={stop}>
        <div className="kw-sheet__head">
          <div className="kw-sheet__title"><b>Health settings</b><span>{device?.model ?? 'Fitbit Air'}, sync and the assistant</span></div>
        </div>
        <div className="hw-setgrid kw-sheet__body">
        <div className={`hw-cardart hw-stage-${state.stage}`} data-cut-ok>{/* the render is scaled past its own transparent margin on purpose */}<AirStill /></div>
        <div className="hw-block">
          {device?.battery !== undefined && <div className="hw-line"><HIcon name="battery" /><span>Battery</span><span className="hw-lv"><span className="hw-batt"><i style={{ width: `${device.battery}%` }} /></span>{device.battery}%</span></div>}
          {(data.pulse || liveOn) && <div className="hw-line"><HIcon name="heart" /><span>Heart rate</span><span className="hw-lv"><PulseNow cloud={data.pulse} baseline={baseline} className="hw-pulse-line" /></span></div>}
          <div className="hw-line" data-testid="health-live-line"><HIcon name="activity" /><span>Live heart rate<small className="hw-lhr-sub">{liveDevice ? liveWords(liveStatus, liveSwitch) : 'Every second during a session'}</small></span>
            {liveDevice
              ? <span className="hw-lhr-acts">
                  <span className="hw-seg">{([[true, 'On'], [false, 'Off']] as const).map(([v, label]) => <button key={label} type="button" aria-pressed={liveSwitch === v} onClick={(e) => { stop(e); void api?.healthLive?.(v ? 'on' : 'off'); }}>{label}</button>)}</span>
                  {/* F83: another watch (or the same one after a reset) is picked in the setup */}
                  <button type="button" className="hw-quiet hw-lhr-setup nodrag" data-testid="health-live-change" aria-label="Change watch" title="Change watch" onClick={(e) => { stop(e); setOverlay(null); setLiveSetup(1); }}>Change<span className="hw-tlw"> watch</span></button>
                </span>
              : <button type="button" className="hw-quiet hw-lhr-setup nodrag" data-testid="health-live-setup-open" onClick={(e) => { stop(e); setOverlay(null); setLiveSetup(1); }}>Set up</button>}
          </div>
          {server && (
            // health-server-sync F21: one row; on hands this computer's Google sign-in to the owner's own server
            <div className="hw-line" data-testid="health-server-line"><HIcon name="cloud" /><span>On my KRNL0 server<small className="hw-lhr-sub">{server.needsSignIn ? 'Needs your Google sign-in again' : server.engineProblem ? 'Update the server to sync here' : server.signedIn ? (server.lastRunAt ? `Synced ${hhmm(new Date(server.lastRunAt).getHours() * 60 + new Date(server.lastRunAt).getMinutes())}, also while this computer is off` : 'Syncing soon, also while this computer is off') : 'Keeps syncing while this computer is off'}</small></span>
              <span className="hw-seg">{([[true, 'On'], [false, 'Off']] as const).map(([v, label]) => <button key={label} type="button" aria-pressed={server.signedIn === v} disabled={serverBusy || (v && !!server.engineProblem)} onClick={(e) => { stop(e); if (server.signedIn !== v) serverSwitch(v); }}>{label}</button>)}</span>
            </div>
          )}
          <div className="hw-line hw-line-synced"><HIcon name="sync" /><span>Synced to KRNL0</span><span className="hw-lv">{data.state.lastSyncAt ? hhmm(new Date(data.state.lastSyncAt).getHours() * 60 + new Date(data.state.lastSyncAt).getMinutes()) : '–'}</span></div>
          {data.state.account && <div className="hw-line hw-line-account"><HIcon name="user" /><span>Account</span><span className="hw-lv hw-lw" title={data.state.account}><MidEllipsis text={data.state.account} /></span></div>}
          <div className="hw-line"><HIcon name="bot" /><span>Assistant</span><span className="hw-seg">{([['allowed', 'May read'], ['denied', 'Off']] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={data.state.assistant === v} onClick={(e) => { stop(e); void api?.healthAssistantConsent?.(v === 'allowed').then(() => reload()); }}>{label}</button>)}</span></div>
          <div className="hw-line hw-line-stage"><HIcon name="layers" /><span>Stage</span><span className="hw-seg">{(['lime', 'dark'] as const).map((s) => <button key={s} type="button" aria-pressed={state.stage === s} onClick={(e) => { stop(e); set({ stage: s }); }}>{cap(s)}</button>)}</span></div>
        </div>
</div>
        <div className="kw-sheet__foot hw-setfoot">
        {connected
          ? <div className="hw-pair"><button type="button" className="hw-go nodrag" data-sync={syncLook} aria-busy={!!sync?.running} onClick={(e) => { stop(e); startSync(); }}><HIcon name={syncLook === 'ok' ? 'check' : 'sync'} size={15} />{sync?.running ? 'Syncing…' : syncLook === 'ok' ? 'Synced' : 'Sync now'}</button><button type="button" className="hw-quiet hw-danger nodrag" onClick={(e) => { stop(e); void run(api?.healthDisconnect?.()); setOverlay(null); }}>Disconnect</button></div>
          : <div className="hw-pair"><button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); setOverlay(null); void connectShared(); }}><HIcon name="cloud" size={15} />Connect</button><button type="button" className="hw-quiet nodrag" onClick={(e) => { stop(e); setOverlay(null); setSetup({ step: 0, project: null }); }}>Own project</button></div>}
        </div>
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
          {/* F17: Not now only closes the card (asked again later); Don't allow is the lasting no */}
          <button type="button" className="hw-quiet nodrag" onClick={(e) => { stop(e); setOverlay(null); }}>Not now</button>
          <button type="button" className="hw-quiet nodrag" onClick={(e) => { stop(e); void api?.healthAssistantConsent?.(false).then(() => reload()); setNote('The assistant may not read your health data.'); setOverlay(null); }}>Don't allow</button>
        </div>
      </section>
    );
  } else if (overlay === 'confirm' && confirmReq) {
    const answer = (yes: boolean): void => {
      const req = confirmReq;
      setOverlay(null); setConfirmReq(null);
      void api?.healthConfirm?.(req.id, yes).then((r) => { if (yes && r.message) setNote(r.message.split('\n')[0] ?? null); reload(); });
    };
    card = (
      <section className="hw-card" aria-label="The assistant asks">
        <div className="hw-ctop"><span className="hw-ic hw-ic-plain"><HIcon name="bot" size={15} /></span><h2>The assistant asks to {confirmReq.what}</h2></div>
        <div className="hw-block">
          <div className="hw-line"><HIcon name="sliders" /><span>Runs</span><span className="hw-lv hw-lw">Only if you say yes here</span></div>
        </div>
        <div className="hw-pair">
          <button type="button" className="hw-go nodrag" onClick={(e) => { stop(e); answer(true); }}><HIcon name="check" size={15} />Yes, do it</button>
          <button type="button" className="hw-quiet nodrag" onClick={(e) => { stop(e); answer(false); }}>No</button>
        </div>
      </section>
    );
  }

  return (
    <div className="hw-root" ref={rootRef} data-testid="health-root" data-view={plain ? (inSetup ? 'setup' : 'off') : view} data-sec-dir={secDir}>
      {header}
      {/* the settings sheet comes over the views and the view below: nothing under it moves */}
      <div className="kw-under">
      {!unavailable && !plain && (
        <div className="kw-range kw-toolbar hw-toolbar">
          <div ref={tabsRef} className="kw-tabs nodrag" role="tablist" aria-label="Views" data-testid="health-views">
            {views.map(([v, label]) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} title={label} aria-label={v === 'now' && liveIn ? `${label}, a session is running` : label} data-view={v} onClick={(e) => { stop(e); if (v !== view) { movePill(e.currentTarget); switchView(v); } }} onMouseDown={stop}>
                {v === 'now' && liveIn ? <span className="hw-livedot" aria-hidden /> : null}<span className="hw-tab-ic" aria-hidden><HIcon name={VIEW_ICON[v]} size={16} /></span><span className="hw-tab-w">{label}</span>
              </button>
            ))}
          </div>
          {/* the view's own time sits at the row's right, under the tabs it belongs to (the header stays the
              same in every view); a view without one shows its fact there */}
          {view === 'today' && !unavailable && !plain ? <span className="kw-tctl"><DateNav
            label={date === today ? 'Today' : new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
            onPrev={() => setDate(addDaysYMD(date, -1))}
            onNext={() => { if (date < today) setDate(addDaysYMD(date, 1)); }}
            prevLabel="Earlier day"
            nextLabel="Later day"
            minLabel="6.6em"
            testIds={{ prev: 'health-day-prev', next: 'health-day-next', label: 'health-day-label' }}
            {...(date !== today ? { onLabel: () => setDate(today) } : {})}
        /></span>
            : view === 'patterns' && !unavailable && !plain ? <span className="kw-tctl"><span className="kw-views nodrag" role="group" aria-label="Range" data-testid="health-range">
          {([14, 30, 90] as const).map((r) => (
            <button key={r} type="button" aria-pressed={state.rangeDays === r} title={`The last ${r} days`} onClick={(e) => { stop(e); if (state.rangeDays !== r) set({ rangeDays: r }); }} onMouseDown={stop}>{r}d</button>
          ))}
        </span></span>
            : fact}
        </div>
      )}
      {rangeRow}{body}{foot}
      {(overlay === 'device' || sheetLeaving) && card}
      </div>
      <OverLayer store={overStore} overRef={overRef} openFrom={openFrom} onClose={closeOver} render={renderOver} />
      {note && <div className="hw-note" role="status">{note}</div>}
      {card && overlay !== 'device' && !sheetLeaving && <div className="hw-scrim nodrag" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }} onMouseDown={stop}>{card}</div>}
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

/** An email (or any text) cut in the middle when it does not fit: the start shortens, the end ("@gmail.com") stays. */
export function MidEllipsis({ text }: { text: string }): JSX.Element {
  const at = text.lastIndexOf('@');
  const cut = at > 0 ? at : Math.max(0, text.length - 8);
  return <span className="hw-mid"><span className="hw-mid-a">{text.slice(0, cut)}</span><span className="hw-mid-b">{text.slice(cut)}</span></span>;
}

/** F75: sessions whose "Still working?" was answered Keep (this app run). */
const keptRunning = new Set<number>();

/** F75: a timer past 4 h without a break: one quiet question in the coach box's place, never a vanished session. */
function ForgottenBox({ minutes, onStop, onKeep }: { minutes: number; onStop: () => void; onKeep: () => void }): JSX.Element {
  const h = Math.floor(minutes / 60);
  return (
    <div className="hw-cb" data-state="forgotten" data-testid="health-forgotten">
      <span className="hw-cb-tile" style={{ ['--c' as string]: 'var(--hw-c-sand)' }}><HIcon name="clock" size={18} /></span>
      <span className="hw-cbx"><span className="hw-cb-lead">Still working?</span><span className="hw-cb-sub">The timer has run {h} h without a break.</span></span>
      <span className="hw-cb-acts">
        <button type="button" className="hw-b2 nodrag" onClick={(e) => { e.stopPropagation(); onKeep(); }} onMouseDown={(e) => e.stopPropagation()}>Keep</button>
        <button type="button" className="hw-b1 nodrag" style={{ ['--c' as string]: 'var(--hw-c-sand)' }} onClick={(e) => { e.stopPropagation(); onStop(); }} onMouseDown={(e) => e.stopPropagation()}>Stop</button>
      </span>
    </div>
  );
}

/** F66: the device card's word for live heart rate. */
function liveWords(status: string, on: boolean): string {
  if (!on) return 'Off';
  return status === 'live' ? 'Live now' : status === 'searching' ? 'Looking for the watch' : status === 'lost' ? 'Reconnecting' : 'Connects when a session starts';
}

/** The live chart with the watch's per-second readings (F66); only it redraws as they come. */
function LiveChartLive({ start, baseline, ...rest }: { live: LiveSession; usual: UsualPoint[]; breakAt: number; onRead?: Parameters<typeof LiveChart>[0]['onRead']; start: number | null; baseline: BaselineSummary | null }): JSX.Element {
  const fine = useLiveTrace(start, baseline);
  return <LiveChart {...rest} fine={fine} />;
}

export function HealthMother(props: NodeProps<HealthNodeState, HealthConfig>): JSX.Element {
  const { node, slotIndex = 8, slotTotal = MOTHER_TOTAL } = props;
  const inner = useMemo(() => <HealthWindow {...props} />, [props]);
  // The frame waits (hidden, still laid out) for the first health answer, so
  // the window and what is in it appear together; never longer than 1.2 s.
  const [shown, setShown] = useState(healthReady);
  useEffect(() => {
    if (shown) return undefined;
    const off = onHealthReady(() => setShown(true));
    const t = window.setTimeout(() => setShown(true), 1200);
    return () => { off(); window.clearTimeout(t); };
  }, [shown]);
  const frame = !node.isMother ? inner : (
    <MotherFrame nodeId={node.id} slotIndex={slotIndex} slotTotal={slotTotal} width={MOTHER_WIDTH} position={node.position} minHeight={HEALTH_CANVAS_HEIGHT}>
      <div data-testid="health-mother" style={{ flex: 1, minHeight: 0, display: 'flex' }}>{inner}</div>
    </MotherFrame>
  );
  // one wrapper always, so showing it never mounts the window a second time
  return <div style={{ display: 'contents', visibility: shown ? undefined : 'hidden' }}>{frame}</div>;
}

export type { HealthWindowData };
