/**
 * Orb — the viewport-fixed AI assistant (Decision 82).
 *
 * Visual: the round bubble (OrbBall.tsx), softly shaded in the theme's accent,
 * with no glow, halo or shine; its swirl, colour and rings show what it does.
 *
 * Behaviour:
 * - No push-to-talk: questions are typed (they go to Claude Code, Decision 41).
 * - Click toggles a quiet chat card over the bubble. Tutorials are a list behind one book button.
 * - Without Claude Code it says so in one line and walks the setup (install,
 *   sign in) in the Terminal, checking by itself; the app never handles a
 *   password or token.
 * - Home is beside the canvas zoom controls, the same spot in Free and every
 *   Station layout; only a drag by the user moves it (orbPosition.ts).
 */

import { useLaunchStore } from '../../launch/launchStore';

/** Lines that only make sense after a real absence. */
const AWAY_LINES = new Set(['pa_been_a_minute', 'pa_welcome_back']);
/**
 * The opening line: "been a minute" / "welcome back" only after 4 h or more
 * away (said 30 s after a restart they read as a mistake). `r` in [0, 1).
 */
export function pickGreeting<T extends { clip: string }>(pool: readonly T[], awayMs: number | null, r: number): T {
  const longAway = awayMs !== null && awayMs >= 4 * 3_600_000;
  const fits = longAway ? pool : pool.filter((p) => !AWAY_LINES.has(p.clip));
  const from = fits.length > 0 ? fits : pool;
  return from[Math.min(from.length - 1, Math.floor(r * from.length))]!;
}
import { LineGlyph } from '../ui/LineGlyph';
import { SettingsIcon } from '../ui/SettingsIcons';
import './assistant.css';
import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  type FormEvent,
  type CSSProperties,
} from 'react';
import { useReactFlow } from '@xyflow/react';
import { useBoardStore } from '../../../renderer/store/boardStore';
import { tourTitleOn } from '../Tour/tourVoice';
import { isFreshBoard } from './freshBoard';

const FIRST_DAY_KEY = 'krnl0-first-day-offered';
function firstDayOffered(): boolean {
  try { return localStorage.getItem(FIRST_DAY_KEY) === '1'; } catch { return true; }
}
function markFirstDayOffered(): void {
  try { localStorage.setItem(FIRST_DAY_KEY, '1'); } catch { /* no storage */ }
}
/** Automated browsers (our own UI checks) don't get the first-run tour unless asked (?firstrun). */
function autoFirstRunAllowed(): boolean {
  if (import.meta.env.MODE === 'test') return false;
  try { return !navigator.webdriver || location.search.includes('firstrun'); } catch { return true; }
}
import { voicePlayer } from '../Assistant/VoicePlayer';
import { ScriptRunner } from '../Assistant/ScriptRunner';
import { FLOWS } from '../Assistant/flows';
import { CLICK_CLIPS } from '../Assistant/clipMap';
import { ORB_LINES } from '../Assistant/orbLines';
import type { Flow, BoardSnapshot } from '../Assistant/types';
import { CloseButton } from '../ui/CloseButton';
import { launchClaudeInTerminal, showTerminal, typeInTerminal } from '../../store/claudeLaunch';
import { OrbBall, OrbDot, type OrbLook } from './OrbBall';
import { TourIcon } from './tourIcons';
import { toursIn } from '../Tour/tours';
import { useEasyMode } from '../../store/uiMode';
import { useTourAnchor } from '../Tour/tourAnchor';

import { activeTour, startTour } from '../Tour/TourHost';
import { askClaude, claudeStatus, type ClaudeStatus } from '../../store/askClaude';
import { launchDialogOpen } from '../../launch/launchStore';
import { emit } from '../../store/eventLog';
import { Z } from '../ui/layers';
import {
  ORB_SIZE, PANEL_GAP,
  clampPos, isRealSize, loadPlace, savePlace, placeToPos, posToPlace, panelLayout,
  type OrbPos, type OrbPlace, type WinSize,
} from './orbPosition';

type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'running';
/** An answer may carry the krnl commands Claude ran (tools) and be an error. */
interface ChatMsg { role: 'user' | 'ai'; text: string; tools?: string[]; error?: boolean }

// Module-scoped one-shot guard for the startup greeting. Survives StrictMode
// double-mount in dev without blocking the greeting in production. Resets on
// full page reload (which is the same as a fresh app open in Electron).
const greetedRef = { current: false };

// ── Orb position ─────────────────────────────────────────────────────────────
// Home, the user's own spot and the panel's shape live in orbPosition.ts.
const CAPTION_W = 280;

