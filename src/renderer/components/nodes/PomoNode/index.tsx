import { WindowName } from '../WindowName';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SettingsIcon } from '../../ui/SettingsIcons';
import { NumberStepper } from '../../ui/NumberStepper';
import type { NodeProps } from '../types';
import type { PomoConfig, PomoState, TimerFace } from './types';
import { TIMER_FACES } from './types';
import { defaultPomoConfig, OBSERVE_SPAN_MIN } from './types';
import { MotherFrame, MOTHER_WIDTH, MOTHER_TOTAL, MotherFrameStationContext } from '../MotherFrame';
import { useBoardStore } from '../../../store/boardStore';
import { useShallow } from 'zustand/react/shallow';
import type { TaskState } from '../TaskNode/types';
import { Ascii } from './variants/Ascii';
import { Lcd } from './variants/Lcd';
import { Blocks } from './variants/Blocks';
import { CompactFace, FaceFit, compactLevelFor } from './FaceFit';
import { Vapor } from './variants/Vapor';
import { Vu } from './variants/Vu';
import { Outline } from './variants/Outline';
import { Mac } from './variants/Mac';
import { Minimal } from './variants/Minimal';
import { useFrameTheme } from '../../../themes/useFrameTheme';
import { AppSelect } from '../../ui/AppSelect';
import { boardTagLibrary, spanTagFor } from '../../../store/spanTags';
import { PomoTimeLinks } from './PomoTimeLinks';
import { DiscardButton } from './DiscardButton';
import { PlannedNowChip } from './PlannedNowChip';
import { SpanLabeler } from './SpanLabeler';
import { decodeTargets, encodeTargets, spanTaskTargets, startOfLocalDayMs } from './taskTargets';
import { DoingPicker, type DoingChoice } from './DoingPicker';
import { SpanLog } from './SpanLog';
import { useEasyMode } from '../../../store/uiMode';
import { ObserveDash, TimerClock } from './ObserveDash';
import { blockedByOtherBoard } from '../../../store/boardsInfo';
import { CardGroup, cardLabel, cardRow, cardStepBtn, cardStepper } from '../../ui/addCard';
import { useAwayGap } from './useAwayGap';
import { Switch } from '../../ui/Switch';
import { calcRemainingPct, primaryButtonLabel, primaryTooltip, pipState } from './display';
import { formatRemaining, isObserve, isPromptDone, pomoClock, stopCommand, todayCycles } from './derive';
import { setPocketAway } from '../../../pocket/pocketAway';

const TICK_MS = 500;

/** "18:02" — local wall-clock time of an epoch ms. */
const clockHM = (ms: number): string => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** "15h 12m" / "42m". */
const spanText = (ms: number): string => {
  const min = Math.round(ms / 60_000);
  return min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`;
};

export function PomoNode({
  node,
  onCommand,
  slotIndex = 1,
  slotTotal = MOTHER_TOTAL,
}: NodeProps<PomoState, PomoConfig>) {
  const { state } = node;
  const config = node.config ?? defaultPomoConfig();
  const [, setTick] = useState(0);

  // Station mode mounts this inside a resizable panel that's typically much
  // shorter than the canvas 540×540. Tighten paddings and gaps when the
  // MotherFrameStationContext is true so the timer + pips + cycle counter +
  // controls all fit without spilling past the panel's overflow:hidden edge.
  const inStation = useContext(MotherFrameStationContext);
  const bodyPadding = inStation ? '12px 14px 12px' : '20px 20px 16px';
  // A short station slot sheds secondary rows before the face shrinks, so the
  // time and START always show: 1 = no "log past time", 2 = no cycles strip,
  // 3 = no session dots. Set from the slot's height only (no feedback loop).
  // A callback ref: the body remounts when the span log opens and closes.
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const [compact, setCompact] = useState(0);
  useLayoutEffect(() => {
    const el = bodyEl;
    if (!inStation || !el || typeof ResizeObserver === 'undefined') { setCompact(0); return; }
    const measure = (): void => {
      const h = el.clientHeight;
      setCompact(compactLevelFor(h));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [inStation, bodyEl]);
  const bodyGap = inStation ? 10 : 16;
  // The height the time may use (owner, 2026-12-11: "why is the number so small
  // while it has so much place?"): the body's height minus every other row. The
  // figures size to the smaller of this and the width (TimerClock). Measured from
  // the other rows only, so the time growing never feeds back into it.
  const [timeRoom, setTimeRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = bodyEl;
    if (!el || typeof ResizeObserver === 'undefined') { setTimeRoom(null); return; }
    const measure = (): void => {
      const cs = getComputedStyle(el);
      let room = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      let shown = 0;
      for (const c of Array.from(el.children) as HTMLElement[]) {
        if (c.offsetHeight === 0 && c.offsetWidth === 0) continue;
        shown += 1;
        // The face (the time's own row) is what gets the room.
        if (c.matches('[data-testid="pomo-face-fit"], [data-testid="pomo-timer-clock"]') || c.querySelector('[data-testid="pomo-timer-clock"]')) continue;
        room -= c.offsetHeight;
      }
      room -= Math.max(0, shown - 1) * bodyGap;
      const next = Math.max(0, Math.floor(room));
      setTimeRoom((cur) => (cur !== null && Math.abs(cur - next) < 2 ? cur : next));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    const mo = new MutationObserver(() => { for (const c of Array.from(el.children)) ro.observe(c); measure(); });
    mo.observe(el, { childList: true });
    measure();
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [bodyEl, bodyGap]);
  // A small Timer shows the time first (owner, 2026-12-10): the row under it goes
  // and the actions become small round keys, so the figures keep their size.
  const tight = compact >= 2;

  // Gear panel local UI state (Decision 22 F9).
  const [gearOpen, setGearOpen] = useState(false);
  const [draftConfig, setDraftConfig] = useState<PomoConfig>(config);

  useEffect(() => {
    if (!gearOpen) setDraftConfig(config);
  }, [config, gearOpen]);

  // Visual tick — state mutations go through onCommand (Decision #9)
  // Only runs while running or break — NOT while paused (frozen display).
  useEffect(() => {
    if (state.status !== 'running' && state.status !== 'break') return;
    const id = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => clearInterval(id);
  }, [state.status]);

  // Issue #166 — observer model. Running counts DOWN toward the session
  // threshold (durationMin); break counts UP, open-ended. `sessionWorkSec`
  // carries accumulated work across pause gaps so the threshold is correct.
  // An Observe span leaves the day-long OBSERVE_SPAN_MIN in state until the
  // next Start; Pomodoro mode shows the configured session length meanwhile.
  // derive.ts holds these rules so the pocket window (Decision 37) shares them.
  const clock = pomoClock(state, config, Date.now());
  const { sessionMin, thresholdMs, liveWorkMs, remainingMs, breakElapsedMs } = clock;
  // The "Are you done?" prompt fires once the work threshold is reached. The
  // timer keeps running (arc keeps growing) — NO auto-break, NO auto-stop.
  // Observe mode: no threshold, so no prompt — the timer just counts up.
  // Easy mode is always Observe and never asks, names or links anything.
  const easy = useEasyMode();
  const observe = isObserve(config, easy);
  // Time the app couldn't see (sleep / closed app) is asked about, not booked.
  const { gap: away, dismiss: dismissAway } = useAwayGap(state.status, state.startedAt);
  const promptDone = isPromptDone(observe, away !== null, state.status, clock);
  // The pocket window shows "open KRNL0" instead of controls while this is asked (pocket F11).
  useEffect(() => { setPocketAway(away !== null); }, [away]);

  // Issue #166 slice 5 — OS notification when threshold is first reached.
  // Fires once per transition false→true; uses Web Notification API (works
  // natively in Electron's renderer without extra IPC).
  const prevPromptDone = useRef(false);
  useEffect(() => {
    if (promptDone && !prevPromptDone.current) {
      prevPromptDone.current = true;
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Pomodoro done?', {
          body: `${state.label || 'Session'} · EXTEND · BREAK · STOP`,
          silent: false,
        });
      } else if (typeof Notification !== 'undefined' && Notification.permission !== 'denied') {
        void Notification.requestPermission().then((perm) => {
          if (perm === 'granted') {
            new Notification('Pomodoro done?', {
              body: `${state.label || 'Session'} · EXTEND · BREAK · STOP`,
              silent: false,
            });
          }
        });
      }
    }
    if (!promptDone) prevPromptDone.current = false;
  }, [promptDone, state.label]);

  // totalMs kept for the face fill pct (work threshold; break shows full).
  const totalMs = thresholdMs;

  // Easy mode has no task links (easy-mode D3): a link left over from
  // Advanced is not shown, and the next START drops it.
  const isTaskMode = !easy && state.activeTaskId !== null;

  // Plan vs reality — pips count the pomo's own completed sessions within the
  // long-break cycle. The tagged task's estimate no longer sets a session
  // quota: the pomo observes, it doesn't plan.
  const pipCount = config.longBreakEvery;
  const sessionsForDisplay = state.sessionsCompleted;
  const completedDots = sessionsForDisplay % pipCount;

  // Tasks the session can be tagged with (what was this time spent on?):
  // open tasks, then tasks done today (#204 — ticking a task done must not
  // make it impossible to keep counting time toward it). Same list builder
  // as the Calendar's retag list.
  const tagOptionKeys = useBoardStore(
    // #207 — any done task can still collect time (pickers show the newest
    // few and search finds the rest).
    useShallow((s) => encodeTargets(spanTaskTargets(s.board?.nodes))),
  );
  const tagOptions = useMemo(() => decodeTargets(tagOptionKeys), [tagOptionKeys]);

  // Today's pomo cycle counter — counts COMPLETED sessions whose endedAt
  // falls on the local date today. A full cycle = `longBreakEvery` sessions
  // (e.g. 4 default), so `cyclesToday = floor(sessionsToday / longBreakEvery)`.
  // Distinct from the per-task pip counter (which is per-task progress).
  const { cyclesToday, sessionsToday } = todayCycles(state.history, config.longBreakEvery, Date.now());

  // Issue #166 — observer-model controls (dispatch the new verbs).
  const handlePrimary = () => {
    // One timer at a time across boards (Decision 49): the top-bar chip says where it runs.
    if ((state.status === 'idle' || state.status === 'done') && blockedByOtherBoard()) return;
    if (state.status === 'idle' || state.status === 'done') onCommand('pomo.start');
    else if (state.status === 'running') onCommand('pomo.pause');
    else if (state.status === 'paused') onCommand('pomo.resume');
    else if (state.status === 'break') onCommand('pomo.stop'); // end break → idle
  };
  const handleBreak = () => onCommand('pomo.break');
  // One Stop button: records the session so far, or discards it when
  // "Count stopped sessions" is off in the Pomo settings.
  const handleStop = () => onCommand(stopCommand(observe, config));

  // Observe mode — "what was this?" whenever a work span closes (Stop or
  // Break) untagged: free text + a tag (ADR 0016). A span already tagged with
  // a task needs no question. The row sits above the controls, so the timer
  // stays usable while it is open.
  const lastRec = state.history[state.history.length - 1];
  const prevHistoryLen = useRef(state.history.length);
  const [askId, setAskId] = useState<string | null>(null);
  useEffect(() => {
    const grew = state.history.length > prevHistoryLen.current;
    prevHistoryLen.current = state.history.length;
    // Only unnamed spans are asked about; a continued name/task carries over.
    if (observe && !easy && grew && lastRec && lastRec.kind === 'work' && !lastRec.taskId && !lastRec.label) setAskId(lastRec.id);
  }, [observe, easy, state.history.length, lastRec]);
  const askRec = askId ? state.history.find((r) => r.id === askId) : undefined;
  const tagLibrary = useBoardStore((s) => boardTagLibrary(s.board));
  // Observe mode — what is being recorded (carried across breaks and stops),
  // what Continue resumes, and recent names to pick from instead.
  const doing: DoingChoice | null = !observe || easy ? null
    : state.activeTaskId ? { label: state.label || 'task', tag: null, taskId: state.activeTaskId }
    : state.label ? { label: state.label, tag: state.tag ?? null, taskId: null } : null;
  const continueName = doing?.label ?? '';
  const guessCategory = (text: string) => spanTagFor(useBoardStore.getState().board, text);
  const taskName = (id: string) => {
    const n = useBoardStore.getState().board?.nodes.find((x) => x.id === id);
    return n ? (n.state as TaskState).text : undefined;
  };
  // Span log view (every recorded span of a day, with delete).
  const [logOpen, setLogOpen] = useState(false);

  const handleExtend = () => onCommand('pomo.extend');

  const buttonLabel = primaryButtonLabel(state.status);

  // window-frame.md — footer buttons: 34 px, filled, the reading font, normal letters.
  const ghostBtnStyle: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
    height: 34,
    padding: '0 12px',
    background: 'var(--paper-2)',
    color: 'var(--ink-2)',
    border: 'none',
    borderRadius: 9,
    fontFamily: 'var(--font-read)',
    fontSize: 13,
    fontWeight: 500,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
  };
  const primaryBtnStyle: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
    height: 34,
    padding: '0 12px',
    background: 'var(--btn-primary-bg)',
    color: 'var(--btn-primary-fg)',
    border: 'none',
    borderRadius: 9,
    fontFamily: 'var(--font-read)',
    fontSize: 13.5,
    fontWeight: 600,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
  };
  const iconBtnStyle: React.CSSProperties = {
    ...ghostBtnStyle,
    flex: '0 0 42px',
    padding: 0,
    height: 34,
    display: 'grid',
    placeItems: 'center',
  };
  const primaryIconBtnStyle: React.CSSProperties = {
    ...primaryBtnStyle,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 34,
    padding: '0 12px',
  };
  const stopTitle = config.countStopped === false
    ? 'Stop — end and discard this session (change in the Timer settings)'
    : 'Stop — end and record this session';

  // F1 — liquid fill height tracks remaining time
  // Faces only render in Pomodoro mode; their scale is the session length.
  // Observe mode shows a plain count-up of the current span instead.
  const observedMs = state.status === 'break' ? breakElapsedMs : liveWorkMs;
  const faceTotalMin = sessionMin;
  const remainingPct = calcRemainingPct(state.status, remainingMs, totalMs);
  // Elapsed pct — used by Ring/Blocks/Ascii variants
  const elapsedPct = 100 - remainingPct;

  const clockText = state.status === 'idle' || state.status === 'done'
    ? formatRemaining(sessionMin * 60_000)
    : state.status === 'break'
      ? formatRemaining(breakElapsedMs) // break counts UP, open-ended
      : formatRemaining(remainingMs);
  const [mm, ss] = clockText.split(':') as [string, string];

  // F3 — running flag for variants that animate a blinking colon
  const running = state.status === 'running';

  // PR4 — active face. When the user hasn't explicitly picked a face,
  // pick a default per theme: 'blocks' on light, 'vapor' on dark. The
  // user's explicit choice is preserved across theme toggles since we
  // only fall back when config.face is undefined.
  // ADR 0009 F7 — a frame style may name its own default face; the user's
  // explicit config.face still always wins.
  const { mode: frameMode, manifest: frameManifest } = useFrameTheme();
  const themeIsDark = frameMode === 'dark';
  const defaultFace: TimerFace = frameManifest.components.pomo.face ?? (themeIsDark ? 'vapor' : 'blocks');
  const activeFace: TimerFace = config.face ?? defaultFace;
  // window-frame.md, Timer A — one face for both modes, unless a face was chosen
  // (in settings, or by the frame style).
  // Only the standard clock is drawn (owner, 2026-11-20: "leave just the
  // standard"). A face saved earlier or named by a frame style is ignored.
  const oneFace = !observe;

  // window-frame.md — one name for the window in every mode and state.
  const headerLeft = 'Timer';
  const headerRight = state.status === 'running' ? 'Recording' : state.status === 'break' ? 'Break' : state.status === 'paused' ? 'Paused' : '';
  const headerTone = state.status === 'running' ? 'var(--acid-ink, var(--acid))' : 'var(--ink-2)';

  // A.2 — gear disabled while session is in-flight (running, paused, break)
  const gearDisabled = state.status !== 'idle' && state.status !== 'done';

  const openGear = () => {
    setDraftConfig(config);
    setGearOpen(true);
  };
  const closeGear = () => setGearOpen(false);

  // Decision 22 F11 — close + clear active task.
  const closeGearAndClearActive = () => {
    setGearOpen(false);
    if (isTaskMode) onCommand('pomo.clearActiveTask');
  };

  const saveGear = () => {
    // Mode is set live by its own toggle — don't let a stale draft revert it.
    const { mode: _mode, ...rest } = draftConfig;
    void _mode;
    onCommand('pomo.setConfig', { config: rest });
    setGearOpen(false);
  };

  const updateDraft = (key: keyof PomoConfig) =>
    (val: number) => setDraftConfig((d) => ({ ...d, [key]: val }));

  // A.5 — pip cap: show at most 8 pips; append "+N more" when pipCount > 8
  const MAX_PIPS = 8;
  const visiblePipCount = Math.min(pipCount, MAX_PIPS);
  const overflowPips = pipCount > MAX_PIPS ? pipCount - MAX_PIPS : 0;

  return (
    <MotherFrame nodeId={node.id} slotIndex={slotIndex} slotTotal={slotTotal} width={MOTHER_WIDTH} position={node.position}>
      {/* vapor-rise and pomo-blink keyframes are globally defined in tokens.css (PR1/PR4) */}

      {/* Header — title + bullet + gear (A.1: gear is last flex child = right side) */}
      {/* window-frame.md — the standard header: name, context, then views and buttons. */}
      <div className="krnl-node-header kw-head">
        <span className="kw-dot" style={{
          background: state.status === 'running' ? 'var(--acid)' : state.status === 'break' || state.status === 'paused' ? 'var(--rust)' : 'var(--ink-4)',
          boxShadow: state.status === 'running' ? '0 0 0 3px color-mix(in srgb, var(--acid) 22%, transparent)' : 'none',
        }} />
        <WindowName testId="pomo-header-label">{headerLeft}</WindowName>
        {/* The session code gives way first: one line, never wrapped. */}
        <span className="kw-ctx" data-testid="pomo-observe-status" role="status" style={{ color: headerTone, fontWeight: 500, flexShrink: 0 }}>{headerRight}</span>
        <span className="kw-sp" />
        {/* Mode switch — Pomodoro rhythm, or just observe where the time goes.
            Locked while a span is in flight, like the gear. Hidden in Easy mode. */}
        {!easy && <div
          role="group"
          aria-label="Timer mode"
          // Never shrinks: the title on the left gives way instead.
          className="kw-views"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {(['pomodoro', 'observe'] as const).map((m) => {
            const active = (config.mode ?? 'pomodoro') === m;
            return (
              <button
                key={m}
                type="button"
                data-testid={`pomo-mode-${m}`}
                aria-pressed={active}
                aria-label={m === 'pomodoro' ? 'Sessions' : 'Stopwatch'}
                disabled={gearDisabled && !active}
                title={gearDisabled
                  ? 'Stop the current span to switch mode'
                  : m === 'observe'
                    ? 'Stopwatch — Start, Break, Stop. It runs until you stop; say what it was when a span ends.'
                    : 'Sessions — timed rounds with breaks (Pomodoro)'}
                onClick={(e) => { e.stopPropagation(); if (!active) onCommand('pomo.setConfig', { config: { mode: m } }); }}
              >
                {/* The narrowest windows show the icon (window-frame.css); the word stays in the tooltip. */}
                <span className="kw-views__word">{m === 'pomodoro' ? 'Sessions' : 'Stopwatch'}</span>
                <span className="kw-views__icon" aria-hidden="true"><SettingsIcon name={m === 'pomodoro' ? 'dial' : 'timer'} size={14} /></span>
              </button>
            );
          })}
        </div>}
        {/* A.2 — Decision 22 F9 — Gear icon, disabled while session in-flight.
            Observe (and Easy) has no session settings, so no gear there. */}
        {!observe && <button
          type="button"
          className="pomo-gear-btn kw-btn"
          data-testid="pomo-gear"
          aria-expanded={gearOpen}
          aria-label={gearOpen ? 'Close settings' : 'Open settings'}
          title={gearDisabled ? 'Stop session to edit settings' : undefined}
          disabled={gearDisabled}
          onClick={(e) => {
            e.stopPropagation();
            if (gearOpen) closeGearAndClearActive();
            else { setLogOpen(false); openGear(); }
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {gearOpen ? <SettingsIcon name="close" size={12} /> : <SettingsIcon name="settings" size={12} />}
        </button>}
        {/* Switching to Stopwatch must not move the header (owner, 2026-12-10): the
            settings key's place is kept, empty. */}
        {/* Stopwatch has no settings: its place is kept, empty, before the list key,
            so switching moves nothing and the list key stays in the corner (owner, 2026-12-11). */}
        {observe && <span aria-hidden className="kw-btn kw-btn--placeholder" />}
        {/* Span log — every recorded span, to find and delete misclicks. */}
        <button
          type="button"
          className="pomo-gear-btn kw-btn"
          data-testid="pomo-log-toggle"
          aria-pressed={logOpen}
          title={logOpen ? 'Back to the timer' : 'Recorded spans — see and delete them'}
          onClick={(e) => { e.stopPropagation(); setGearOpen(false); setLogOpen((o) => !o); }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {logOpen ? <SettingsIcon name="close" size={12} /> : <SettingsIcon name="menu" size={12} />}
        </button>
      </div>

      {/* Body — either settings panel OR vapor tube */}
      {gearOpen && !observe ? (
        <div
          data-testid="pomo-settings-panel"
          style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-read)', fontSize: 13.5 }}
        >
          <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: inStation ? '12px 14px' : '20px 20px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <CardGroup>
              {([
                ['sessionMin', 'Session', 'min'],
                ['shortBreakMin', 'Short break', 'min'],
                ['longBreakMin', 'Long break', 'min'],
                ['longBreakEvery', 'Long break after', 'sessions'],
              ] as Array<[Exclude<keyof PomoConfig, 'face'>, string, string]>).map(([key, label, unit]) => {
                const val = draftConfig[key] as number;
                const max = key === 'longBreakEvery' ? 12 : 120;
                const set = (n: number) => updateDraft(key)(Math.max(1, Math.min(max, Math.round(n) || 1)));
                return (
                  <div key={key} className="pomo-settings-row" style={cardRow}>
                    <span className="pomo-settings-label" style={cardLabel}>{label}</span>
                    <span style={cardStepper()} onMouseDown={(e) => e.stopPropagation()}>
                      <button type="button" aria-label={`Less: ${label}`} data-testid={`pomo-settings-${key}-dec`} style={cardStepBtn} onClick={(e) => { e.stopPropagation(); set(val - 1); }}>−</button>
                      <span style={{ display: 'inline-flex', alignItems: 'baseline', justifyContent: 'center', gap: 4, minWidth: 84, fontFamily: 'var(--font-mono)', fontSize: 13 }}>
                        <input
                          data-testid={`pomo-settings-${key}`}
                          aria-label={label}
                          inputMode="numeric"
                          value={Number.isFinite(val) ? val : ''}
                          onChange={(e) => set(Number(e.target.value.replace(/\D/g, '').slice(0, 3)))}
                          onKeyDown={(e) => e.stopPropagation()}
                          style={{ width: `${String(val).length + 0.5}ch`, minWidth: '1.5ch', border: 'none', background: 'transparent', color: 'var(--ink)', textAlign: 'right', fontFamily: 'inherit', fontSize: 13, fontWeight: 500, outline: 'none', padding: 0 }}
                        />
                        <span style={{ color: 'var(--ink-3)' }}>{unit}</span>
                      </span>
                      <button type="button" aria-label={`More: ${label}`} data-testid={`pomo-settings-${key}-inc`} style={cardStepBtn} onClick={(e) => { e.stopPropagation(); set(val + 1); }}>+</button>
                    </span>
                  </div>
                );
              })}
              {/* Does Stop record the session so far? (one Stop button either way) */}
              <div className="pomo-settings-row" style={cardRow}>
                <span className="pomo-settings-label" style={cardLabel} title="On: Stop records the work so far. Off: Stop discards the session.">Count a session you stop early</span>
                <Switch
                  checked={config.countStopped !== false}
                  testId="pomo-settings-countStopped"
                  onChange={(on) => onCommand('pomo.setConfig', { config: { countStopped: on } })}
                />
              </div>
            </CardGroup>

          </div>
          {/* window-frame.md — the standard footer. */}
          <div className="kw-foot">
            <button type="button" className="kw-action" data-testid="pomo-settings-cancel" onClick={(e) => { e.stopPropagation(); closeGear(); }} onMouseDown={(e) => e.stopPropagation()}>Cancel</button>
            <button type="button" className="kw-action kw-action--primary" style={{ flex: 1 }} data-testid="pomo-settings-save" onClick={(e) => { e.stopPropagation(); saveGear(); }} onMouseDown={(e) => e.stopPropagation()}>Save</button>
          </div>
        </div>
      ) : logOpen ? (
        <div style={{ padding: bodyPadding }}>
          <SpanLog
            history={state.history}
            library={tagLibrary}
            taskName={taskName}
            onDelete={(id) => onCommand('pomo.deleteSegment', { id })}
            {...(easy ? {} : { onName: (id: string) => { setAskId(id); setLogOpen(false); } })}
          />
          {/* DEV-only (#180) — record a finished 30-min span ending now, to try
              the "log this span" flow without waiting. Not in production builds. */}
          {import.meta.env.DEV && (
            <button
              type="button"
              data-testid="pomo-dev-demo"
              onClick={() => { onCommand('pomo.devSeedSegment', { kind: 'work', minutes: 30, agoMin: 0, label: '' }); setLogOpen(false); }}
              onMouseDown={(e) => e.stopPropagation()}
              style={{ marginTop: 8, width: '100%', padding: '5px', background: 'transparent', border: '1px dashed var(--ink-4)', borderRadius: 4, color: 'var(--ink-3)', fontFamily: 'var(--font-mono)', fontSize: 11, cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.06em' }}
            >
              dev · + 30 min demo span
            </button>
          )}
        </div>
      ) : (
        <div ref={setBodyEl} className="pomo-body" data-idle={state.status === 'idle' || state.status === 'done' ? 'true' : undefined} style={{ padding: bodyPadding, display: 'flex', flexDirection: 'column', gap: bodyGap, flex: '1 1 auto', minHeight: 0, ...(timeRoom !== null ? { ['--pomo-time-room' as string]: `${timeRoom}px` } : {}) }}>
          {/* PR4 — timer face switch: swap inner face without touching outer chrome.
              In a station slot the face is fitted to the room left, so the
              controls below it (START, task) are never cut off. */}
          {/* window-frame.md, Timer — the stopwatch face sits in the middle of
              the room it has (this and the footer share the free space). */}
          <div aria-hidden style={{ marginTop: 'auto' }} />
          <FaceWrap
            // The face always fits the room it has (Station and Free canvas): a
            // short window shrinks the digits instead of clipping them (owner, 2026-12-08).
            fit
            grow={!(observe || oneFace)}
            compact={observe
              ? <CompactFace time={formatRemaining(observedMs)} label={state.status === 'break' ? 'On break' : state.status === 'running' ? 'Observing' : 'Ready to observe'} pct={null} />
              : <CompactFace time={clockText} label={state.status === 'break' ? 'Break' : running ? 'Focus' : state.status === 'paused' ? 'Paused' : 'Ready'} pct={state.status === 'idle' || state.status === 'done' ? null : elapsedPct} />}
          >
          {observe ? (
            <ObserveDash part="clock" state={state} liveMs={observedMs} library={tagLibrary} nowMs={Date.now()} plain={easy} />
          ) : oneFace ? (
            <TimerClock text={clockText} blink={running} />
          ) : (<>
          {activeFace === 'ascii' && (
            <Ascii m={mm} s={ss} elapsedPct={elapsedPct} remainingPct={remainingPct} total={faceTotalMin} running={running} />
          )}
          {activeFace === 'lcd' && (
            <Lcd m={mm} s={ss} elapsedPct={elapsedPct} remainingPct={remainingPct} total={faceTotalMin} running={running} />
          )}
          {activeFace === 'blocks' && (
            <Blocks m={mm} s={ss} elapsedPct={elapsedPct} remainingPct={remainingPct} total={faceTotalMin} running={running} />
          )}
          {activeFace === 'vapor' && (
            <Vapor m={mm} s={ss} elapsedPct={elapsedPct} remainingPct={remainingPct} total={faceTotalMin} running={running} />
          )}
          {activeFace === 'vu' && (
            <Vu m={mm} s={ss} elapsedPct={elapsedPct} remainingPct={remainingPct} total={faceTotalMin} running={running} />
          )}
          {activeFace === 'outline' && (
            <Outline m={mm} s={ss} elapsedPct={elapsedPct} remainingPct={remainingPct} total={faceTotalMin} running={running} />
          )}
          {activeFace === 'mac' && (
            <Mac m={mm} s={ss} elapsedPct={elapsedPct} remainingPct={remainingPct} total={faceTotalMin} running={running} />
          )}
          {activeFace === 'minimal' && (
            <Minimal m={mm} s={ss} elapsedPct={elapsedPct} remainingPct={remainingPct} total={faceTotalMin} running={running} />
          )}
          </>)}
          </FaceWrap>

          {/* One progress row: the session dots. (A second counter for today's
              full cycles sat above it; that number is now in this row's tooltip.) */}
          {observe ? null : (<>
          {compact < 3 && !oneFace && <div
            className="pomo-pips"
            data-testid="pomo-pips"
            title={`${sessionsToday} session${sessionsToday === 1 ? '' : 's'} today · ${cyclesToday} full round${cyclesToday === 1 ? '' : 's'} of ${config.longBreakEvery}`}
            style={{ display: 'flex', gap: oneFace ? 7 : 4, justifyContent: oneFace ? 'center' : 'flex-start', alignItems: 'center', flexWrap: 'nowrap', marginTop: oneFace ? 0 : 10 }}
          >
            {/* Pips — reality readout only. Filled = completed session, no
                pre-planned break lines. Issue #166: plan stripped, keep reality. */}
            {Array.from({ length: visiblePipCount }).map((_, i) => {
              const ps = pipState(i, completedDots, state.status);
              return (
                <span
                  key={i}
                  className={`pip ${ps}`}
                  data-pip-index={i}
                  data-pip-state={ps}
                  style={{
                    width: 9, height: 9, borderRadius: '50%',
                    border: '1.5px solid',
                    borderColor: ps !== 'empty' ? 'var(--rust)' : 'var(--ink-4)',
                    background: ps === 'done' ? 'var(--rust)' : 'transparent',
                    boxShadow: ps === 'active' ? '0 0 0 3px color-mix(in srgb, var(--rust) 16%, transparent)' : 'none',
                    flexShrink: 0,
                  }}
                />
              );
            })}
            {/* A.5 — overflow indicator */}
            {overflowPips > 0 && (
              <span
                data-testid="pomo-pips-overflow"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color: 'var(--ink-3)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.1em',
                  flexShrink: 0,
                }}
              >
                +{overflowPips} more
              </span>
            )}
            {!oneFace && <span style={{
              marginLeft: 'auto',
              fontFamily: 'var(--font-read)',
              fontSize: 12.5,
              color: 'var(--ink-3)',
            }}>
              Session {sessionsForDisplay} of {pipCount}
            </span>}
          </div>}
          </>)}

          {/* Issue #166 — observer-model controls. Every control carries a
              hover tooltip (#6) explaining exactly what it does:
                STOP  = record this session & end (kept work counts)
                RESET = discard, record NOTHING (#2 — only mid-session)
                BREAK = switch to a break (records the work so far)
                PAUSE = step away; away-time is excluded from the record
                EXTEND= keep going, count this pomodoro, start a fresh span
                SKIP BREAK = record the break up to now → ready for next session
              At the work threshold a prompt offers EXTEND / BREAK / STOP.
              RESET is intentionally absent when idle/done (nothing to reset). */}
          {/* Plan vs reality — what is this time being spent on? The tag is
              only a label on the recorded spans; changing it never resets
              the timer, and recorded spans can be retagged later from the
              Calendar/Clock. Starting untagged suggests the task planned now. */}
          {/* Observe mode — pick what you're doing (recent, a task, or new);
              Start / Continue / Back to work record it. */}
          {/* window-frame.md, Timer A — one row under the time: the state as a small
              marker, the session dots, then what you are on. No line of words. */}
          <div className="pomo-what" data-testid="pomo-what" style={{ display: tight ? 'none' : 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap', minWidth: 0 }}>
          {oneFace && compact < 3 && (
            <span
              data-testid="pomo-pips"
              className="pomo-pips"
              title={`Session ${Math.min(sessionsForDisplay + 1, pipCount)} of ${pipCount} · ${sessionMin} minutes each · ${sessionsToday} session${sessionsToday === 1 ? '' : 's'} today`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
            >
              {Array.from({ length: visiblePipCount }).map((_, i) => {
                const ps = pipState(i, completedDots, state.status);
                return (
                  <span key={i} className={`pip ${ps}`} data-pip-index={i} data-pip-state={ps}
                    style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: ps === 'done' ? 'var(--acid)' : ps === 'active' ? 'var(--ink-2)' : 'var(--paper-3)' }} />
                );
              })}
              {overflowPips > 0 && <span data-testid="pomo-pips-overflow" style={{ fontFamily: 'var(--font-read)', fontSize: 12.5, color: 'var(--ink-3)' }}>+{overflowPips}</span>}
            </span>
          )}
          {observe && !easy && !askRec && (
            <DoingPicker
              caption={state.status === 'running' ? 'doing' : 'next'}
              current={doing}
              tasks={tagOptions}
              library={tagLibrary}
              onPick={(c) => c.taskId
                ? onCommand('pomo.tag', { taskId: c.taskId })
                : onCommand('pomo.setLiveLabel', { label: c.label, tag: c.tag })}
              onClear={() => onCommand('pomo.tag', { taskId: null })}
            />
          )}
          {!observe && (
          <label
            data-testid="pomo-tag"
            title="Link a task: time recorded from now counts toward that task (and its category). It never controls the timer."
            style={{
              display: 'flex',
              alignItems: 'center',
              alignSelf: 'center',
              maxWidth: '100%',
              minWidth: 0,
              gap: 8,
              height: 36,
              padding: '0 8px 0 14px',
              borderRadius: 999,
              background: 'var(--paper-2)',
              fontFamily: 'var(--font-read)',
              fontSize: 12.5,
              color: 'var(--ink-3)',
            }}
          >
            <span aria-hidden style={{ color: isTaskMode ? 'var(--acid-ink, var(--acid))' : 'var(--ink-3)', lineHeight: 0 }}><SettingsIcon name={isTaskMode ? 'finished' : 'box'} size={12} /></span>
            <AppSelect
              ariaLabel="Link this session to a task"
              testId="pomo-tag-select"
              value={state.activeTaskId ?? ''}
              onChange={(v) => onCommand('pomo.tag', { taskId: v === '' ? null : v })}
              options={[
                { value: '', label: 'No task' },
                ...(state.activeTaskId !== null && !tagOptions.some((o) => o.id === state.activeTaskId)
                  ? [{ value: state.activeTaskId, label: state.label || 'task' }]
                  : []),
                // The running session can only be on an open task (a done one is reopened first).
                ...tagOptions.filter((o) => !o.done).map((o) => ({ value: o.id, label: truncate(o.text, 28) })),
              ]}
              style={{ flex: '0 1 auto', minWidth: 0, background: 'transparent', border: 'none', fontFamily: 'var(--font-read)', fontSize: 13.5, padding: '2px 0' }}
            />
          </label>
          )}
          {/* time-model F5 (#207): the plan that is due now, one press. */}
          {!away && <PlannedNowChip state={state} easy={easy} onCommand={onCommand} />}
          </div>

          {askRec && (
            <SpanLabeler
              key={askRec.id}
              minutes={Math.round((Date.parse(askRec.endedAt) - Date.parse(askRec.startedAt)) / 60_000)}
              initialText={askRec.label}
              tasks={tagOptions}
              library={tagLibrary}
              guess={guessCategory}
              onSave={(l) => {
                onCommand('pomo.retagSegment', 'taskId' in l
                  ? { id: askRec.id, taskId: l.taskId }
                  : { id: askRec.id, taskId: null, label: l.text, ...(l.tag ? { tag: l.tag } : {}) });
                // The latest span's label becomes what's being done now, so
                // continuing doesn't ask again. Renaming an older span from the log doesn't.
                const latestWork = [...state.history].reverse().find((r) => r.kind === 'work');
                if (latestWork?.id === askRec.id) {
                  if ('taskId' in l) onCommand('pomo.tag', { taskId: l.taskId });
                  else onCommand('pomo.setLiveLabel', { label: l.text, ...(l.tag ? { tag: l.tag } : {}) });
                }
                setAskId(null);
              }}
              onSkip={() => setAskId(null)}
              onAddCategory={(label) => onCommand('pomo.addCategory', { label })}
            />
          )}

          {/* Today as one line over the day strip, in both modes (hidden in a short window,
              and while the Away card or "Are you done?" asks: their buttons need the room, #314). */}
          {(observe || oneFace) && compact < 2 && !askRec && !away && !promptDone && (
            <div style={{ marginTop: inStation ? 4 : 12 }}>
              <ObserveDash part="today" state={state} liveMs={observedMs} library={tagLibrary} nowMs={Date.now()} plain={easy} />
            </div>
          )}

          {/* Observe mode: Start → (Break ⇄ Back to work) → Stop. Work and
              breaks are both recorded spans; there is no pause. */}
          {/* window-frame.md — the standard footer row: the main button(s). */}
          <div className={`kw-foot pomo-foot${away || promptDone ? ' pomo-foot--tall' : tight ? ' pomo-foot--tight' : ''}`} style={{ margin: inStation ? 'auto -14px -12px' : 'auto -20px -16px' }}>
          {away ? (
            <div
              data-testid="pomo-away"
              className="pomo-controls"
              style={{
                display: 'flex', flexDirection: 'column', gap: 6, padding: '8px',
                border: '1px solid var(--rust)', borderRadius: 6,
                background: 'color-mix(in srgb, var(--rust) 8%, transparent)',
              }}
            >
              <span style={{ fontFamily: 'var(--font-read)', fontSize: 13, fontWeight: 600, color: 'var(--ink)', textAlign: 'center' }}>
                Away {clockHM(away.fromMs)}–{clockHM(away.toMs)} · {spanText(away.toMs - away.fromMs)}
              </span>
              <span style={{ fontFamily: 'var(--font-read)', fontSize: 12.5, color: 'var(--ink-3)', textAlign: 'center' }}>
                The {state.status === 'break' ? 'break' : 'timer'} kept running. Count that time?
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" data-testid="pomo-away-keep" onClick={dismissAway} style={ghostBtnStyle} title="Keep the whole span as recorded">
                  Count it
                </button>
                <button
                  type="button"
                  data-testid="pomo-away-stop"
                  onClick={() => { onCommand('pomo.stop', { atMs: away.fromMs }); dismissAway(); }}
                  style={primaryBtnStyle}
                  title="Record the span up to when you left, and stop"
                >
                  Stop at {clockHM(away.fromMs)}
                </button>
              </div>
            </div>
          ) : observe && state.status !== 'paused' ? (
            <div className="pomo-controls" style={{ display: 'flex', gap: 6 }}>
              {state.status === 'running' && (
                <button type="button" data-testid="pomo-break" onClick={handleBreak} className="pomo-btn ghost" style={ghostBtnStyle} title="Break — records the work so far, then times your break">
                  Break
                </button>
              )}
              {/* After a break or a stop: carry on with what you were doing, or
                  start something new (asked about when it ends). */}
              {state.status === 'break' && continueName && (
                <button
                  type="button"
                  data-testid="pomo-new"
                  onClick={() => { onCommand('pomo.tag', { taskId: null }); onCommand('pomo.resume'); }}
                  className="pomo-btn ghost"
                  style={{ ...ghostBtnStyle, flex: '0 0 auto' }}
                  title="Start something new — you'll be asked what it was when it ends"
                >
                  New
                </button>
              )}
              {state.status === 'break' && (
                <button
                  type="button"
                  data-testid="pomo-resume"
                  onClick={() => onCommand('pomo.resume')}
                  className="pomo-btn ghost"
                  style={{ ...ghostBtnStyle, overflow: 'hidden', textOverflow: 'ellipsis' }}
                  title={continueName ? `Back to "${continueName}" — records the break` : 'Back to work — records the break, starts a new work span'}
                >
                  {continueName ? `Back to ${truncate(continueName, 14)}` : 'Back to work'}
                </button>
              )}
              {(state.status === 'idle' || state.status === 'done') && continueName && (
                <button
                  type="button"
                  data-testid="pomo-new"
                  onClick={() => { if (blockedByOtherBoard()) return; onCommand('pomo.tag', { taskId: null }); onCommand('pomo.start'); }}
                  className="pomo-btn ghost"
                  style={{ ...ghostBtnStyle, flex: '0 0 auto' }}
                  title="Start something new — you'll be asked what it was when it ends"
                >
                  New
                </button>
              )}
              <button
                type="button"
                data-testid="pomo-primary"
                onClick={state.status === 'running' || state.status === 'break' ? handleStop : handlePrimary}
                className="pomo-btn"
                style={{ ...primaryIconBtnStyle, flex: 1, minWidth: 0 }}
                title={state.status === 'idle' || state.status === 'done'
                  ? continueName ? `Continue "${continueName}"` : 'Start observing'
                  : 'Stop — record this span and end'}
              >
                <PomoIcon kind={state.status === 'idle' || state.status === 'done' ? 'play' : 'stop'} />
                <span className="pomo-btn__text" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {state.status === 'idle' || state.status === 'done'
                    ? continueName ? `Continue ${truncate(continueName, 18)}` : 'Start'
                    : 'Stop'}
                </span>
              </button>
              {(state.status === 'running' || state.status === 'break') && (
                <DiscardButton onDiscard={() => onCommand('pomo.discard')} />
              )}
            </div>
          ) : promptDone ? (
            <div
              data-testid="pomo-prompt"
              className="pomo-controls"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: '8px',
                border: '1px solid var(--acid)',
                borderRadius: 6,
                background: 'color-mix(in srgb, var(--acid) 8%, transparent)',
              }}
            >
              <span style={{
                fontFamily: 'var(--font-read)',
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--acid-ink, var(--acid))',
                textAlign: 'center',
              }}>
                Are you done?
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" data-testid="pomo-extend" onClick={handleExtend} style={ghostBtnStyle} title="Keep going — count this pomodoro and start a fresh span">Extend</button>
                <button type="button" data-testid="pomo-break" onClick={handleBreak} style={ghostBtnStyle} title="Take a break — records the work so far, then times your break">Break</button>
                <button type="button" data-testid="pomo-primary" onClick={handleStop} style={primaryBtnStyle} title="Stop — record this session and end">Stop</button>
              </div>
            </div>
          ) : (
            <div className="pomo-controls" style={{ display: 'flex', gap: 6 }}>
              {(state.status === 'running' || state.status === 'paused') && (
                <button type="button" data-testid="pomo-stop" aria-label="Stop" onClick={handleStop} className="pomo-btn ghost" style={iconBtnStyle} title={stopTitle}>
                  <PomoIcon kind="stop" />
                </button>
              )}
              {state.status === 'running' && (
                <button type="button" data-testid="pomo-break" aria-label="Break" onClick={handleBreak} className="pomo-btn ghost" style={iconBtnStyle} title="Break — records the work so far, then times your break">
                  <PomoIcon kind="break" />
                </button>
              )}
              <button
                type="button"
                data-testid="pomo-primary"
                onClick={state.status === 'break' ? handleStop : handlePrimary}
                className="pomo-btn"
                style={primaryIconBtnStyle}
                title={primaryTooltip(state.status)}
              >
                <PomoIcon kind={state.status === 'running' ? 'pause' : state.status === 'break' ? 'skip' : 'play'} />
                <span className="pomo-btn__text">{buttonLabel === 'Start session' ? <>Start<span className="pomo-lw"> session</span></> : buttonLabel}</span>
              </button>
            </div>
          )}
          {/* #207 — fix recorded time where it happens: stop at the real time, or add forgotten time. */}
          {compact < 1 && !away && <PomoTimeLinks state={state} />}
          </div>

        </div>
      )}
    </MotherFrame>
  );
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1) + '…';
}

function PomoIcon({ kind }: { kind: 'play' | 'pause' | 'stop' | 'break' | 'skip' }) {
  const p = { width: 15, height: 15, viewBox: '0 0 16 16', 'aria-hidden': true } as const;
  switch (kind) {
    case 'play':  return <svg {...p} fill="currentColor"><path d="M4.5 2.5v11l9-5.5z" /></svg>;
    case 'pause': return <svg {...p} fill="currentColor"><rect x="3.5" y="2.5" width="3.2" height="11" rx="1" /><rect x="9.3" y="2.5" width="3.2" height="11" rx="1" /></svg>;
    case 'stop':  return <svg {...p} fill="currentColor"><rect x="3" y="3" width="10" height="10" rx="2" /></svg>;
    case 'skip':  return <svg {...p} fill="currentColor"><path d="M3 2.5v11l7.5-5.5z" /><rect x="11" y="2.5" width="2.4" height="11" rx="0.8" /></svg>;
    case 'break': return (
      <svg {...p} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2.5 6.5h9v3.5a3.5 3.5 0 0 1-3.5 3.5H6a3.5 3.5 0 0 1-3.5-3.5z" /><path d="M11.5 7.5h1a1.8 1.8 0 0 1 0 3.6h-1.2" /><path d="M5.5 1.5v2.5M8.5 1.5v2.5" />
      </svg>
    );
  }
}

/** The face, fitted to the room left in a station slot; as-is elsewhere. */
function FaceWrap({ fit, grow, compact, children }: { fit: boolean; grow?: boolean; compact?: React.ReactNode; children: React.ReactNode }) {
  return fit ? <FaceFit compact={compact} grow={grow ?? true}>{children}</FaceFit> : <>{children}</>;
}