function windowSize(): WinSize {
  return { w: window.innerWidth, h: window.innerHeight };
}
/** The status bar's top edge, so home never sits on it. */
function statusTop(): number | undefined {
  const el = document.querySelector<HTMLElement>('[data-testid="statusbar"]');
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return r.height > 0 ? r.top : undefined;
}
function storage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

// ── Board snapshot helper ─────────────────────────────────────────────────────
function getBoardSnapshot(): BoardSnapshot {
  const board = useBoardStore.getState().board;
  const viewport = useBoardStore.getState().viewport;
  if (!board) {
    return {
      nodeCount: 0, taskCount: 0, habitCount: 0,
      hasPomo: false, hasTodo: false, hasCalendar: false, hasClock: false,
      scheduledTaskCount: 0, scheduledTaskTexts: [], chainedTaskCount: 0,
      taskTexts: [], firstTaskText: null,
      viewport,
      nodePositions: {},
    };
  }
  const tasks  = board.nodes.filter((n) => n.kind === 'todo.task');
  const habits = board.nodes.filter((n) => n.kind === 'habit');

  const scheduledTasks = tasks.filter((n) => {
    const s = n.state as { scheduledFor?: unknown };
    return s.scheduledFor !== undefined && s.scheduledFor !== null;
  });
  const scheduledTaskCount = scheduledTasks.length;
  const scheduledTaskTexts = scheduledTasks.map((n) => (n.state as { text?: string }).text ?? '');

  const chainedTaskCount = new Set(
    board.edges
      .filter((e) => e.from?.event === 'task.next')
      .flatMap((e) => [e.from.nodeId, e.to.nodeId]),
  ).size;

  const taskTexts = tasks
    .map((n) => (n.state as { text?: string }).text ?? '')
    .filter((t) => t.length > 0);

  const posOf = (kind: string): { x: number; y: number } | undefined => {
    const n = board.nodes.find((nd) => nd.kind === kind);
    const p = (n as { position?: { x: number; y: number } } | undefined)?.position;
    return p && typeof p.x === 'number' && typeof p.y === 'number' ? { x: p.x, y: p.y } : undefined;
  };

  const nodePositions: {
    pomo?: { x: number; y: number };
    todo?: { x: number; y: number };
    calendar?: { x: number; y: number };
    clock?: { x: number; y: number };
  } = {};
  const pomoPos = posOf('pomo'); if (pomoPos) nodePositions.pomo = pomoPos;
  const todoPos = posOf('todo'); if (todoPos) nodePositions.todo = todoPos;
  const calPos = posOf('calendar'); if (calPos) nodePositions.calendar = calPos;
  const clockPos = posOf('clock'); if (clockPos) nodePositions.clock = clockPos;

  return {
    nodeCount: board.nodes.length,
    taskCount: tasks.length,
    habitCount: habits.length,
    hasPomo: board.nodes.some((n) => n.kind === 'pomo'),
    hasTodo: board.nodes.some((n) => n.kind === 'todo'),
    hasCalendar: board.nodes.some((n) => n.kind === 'calendar'),
    hasClock: board.nodes.some((n) => n.kind === 'clock'),
    nodePositions,
    scheduledTaskCount,
    scheduledTaskTexts,
    chainedTaskCount,
    taskTexts,
    firstTaskText: taskTexts[0] ?? null,
    viewport,
  };
}

export function Orb() {
  const easyMode = useEasyMode();
  const { setViewport } = useReactFlow();

  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [open, setOpen]         = useState(false);
  const [history, setHistory]   = useState<ChatMsg[]>([]);
  const [input, setInput]       = useState('');
  const [thinking, setThinking] = useState(false);
  // The menu (tours, quick actions) shows before the chat starts; "Tours" brings it back.
  const [showMenu, setShowMenu] = useState(false);
  // Is Claude Code ready? Checked when the panel opens, so the orb says so before you ask.
  const [claudeState, setClaudeState] = useState<ClaudeStatus | null>(null);
  const [caption, setCaption]   = useState<string | null>(null);
  const [activeFlowId, setActiveFlowId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // ── Where the orb is ──────────────────────────────────────────────────────
  // Home (null) or the user's own spot; drawn against the live window size.
  const [place, setPlace] = useState<OrbPlace>(() => { const st = storage(); return st ? loadPlace(st) : null; });
  const [win, setWin] = useState<WinSize>(windowSize);
  const [barTop, setBarTop] = useState<number | undefined>(undefined);
  // While a drag runs, the orb follows the pointer; on release it becomes a place.
  const [dragPos, setDragPos] = useState<OrbPos | null>(null);
  // During a guided tour the orb stays home and speaks (tourAnchor.ts).
  const tourAt = useTourAnchor((s) => s.at);
  const tourActive = useTourAnchor((s) => s.active);
  const guideSpeaking = useTourAnchor((s) => s.speaking);
  const [tourGlide, setTourGlide] = useState(false);
  useEffect(() => {
    // Glide while a tour moves it and on the way back home, never while dragging.
    setTourGlide(true);
    const t = window.setTimeout(() => setTourGlide(tourAt !== null), 520);
    return () => window.clearTimeout(t);
  }, [tourAt]);
  // Follow the window's size. A hidden or minimised window reports a tiny
  // size: ignored, so coming back never finds the orb pushed into a corner.
  // Nothing here is saved: only a drag saves.
  useLayoutEffect(() => {
    const read = (): void => {
      const next = windowSize();
      if (!isRealSize(next)) return;
      setWin((p) => (p.w === next.w && p.h === next.h ? p : next));
      const t = statusTop();
      setBarTop((p) => (p === t ? p : t));
    };
    read();
    // The status bar mounts with the board, a moment after the orb.
    const late = window.setTimeout(read, 400);
    window.addEventListener('resize', read);
    return () => { window.removeEventListener('resize', read); window.clearTimeout(late); };
  }, []);
  const draggingRef    = useRef(false);
  const dragMovedRef   = useRef(false);
  const dragOffsetRef  = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const dragStartRef   = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const homeAt = placeToPos(place, win, barTop);
  const pos = dragPos ?? homeAt;


  // ── First run ─────────────────────────────────────────────────────────────
  // A brand-new board starts "Your first day" by itself, once — after the
  // window settles and no launch dialog (What's new, Welcome back) is open.
  // Its first step says what it is; "End tour" says no. The orb menu always
  // offers it again.
  useEffect(() => {
    if (!autoFirstRunAllowed() || firstDayOffered()) return;
    let tries = 0;
    const id = window.setInterval(() => {
      tries++;
      const board = useBoardStore.getState().board;
      if (tries > 40 || firstDayOffered()) { window.clearInterval(id); return; }
      if (!board || launchDialogOpen() || activeTour()) return;
      window.clearInterval(id);
      if (!isFreshBoard(board)) return;
      // Decision 71 F5: an empty board after a damaged one was recovered is
      // not a first day — sync is about to bring the real board back.
      void (window.krnl?.boardRecovered?.() ?? Promise.resolve(false)).catch(() => false).then((recovered) => {
        if (recovered || firstDayOffered() || !isFreshBoard(useBoardStore.getState().board)) return;
        markFirstDayOffered();
        startTour('first-day');
      });
    }, 1500);
    return () => window.clearInterval(id);
  }, []);

  // ── ScriptRunner ──────────────────────────────────────────────────────────
  const runnerRef = useRef<ScriptRunner | null>(null);

  useEffect(() => {
    runnerRef.current = new ScriptRunner({
      voice: voicePlayer,
      setCaption,
      setOrbState,
      setActiveFlowId,
      setViewport: (vp, opts) => {
        // Station mode: the embedded canvas is a tiny window, mothers live
        // in static panels — yanking the camera to a mother makes no sense
        // and would just disorient the user. Skip the move; the spoken line
        // still plays so the tutorial still reads correctly.
        const mode = useBoardStore.getState().board?.layoutMode;
        if (mode === 'station') return;
        setViewport(vp, opts);
      },
      getBoardSnapshot,
    });
  }, [setViewport]);

  // Pre-warm click clips on mount.
  useEffect(() => {
    voicePlayer.preload(CLICK_CLIPS);
  }, []);

  // ── Startup greeting ─────────────────────────────────────────────────────
  // Random clip on app open, picked from a hello-flavored pool. Guarded by a
  // module-level ref so StrictMode double-mounts don't double-fire — but we
  // never cancel the timer on cleanup (otherwise StrictMode's mount→unmount→
  // remount sequence would set the flag, clear the timer, and the second
  // mount would early-return → greeting never fires).
  useEffect(() => {
    if (greetedRef.current) return;
    greetedRef.current = true;
    // A switch to another board is not the app opening: say nothing (boards.md F9).
    if (window.__krnlBoardSwitch) return;

    const hour = new Date().getHours();
    // Time-of-day adds a couple flavors; rest of pool is the always-on
    // greeting set so user hears variety each open.
    const pool: { clip: string; text: string }[] = [
      { clip: 'click_hey',         text: "hey." },
      { clip: 'click_sup',         text: "sup." },
      { clip: 'click_whats_up1',   text: "what's up?" },
      { clip: 'click_whats_up2',   text: "what's up?" },
      { clip: 'click_im_here',     text: "i'm here." },
      { clip: 'click_yeah',        text: "yeah." },
      { clip: 'click_aha1',        text: "aha." },
      { clip: 'pa_welcome_back',   text: "welcome back. the board's where you left it." },
      { clip: 'pa_been_a_minute',  text: "been a minute." },
      { clip: 'pa_need_anything',  text: "need anything?" },
    ];
    if (hour >= 0 && hour < 5) {
      pool.push({ clip: 'pa_past_midnight', text: "past midnight. whatever this is, it can wait." });
    } else if (hour >= 5 && hour < 11) {
      pool.push({ clip: 'pa_morning', text: "morning." });
    } else if (hour >= 22) {
      pool.push({ clip: 'pa_its_late', text: "it's late. tomorrow exists." });
    }

    window.setTimeout(() => {
      // A brand-new board gets an introduction and a pointer to the tour,
      // not "welcome back". Read here: the board loads after the orb mounts.
      const pick = isFreshBoard(useBoardStore.getState().board)
        ? { clip: 'intro_01', text: ORB_LINES.intro_01!.text }
        : pickGreeting(pool, useLaunchStore.getState().info?.awayMs ?? null, Math.random());
      setOrbState('speaking');
      setCaption(pick.text);
      voicePlayer.play(pick.clip).catch(() => { /* missing clip → caption only */ });
      window.setTimeout(() => {
        setCaption(null);
        setOrbState('idle');
      }, Math.max(2500, pick.text.split(' ').length * 320));
    }, 1500);
  }, []);

  // ── Drag handlers ─────────────────────────────────────────────────────────
  const onMouseDown = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    draggingRef.current   = true;
    dragMovedRef.current  = false;
    dragStartRef.current  = { x: e.clientX, y: e.clientY };
    dragOffsetRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    let last: OrbPos = pos;

    const onMouseMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      if (Math.abs(ev.clientX - dragStartRef.current.x) + Math.abs(ev.clientY - dragStartRef.current.y) >= 4) {
        dragMovedRef.current = true;
      }
      if (!dragMovedRef.current) return;
      last = clampPos({ x: ev.clientX - dragOffsetRef.current.dx, y: ev.clientY - dragOffsetRef.current.dy }, windowSize());
      setDragPos(last);
    };

    const onMouseUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (dragMovedRef.current) {
        // The one place the spot is written: the user put it here.
        const next = posToPlace(last, windowSize(), statusTop());
        const st = storage();
        if (st) savePlace(st, next);
        setPlace(next);
        setDragPos(null);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, [pos]);


  // ── Click handler ─────────────────────────────────────────────────────────
  const onOrbClick = useCallback(() => {
    if (dragMovedRef.current) { dragMovedRef.current = false; return; }

    if (activeFlowId) {
      // Stop running flow on click — abort, then give a goodbye line.
      runnerRef.current?.abort();
      setOrbState('speaking');
      setCaption('Ok, see you later then.');
      voicePlayer
        .play('click_see_you_later')
        .catch(() => new Promise<void>((r) => setTimeout(r, 1500)))
        .then(() => { setCaption(null); setOrbState('idle'); });
      return;
    }

    // engagement.md F12 — the promised tour: the first click on a fresh
    // board starts "Your first day" instead of opening the menu (once).
    if (!open && isFreshBoard(useBoardStore.getState().board) && !firstDayOffered()) {
      markFirstDayOffered();
      startTour('first-day');
      return;
    }

    // Play a random acknowledgment clip and toggle the panel.
    voicePlayer.playRandom(CLICK_CLIPS).catch(() => {});
    setOpen((o) => !o);
  }, [activeFlowId, open]);

  // ── Flow launcher ─────────────────────────────────────────────────────────
  const launchFlow = useCallback((flow: Flow) => {
    if (!runnerRef.current) return;
    setOpen(false);
    runnerRef.current.run(flow);
  }, []);

  // Escape closes the chat. (Hold Space to talk was removed: there is no
  // speech-to-text, and a "listening" animation that hears nothing misleads.)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.code === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void claudeStatus().then((st) => { if (live) setClaudeState(st); });
    return () => { live = false; };
  }, [open]);

  // Focus the chat input when panel opens.
  useEffect(() => {
    if (open) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 50);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [open]);

  // Auto-scroll history.
  const historyRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = historyRef.current;
    if (el) el.scrollTop = showMenu ? 0 : el.scrollHeight;
  }, [history.length, history[history.length - 1]?.text.length, thinking, showMenu]);

  // Decision 41 — the answer comes from Claude Code (claude -p), streamed in.
  const sessionRef = useRef<string | undefined>(undefined);
  const askRef = useRef<{ cancel: () => void } | null>(null);
  const updateLast = (f: (m: ChatMsg) => ChatMsg) =>
    setHistory((h) => (h.length && h[h.length - 1]!.role === 'ai' ? [...h.slice(0, -1), f(h[h.length - 1]!)] : h));
  const askClaudeNow = (text: string) => {
    setHistory((h) => [...h, { role: 'ai', text: '' }]);
    const handle = askClaude(text, sessionRef.current, (e) => {
      if (e.type === 'session') sessionRef.current = e.sessionId;
      else if (e.type === 'text') updateLast((m) => ({ ...m, text: m.text + e.text }));
      else if (e.type === 'tool') updateLast((m) => ({ ...m, tools: [...(m.tools ?? []), e.label] }));
      else if (e.type === 'done') {
        if (e.sessionId) sessionRef.current = e.sessionId;
        updateLast((m) => ({ ...m, text: m.text.trim() ? m.text : e.text }));
        askRef.current = null;
        setThinking(false);
      } else if (e.type === 'error') {
        updateLast((m) => (e.code === 'cancelled' && m.text.trim() ? { ...m, text: `${m.text}\n(stopped)` } : { ...m, text: e.message, error: e.code !== 'cancelled' }));
        askRef.current = null;
        setThinking(false);
      }
    });
    if (!handle) {
      updateLast((m) => ({ ...m, text: 'I answer through Claude Code in the KRNL0 desktop app.', error: true }));
      setThinking(false);
      return;
    }
    askRef.current = handle;
  };
  const stopAsking = () => { askRef.current?.cancel(); };
  const newChat = () => { stopAsking(); sessionRef.current = undefined; setHistory([]); setThinking(false); };

  const submitMock = (text: string) => {
    setShowMenu(false);
    setHistory((h) => [...h, { role: 'user', text }]);
    setInput('');
    setThinking(true);

    // A flow runs only when the message names it — its label or its id as
    // words ("focus session"). Matching any fragment of a label made "a" or
    // "start" launch a real Pomodoro.
    const said = text.toLowerCase().trim();
    const matchingFlow = FLOWS.find((f) =>
      said.includes(f.label.toLowerCase()) || said.includes(f.id.replace(/-/g, ' '))
    );

    // A built-in flow still starts locally; everything else goes to Claude.
    if (matchingFlow) {
      window.setTimeout(() => {
        setThinking(false);
        setHistory((h) => [...h, { role: 'ai', text: `launching: ${matchingFlow.label}` }]);
        setTimeout(() => launchFlow(matchingFlow), 400);
      }, 300);
      return;
    }
    askClaudeNow(text);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (text && !thinking) submitMock(text);
    inputRef.current?.focus();   // a click on Send took it
  };

  // ── Visual state ──────────────────────────────────────────────────────────
  const isThinking = orbState === 'thinking' || thinking;
  // The tour guide's voice makes the orb speak too.
  const isSpeaking = orbState === 'speaking' || orbState === 'listening' || guideSpeaking;
  const isRunning = orbState === 'running';
  const look: OrbLook = isRunning ? 'running' : isThinking ? 'thinking' : isSpeaking ? 'speaking' : open ? 'open' : 'idle';

  // Where the orb is drawn: the tour's spot, or its own (home or the user's).
  const at = tourAt ?? pos;
  const lay = panelLayout(at, win);
  const captionAbove = at.y > 120;
  const captionAlignRight = at.x + CAPTION_W > win.w - 12;

  // ── Setting up Claude Code ────────────────────────────────────────────────
  // The assistant answers through Claude Code (Decision 41). Someone without it
  // gets one line and one action; "Set up" walks the official install and the
  // sign-in one step at a time, in the Terminal, and notices by itself when a
  // step is done. KRNL0 never asks for or keeps a password or a token: Claude
  // Code signs in on its own, in the Terminal.
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupNote, setSetupNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!open || !setupOpen) return;
    let live = true;
    let busy = false;
    const id = window.setInterval(() => {
      if (busy) return; // a check is still running: skip this tick
      busy = true;
      void claudeStatus().then((st) => { busy = false; if (live && st !== 'unknown') setClaudeState(st); });
    }, 4000);
    return () => { live = false; window.clearInterval(id); };
  }, [open, setupOpen]);
  // Closing the panel leaves the tutorials and the setup: it opens on the chat.
  useEffect(() => {
    if (open) return;
    setShowMenu(false);
    setSetupOpen(false);
    setSetupNote(null);
  }, [open]);
  const installLine = installCommand();
  const runInstall = (): void => {
    setSetupNote(null);
    void typeInTerminal(installLine).then((r) => { if (!r.ok) setSetupNote(`${r.message} Copy the line and paste it into your computer's terminal instead.`); });
  };
  const signIn = (): void => {
    setSetupNote(null);
    setSetupOpen(true);
    // Runs `claude`, which signs in by itself; a terminal opened before the
    // install doesn't have its folder on PATH yet, so the line adds it.
    void typeInTerminal(signInCommand()).then((r) => { if (!r.ok) setSetupNote(`${r.message} Open a terminal on your computer and run: claude`); });
  };
  const copyInstall = (): void => {
    void navigator.clipboard?.writeText(installLine).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }).catch(() => {});
  };
  const openTour = (id: string): void => {
    setOpen(false);
    setShowMenu(false);
    if (id === 'first-day') markFirstDayOffered();
    startTour(id);
  };

  // ── The panel's parts ─────────────────────────────────────────────────────
  const tours = toursIn(easyMode ? 'easy' : 'advanced');
  const canAsk = claudeState === null || claudeState === 'ready' || claudeState === 'unknown';
  // A tour that opens the panel always finds the chat (the terminal tour points at its header).
  const menuShown = showMenu && !tourActive;
  const inSetup = setupOpen && !menuShown && !tourActive;
  const showStart = !menuShown && !inSetup && (history.length === 0 || tourActive);
  const ready = input.trim().length > 0 && !thinking && canAsk;
  const board = useBoardStore.getState().board;
  const startLine = claudeState === 'not-installed' ? 'I work through Claude Code, which isn\'t on this computer yet.'
    : claudeState === 'not-signed-in' ? 'Sign in to Claude Code once, and I can answer.'
      : claudeState === 'no-bridge' ? 'I answer in the KRNL0 desktop app.'
        : claudeState === 'unknown' ? 'I couldn\'t reach Claude Code just now.'
          : 'How can I help?';

  return (
    <>
    <div
      data-orb-root
      className="orb-root"
      style={{
        position: 'fixed',
        left: at.x,
        top: at.y,
        WebkitAppRegion: 'no-drag',
        // Above a tour's dimming (so it can be clicked) but under the tour's card.
        zIndex: tourAt || tourActive ? Z.tour - 1 : Z.widget,
        fontFamily: 'var(--font-sans)',
        transform: tourAt ? 'scale(0.6)' : 'none',
        transition: tourGlide
          ? 'left 460ms cubic-bezier(0.22, 1, 0.36, 1), top 460ms cubic-bezier(0.22, 1, 0.36, 1), transform 460ms cubic-bezier(0.22, 1, 0.36, 1)'
          : 'none',
      } as CSSProperties}
    >
      {/* Voice caption — shown during flows */}
      {caption !== null && !open && !tourAt && !tourActive && (
        <div
          className="orb-caption"
          data-running={isRunning ? 'true' : undefined}
          style={{
            ...(captionAlignRight ? { right: 0 } : { left: 0 }),
            [captionAbove ? 'bottom' : 'top']: ORB_SIZE + 8,
            width: Math.min(CAPTION_W, win.w - 24),
          }}
        >
          {caption}
        </div>
      )}

      {/* The assistant: one quiet card over the bubble. */}
      {open && !tourAt && (
        <div
          data-testid="orb-chat-panel"
          role="dialog"
          aria-label="Assistant"
          className="orb-card"
          style={{
            left: lay.left,
            width: lay.width,
            ...(lay.up ? { bottom: ORB_SIZE + PANEL_GAP } : { top: ORB_SIZE + PANEL_GAP }),
            maxHeight: lay.maxH,
            transformOrigin: `${lay.side === 'right' ? 'left' : 'right'} ${lay.up ? 'bottom' : 'top'}`,
            ['--orb-card-from' as string]: lay.up ? '6px' : '-6px',
          } as CSSProperties}
        >
          <div className="orb-head">
            <span data-testid="orb-chat-title" className="orb-head__mark" aria-label="Assistant">
              <OrbDot size={16} />
            </span>
            {/* Claude Code in the board terminal, permission prompts off (#206).
                Not in Easy: Easy has no terminal (D23). */}
            {!easyMode && (
              <button
                type="button"
                className="orb-icon-btn"
                data-testid="orb-claude-bypass"
                aria-label="claude code"
                title="claude code: open Claude Code in the Terminal, without permission prompts"
                onClick={() => {
                  // Show the Terminal first; where it can't be shown, say so here instead.
                  const shown = showTerminal();
                  if (!shown.ok) { setSetupNote(shown.message); return; }
                  setOpen(false);
                  void launchClaudeInTerminal(true).then((r) => { if (!r.ok) emit('sys.error', `Claude Code: ${r.message}`, { severity: 'warn' }); });
                }}
              >
                <TerminalIcon />
              </button>
            )}
            <button type="button" className="orb-icon-btn" data-testid="orb-chat-menu" aria-expanded={menuShown}
              aria-label={menuShown ? 'Back to the chat' : 'Tutorials'} title={menuShown ? 'Back to the chat' : 'Tutorials'}
              onClick={() => setShowMenu((v) => !v)}>
              <BookIcon />
            </button>
            {history.length > 0 && !menuShown && (
              <button type="button" className="orb-icon-btn" data-testid="orb-chat-new" aria-label="New chat" title="New chat" onClick={() => { newChat(); setSetupOpen(false); }}>
                <SettingsIcon name="plus" size={14} />
              </button>
            )}
            <CloseButton testId="orb-chat-close" label="Close assistant" onClick={() => setOpen(false)} />
          </div>

          <div ref={historyRef} data-testid="orb-chat-history" className="orb-body" data-view={menuShown ? 'tours' : inSetup ? 'setup' : showStart ? 'start' : 'chat'}>
            {/* Tutorials: only when asked for. One line each. */}
            {menuShown && (
              <div data-testid="orb-tours" className="orb-list" role="list">
                {tours.map((t) => (
                  <button key={t.id} type="button" role="listitem" className="orb-row" data-testid={`orb-tour-${t.id}`} title={t.summary} onClick={() => openTour(t.id)}>
                    <TourIcon id={t.id} size={14} />
                    <span className="orb-row__name">{tourTitleOn(t.title, board).split(' — ')[0]}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Setting up Claude Code, one step at a time. */}
            {inSetup && (
              <div className="orb-setup" data-testid="orb-setup">
                {claudeState === 'ready' ? (
                  <>
                    <p className="orb-setup__lead">Claude Code is ready.</p>
                    <button type="button" className="orb-btn" data-testid="orb-setup-done" onClick={() => { setSetupOpen(false); window.setTimeout(() => inputRef.current?.focus(), 0); }}>Start asking</button>
                  </>
                ) : claudeState === 'not-signed-in' ? (
                  <>
                    <p className="orb-setup__lead">Now sign in.</p>
                    <p className="orb-setup__text">Claude Code opens in the Terminal and asks for your Claude account there.</p>
                    <button type="button" className="orb-btn" data-testid="orb-setup-signin" onClick={signIn}>Sign in</button>
                  </>
                ) : (
                  <>
                    <p className="orb-setup__lead">Install Claude Code.</p>
                    <p className="orb-setup__text">This runs Anthropic's installer in the Terminal:</p>
                    <code className="orb-setup__cmd" data-testid="orb-setup-command">{installLine}</code>
                    <div className="orb-setup__row">
                      <button type="button" className="orb-btn" data-testid="orb-setup-install" onClick={runInstall}>Install</button>
                      <button type="button" className="orb-btn orb-btn--plain" data-testid="orb-setup-copy" onClick={copyInstall}>{copied ? 'Copied' : 'Copy'}</button>
                    </div>
                  </>
                )}
                {setupNote && <p className="orb-setup__text">{setupNote}</p>}
                {claudeState !== 'ready' && <p className="orb-setup__wait"><span className="orb-dots" aria-hidden><span /><span /><span /></span>Waiting for it to finish</p>}
              </div>
            )}

            {/* The start: one calm line, and one action when something is missing. */}
            {showStart && (
              <div className="orb-start" data-testid={claudeState !== null && claudeState !== 'ready' ? 'orb-claude-status' : undefined}>
                <p className="orb-start__line">{startLine}</p>
                {claudeState === 'not-installed' && (
                  <button type="button" className="orb-btn" data-testid="orb-claude-setup" onClick={() => { setSetupNote(null); setSetupOpen(true); }}>Set up Claude Code</button>
                )}
                {claudeState === 'not-signed-in' && (
                  <button type="button" className="orb-btn" data-testid="orb-claude-signin" onClick={signIn}>Sign in</button>
                )}
                {claudeState === 'unknown' && (
                  <button type="button" className="orb-btn" data-testid="orb-claude-recheck" onClick={() => { setClaudeState(null); void claudeStatus().then(setClaudeState); }}>Check again</button>
                )}
              </div>
            )}

            {/* A one-line note (the Terminal can't be shown here, …). */}
            {setupNote && !menuShown && !inSetup && <p className="orb-start__line" data-testid="orb-note">{setupNote}</p>}

            {/* The conversation. */}
            {!menuShown && !showStart && !inSetup && history.map((m, i) => (m.role === 'ai' && !m.text && !m.tools?.length ? null : (
              m.role === 'user'
                ? <div key={i} data-testid="orb-chat-question" className="orb-q">{m.text}</div>
                : (
                  <div key={i} data-testid="orb-chat-answer" className="orb-a" data-error={m.error ? 'true' : undefined}>
                    {m.text.replace(/\*\*(.+?)\*\*/g, '$1')}
                    {/* What it did on the board (the krnl commands it ran), quietly. */}
                    {m.tools && m.tools.length > 0 && (
                      <div data-testid="orb-chat-tools" className="orb-ran">
                        {m.tools.map((t, j) => <span key={j}>{t}</span>)}
                      </div>
                    )}
                  </div>
                )
            )))}
            {!menuShown && !showStart && !inSetup && thinking && !(history.length && history[history.length - 1]!.role === 'ai' && history[history.length - 1]!.text) && (
              <div data-testid="orb-chat-thinking" className="orb-dots" aria-label="Thinking">
                <span /><span /><span />
              </div>
            )}
          </div>

          {/* The one input. */}
          <form onSubmit={onSubmit} className="orb-ask">
            <input
              ref={inputRef}
              data-testid="orb-chat-input"
              aria-label="Ask the assistant"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={thinking ? 'Thinking…' : canAsk ? 'Ask anything' : 'Not set up yet'}
              disabled={!canAsk}
              autoComplete="off"
              spellCheck={false}
            />
            {thinking ? (
              <button type="button" className="orb-send" data-testid="orb-chat-stop" aria-label="Stop" title="Stop" onClick={stopAsking}>
                <span className="orb-stop" aria-hidden />
              </button>
            ) : (
              <button type="submit" className="orb-send" aria-label="Send" title="Send" data-ready={ready ? 'true' : undefined} disabled={!ready}>
                <LineGlyph name="arrowUp" size={14} />
              </button>
            )}
          </form>
        </div>
      )}

      {/* Orb button: the bubble */}
      <button
        type="button"
        data-testid="orb-button"
        className="orb-button"
        data-dragging={dragPos ? 'true' : undefined}
        data-float={!open && !activeFlowId && !dragPos ? 'true' : undefined}
        aria-label={`AI assistant — ${orbState}. Click to ${open ? 'close' : 'open'} chat.`}
        aria-live="polite"
        onMouseDown={onMouseDown}
        onClick={onOrbClick}
        style={{ width: ORB_SIZE, height: ORB_SIZE }}
      >
        <OrbBall look={look} size={ORB_SIZE - 4} />
      </button>
    </div>
    </>
  );
}

const IS_WINDOWS = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);

/** Anthropic's official Claude Code installer for this computer (code.claude.com/docs/en/setup). */
function installCommand(): string {
  return IS_WINDOWS ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash';
}

/** Start Claude Code so it signs in, finding a fresh install in ~/.local/bin too. */
function signInCommand(): string {
  return IS_WINDOWS ? '$env:Path = "$env:USERPROFILE\\.local\\bin;$env:Path"; claude' : 'PATH="$HOME/.local/bin:$PATH" claude';
}

/** Tutorials: an open book, in the app's line style. */
function BookIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 6.5C10 5 7.5 4.5 4 4.8v13.4c3.5-.3 6 .2 8 1.8 2-1.6 4.5-2.1 8-1.8V4.8c-3.5-.3-6 .2-8 1.7z" />
      <path d="M12 6.5V20" />
    </svg>
  );
}

/** Claude Code in the Terminal: a prompt. */
function TerminalIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 8l4 4-4 4" />
      <path d="M12 17h7" />
    </svg>
  );
}
