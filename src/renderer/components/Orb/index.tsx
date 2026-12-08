/**
 * Orb — viewport-fixed AI assistant orb (PR9, LifeOS UI refresh).
 *
 * Visual: SVG ball with a radial gradient (white -> acid -> deep green ->
 * near-black), a single drop-shadow glow on the host button, an internal
 * swirl band that rotates independently of the bob, and a small specular
 * highlight at the top-left. Listening overlays three pulse rings with
 * staggered animation-delay (the "sonar" effect). Thinking shifts the
 * glow toward purple.
 *
 * Behaviour:
 * - No push-to-talk: questions are typed (they go to Claude Code, Decision 41).
 * - Click toggles a chat panel anchored above the orb.
 * - Orb is draggable. Position is persisted to localStorage.
 * - In the Station (Decision 55) it rests in the top bar, small, at its dock
 *   (`[data-orb-dock]`), so it never covers a window. Free keeps its own place.
 * - Quick-action buttons trigger pre-recorded voice flows with live camera
 *   movement and krnl command execution.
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
import { FLOWS, sessionFromCommanderFlow } from '../Assistant/flows';
import { CLICK_CLIPS } from '../Assistant/clipMap';
import { ORB_LINES } from '../Assistant/orbLines';
import { Commander } from '../Assistant/Commander';
import type { Flow, BoardSnapshot } from '../Assistant/types';
import { CloseButton } from '../ui/CloseButton';
import { launchClaudeInTerminal } from '../../store/claudeLaunch';
import { toursIn } from '../Tour/tours';
import { useEasyMode } from '../../store/uiMode';
import { useTourAnchor } from '../Tour/tourAnchor';

/** Voice flows not offered in the chat for now. */
const HIDDEN_FLOW_IDS = new Set(['focus-session']);
import { activeTour, startTour } from '../Tour/TourHost';
import { askClaude, claudeStatus, type ClaudeStatus } from '../../store/askClaude';
import { launchDialogOpen } from '../../launch/launchStore';
import { emit } from '../../store/eventLog';
import { Z } from '../ui/layers';

type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'running';
/** An answer may carry the krnl commands Claude ran (tools) and be an error. */
interface ChatMsg { role: 'user' | 'ai'; text: string; tools?: string[]; error?: boolean }

const MOCK_REPLIES: readonly string[] = [
  "noted — i'll surface that when the next pomo wraps.",
  "focus on the cyan-edged chain first; cleanest tracer through.",
  "want me to schedule a 25-min block at 14:00?",
  "three habits remain undone today. start with the morning pages.",
  "this assistant is a stub — the brain bridge lands later.",
  "the spine looks light today; one or two anchors is plenty.",
];

function mockReply(): string {
  const i = Math.floor(Math.random() * MOCK_REPLIES.length);
  return MOCK_REPLIES[i] ?? MOCK_REPLIES[0]!;
}

// Module-scoped one-shot guard for the startup greeting. Survives StrictMode
// double-mount in dev without blocking the greeting in production. Resets on
// full page reload (which is the same as a fresh app open in Electron).
const greetedRef = { current: false };

// ── Orb position helpers ──────────────────────────────────────────────────────
const ORB_SIZE = 64;
const ORB_MARGIN = 12;
// v3: bump invalidates the old saved orb position so users get the new
// bottom-left default that clears the RF Controls column. Old keys cleaned
// up below.
const STORAGE_KEY = 'krnl0-orb-pos-v4';
const LEGACY_STORAGE_KEYS = ['krnl0-orb-pos', 'krnl0-orb-pos-v2', 'krnl0-orb-pos-v3'];

interface OrbPos { x: number; y: number }

// Bottom-left, well clear of the RF Controls column. The +/-/fit buttons
// stack vertically at the left edge and the previous 72 px x-offset still
// dropped the orb on top of them in some viewports. 120 px gives the
// controls a wide, unambiguous clickable lane while keeping the orb in the
// bottom-left corner area.
function defaultPos(): OrbPos {
  return { x: 120, y: window.innerHeight - ORB_SIZE - 24 };
}

// The top bar (44px) is the window's drag strip: an orb parked there can't
// be clicked or dragged, so it never goes above it.
const TOP_CLEAR = 44 + ORB_MARGIN;
// Chat panel and caption size, to open them toward the free side.
const PANEL_W = 340;
const PANEL_H = 480;
const CAPTION_W = 280;

function clampPos(pos: OrbPos): OrbPos {
  return {
    x: Math.max(ORB_MARGIN, Math.min(window.innerWidth - ORB_SIZE - ORB_MARGIN, pos.x)),
    y: Math.max(TOP_CLEAR, Math.min(window.innerHeight - ORB_SIZE - ORB_MARGIN, pos.y)),
  };
}

function loadPos(): OrbPos {
  try {
    // One-shot cleanup: drop pre-v3 keys so they can't keep resurrecting
    // a stale position on future loads.
    for (const k of LEGACY_STORAGE_KEYS) {
      if (localStorage.getItem(k) !== null) localStorage.removeItem(k);
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (
        typeof parsed === 'object' && parsed !== null &&
        'x' in parsed && 'y' in parsed &&
        typeof (parsed as { x: unknown }).x === 'number' &&
        typeof (parsed as { y: unknown }).y === 'number'
      ) {
        return clampPos({ x: (parsed as OrbPos).x, y: (parsed as OrbPos).y });
      }
    }
  } catch { /* fall through */ }
  return defaultPos();
}

function savePos(pos: OrbPos): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(pos)); } catch { /* ignore */ }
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
  const [commanderOpen, setCommanderOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // ── Drag state ────────────────────────────────────────────────────────────
  const [pos, setPos]           = useState<OrbPos>(loadPos);
  // During a guided tour the orb itself rides on the tour card (no copy).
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
  const [settleKey, setSettleKey] = useState(0);
  // Decision 55 — in the Station the orb rests in the top bar's dock, half
  // size, so it never sits on a window (it covered the Calendar's hours).
  const inStation = useBoardStore((s) => s.board?.layoutMode === 'station');
  const [dockAt, setDockAt] = useState<OrbPos | null>(null);
  useLayoutEffect(() => {
    if (!inStation) { setDockAt(null); return; }
    const place = (): void => {
      const el = document.querySelector<HTMLElement>('[data-orb-dock]');
      if (!el) { setDockAt(null); return; }
      const r = el.getBoundingClientRect();
      const next = { x: Math.round(r.left + r.width / 2 - ORB_SIZE / 2), y: Math.round(r.top + r.height / 2 - ORB_SIZE / 2) };
      setDockAt((p) => (p && p.x === next.x && p.y === next.y ? p : next));
    };
    place();
    // The dock is the last item of the top bar: it only moves with the window.
    window.addEventListener('resize', place);
    const late = window.setTimeout(place, 250);
    return () => { window.removeEventListener('resize', place); window.clearTimeout(late); };
  }, [inStation]);
  const docked = dockAt !== null && !tourAt && !tourActive;
  const draggingRef    = useRef(false);
  const dragMovedRef   = useRef(false);
  const dragOffsetRef  = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const dragStartRef   = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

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

  // Re-anchor on resize.
  // Previously: only clamped, which left the orb stranded mid-window
  // whenever the user resized the app — the saved (x, y) was an absolute
  // pixel position with no awareness of which corner it had been parked
  // in. Now we capture the distance to the right and bottom edges
  // BEFORE the resize, decide which side of the window the orb was
  // anchored to (whichever is closer), and on resize preserve that
  // edge-distance so the orb stays glued to its corner.
  const prevWinRef = useRef<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 0,
    h: typeof window !== 'undefined' ? window.innerHeight : 0,
  });
  useEffect(() => {
    const onResize = () => {
      const prev = prevWinRef.current;
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      setPos((p) => {
        // Distances from each edge in the OLD viewport — these are
        // what we preserve. Pick the smaller of (left, right) and
        // (top, bottom) as the anchored side.
        const distLeft   = p.x;
        const distRight  = prev.w - (p.x + ORB_SIZE);
        const distTop    = p.y;
        const distBottom = prev.h - (p.y + ORB_SIZE);
        const anchorRight  = distRight  < distLeft;
        const anchorBottom = distBottom < distTop;
        const nx = anchorRight  ? nextW - ORB_SIZE - Math.max(ORB_MARGIN, distRight)  : Math.max(ORB_MARGIN, distLeft);
        const ny = anchorBottom ? nextH - ORB_SIZE - Math.max(ORB_MARGIN, distBottom) : Math.max(ORB_MARGIN, distTop);
        const next = clampPos({ x: nx, y: ny });
        savePos(next);
        return next;
      });
      prevWinRef.current = { w: nextW, h: nextH };
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // ── Drag handlers ─────────────────────────────────────────────────────────
  const onMouseDown = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    // Docked in the top bar (Station): a click, never a drag.
    if (docked) return;
    draggingRef.current   = true;
    dragMovedRef.current  = false;
    dragStartRef.current  = { x: e.clientX, y: e.clientY };
    dragOffsetRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };

    const onMouseMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      if (Math.abs(ev.clientX - dragStartRef.current.x) + Math.abs(ev.clientY - dragStartRef.current.y) >= 4) {
        dragMovedRef.current = true;
      }
      setPos(clampPos({ x: ev.clientX - dragOffsetRef.current.dx, y: ev.clientY - dragOffsetRef.current.dy }));
    };

    const onMouseUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (dragMovedRef.current) {
        setPos((p) => { savePos(p); return p; });
        setSettleKey((k) => k + 1);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, [pos.x, pos.y, docked]);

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
    if (el) el.scrollTop = el.scrollHeight;
  }, [history.length, thinking]);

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
  };

  // ── Visual state ──────────────────────────────────────────────────────────
  const isPurple  = orbState === 'thinking' || thinking;
  const isHot     = orbState === 'listening';
  // The tour guide's voice makes the orb speak too.
  const isSpeaking = orbState === 'speaking' || guideSpeaking;
  const isRunning = orbState === 'running';

  /** The accent, darker: the orb's shaded side. */
  const ORB_DEEP = 'color-mix(in srgb, var(--acid) 60%, #000000)';

  const glowFilter = isHot
    ? 'drop-shadow(0 0 28px color-mix(in srgb, var(--acid) 95%, transparent))'
    : isPurple
      ? 'drop-shadow(0 0 26px rgba(180,140,240,0.85))'
      : isSpeaking
        ? 'drop-shadow(0 0 24px color-mix(in srgb, var(--acid) 70%, transparent))'
        : isRunning
          ? 'drop-shadow(0 0 22px rgba(107,78,168,0.75))'
          : 'drop-shadow(0 0 22px color-mix(in srgb, var(--acid) 45%, transparent))';

  const showRings   = isHot || isSpeaking;
  const showRunRing = isRunning;

  const orbButtonStyle: CSSProperties = {
    position: 'relative',
    width: 64,
    height: 64,
    border: 0,
    padding: 0,
    background: 'transparent',
    cursor: draggingRef.current ? 'grabbing' : 'pointer',
    display: 'block',
    filter: glowFilter,
    // Docked in the top bar: half size, still (no bob over the bar).
    ...(docked ? { transform: 'scale(0.5)' } : {}),
    pointerEvents: 'auto',
    animation: (open || activeFlowId || docked) ? 'none' : 'ai-float 6s ease-in-out infinite',
    transition: 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), filter 0.25s ease',
    willChange: 'filter, transform',
  };

  // Caption panel position — anchored relative to orb.
  // Where the orb is drawn: the tour's spot, the top-bar dock, or its own place.
  const at = tourAt ?? (docked ? dockAt! : pos);
  const captionAboveOrb = at.y > 120;
  // Open the panel / caption toward the room: right-aligned to the orb near
  // the right edge, below it near the top (they used to leave the window).
  const panelAlignRight = at.x + PANEL_W > window.innerWidth - ORB_MARGIN;
  const panelBelow = at.y < PANEL_H + 80;
  const captionAlignRight = at.x + CAPTION_W > window.innerWidth - ORB_MARGIN;

  // Commander launch handler — closes popup, runs sessionFromCommanderFlow with params.
  const onCommanderLaunch = useCallback((params: { label: string; tasks: string; startISO?: string }) => {
    setCommanderOpen(false);
    if (!runnerRef.current) return;
    // ScriptRunner.run accepts an optional params record on the second arg.
    runnerRef.current.run(
      sessionFromCommanderFlow,
      params as unknown as Record<string, string>,
    );
  }, []);

  return (
    <>
      {commanderOpen && (
        <Commander
          onClose={() => setCommanderOpen(false)}
          onLaunch={onCommanderLaunch}
        />
      )}
    <div
      key={settleKey}
      data-orb-root
      style={{
        position: 'fixed',
        left: at.x,
        top: at.y,
        // Above the top bar's drag strip when docked there: clicks reach it.
        WebkitAppRegion: 'no-drag',
        // Docked, only the small orb (and what it opens) takes clicks: its
        // full-size box would otherwise hang over the windows under the bar.
        pointerEvents: docked ? 'none' : undefined,
        // Above a tour's dimming, at its own place and size.
        zIndex: tourAt || tourActive ? Z.tour + 1 : Z.widget,
        fontFamily: 'var(--font-mono)',
        transform: tourAt ? 'scale(0.6)' : 'none',
        transition: tourGlide
          ? 'left 460ms cubic-bezier(0.22, 1, 0.36, 1), top 460ms cubic-bezier(0.22, 1, 0.36, 1), transform 460ms cubic-bezier(0.22, 1, 0.36, 1)'
          : 'none',
        animation: settleKey > 0 ? 'orb-drop-settle 0.5s cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
      } as CSSProperties}
    >
      {/* Voice caption — shown during flows */}
      {caption !== null && !open && !tourAt && !tourActive && (
        <div
          style={{
            position: 'absolute',
            ...(captionAlignRight ? { right: 0 } : { left: 0 }),
            [captionAboveOrb ? 'bottom' : 'top']: 76,
            width: CAPTION_W,
            background: isRunning
              ? 'rgba(14,13,11,0.96)'
              : 'rgba(14,13,11,0.94)',
            backdropFilter: 'blur(14px)',
            border: `1px solid ${isRunning ? 'rgba(107,78,168,0.4)' : 'color-mix(in srgb, var(--acid) 22%, transparent)'}`,
            borderRadius: 10,
            padding: '8px 12px',
            fontFamily: isRunning ? 'var(--font-mono)' : 'var(--font-sans)',
            fontSize: isRunning ? 11 : 12.5,
            color: isRunning ? 'var(--acid)' : '#d4cfc0',
            lineHeight: 1.5,
            pointerEvents: 'none',
            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
            animation: 'ai-panel-in 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <span style={{ color: isRunning ? 'var(--acid)' : 'var(--accent-on-dark)', marginRight: 6, opacity: 0.8 }}>
            <LineGlyph name={isRunning ? 'play' : 'diamond'} size={9} />
          </span>
          {caption}
        </div>
      )}

      {/* Chat panel */}
      {open && !tourAt && (
        <div
          data-testid="orb-chat-panel"
          style={{
            position: 'absolute',
            pointerEvents: 'auto',
            ...(panelAlignRight ? { right: 0 } : { left: 0 }),
            ...(panelBelow ? { top: 80 } : { bottom: 80 }),
            width: PANEL_W,
            maxHeight: PANEL_H,
            background: 'rgba(14, 13, 11, 0.94)',
            backdropFilter: 'blur(18px) saturate(140%)',
            border: '1px solid color-mix(in srgb, var(--acid) 22%, transparent)',
            borderRadius: 14,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: [
              '0 0 0 1px color-mix(in srgb, var(--acid) 8%, transparent)',
              '0 20px 60px rgba(0, 0, 0, 0.6)',
              '0 0 80px color-mix(in srgb, var(--acid) 15%, transparent)',
            ].join(', '),
            animation: 'ai-panel-in 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Panel header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              borderBottom: '1px solid color-mix(in srgb, var(--acid) 15%, transparent)',
              fontSize: 11,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: '#8a8270',
            }}
          >
            <span data-testid="orb-chat-title" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span style={{ color: 'var(--accent-on-dark)', marginRight: 8, textShadow: '0 0 8px var(--accent-on-dark)' }}>
                ◆
              </span>
              krnl0 · assistant
            </span>
            {history.length > 0 && (
              <button type="button" data-testid="orb-chat-menu" onClick={() => setShowMenu((v) => !v)} aria-pressed={showMenu} title="Tours and quick actions"
                style={{ flexShrink: 0, whiteSpace: 'nowrap', marginLeft: 'auto', marginRight: 6, height: 22, padding: '0 8px', borderRadius: 6, border: '1px solid color-mix(in srgb, var(--acid) 25%, transparent)', background: showMenu ? 'color-mix(in srgb, var(--acid) 12%, transparent)' : 'transparent', color: '#8a8270', fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>
                Tours
              </button>
            )}
            {history.length > 0 && (
              <button type="button" data-testid="orb-chat-new" onClick={newChat} title="Start a new conversation"
                style={{ flexShrink: 0, whiteSpace: 'nowrap', marginRight: 8, height: 22, padding: '0 8px', borderRadius: 6, border: '1px solid color-mix(in srgb, var(--acid) 25%, transparent)', background: 'transparent', color: '#8a8270', fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>
                New chat
              </button>
            )}
            <CloseButton tone="dark" testId="orb-chat-close" label="Close assistant" onClick={() => setOpen(false)} />
          </div>

          {/* History — scrollable */}
          <div
            ref={historyRef}
            data-testid="orb-chat-history"
            style={{
              flex: 1, overflowY: 'auto', padding: 14,
              display: 'flex', flexDirection: 'column', gap: 10,
              fontSize: 12.5, color: '#d4cfc0', minHeight: 80, maxHeight: 340,
              lineHeight: 1.5,
            }}
          >
            {/* Claude isn't ready: say so before anything is asked, with the way out. */}
            {(claudeState === 'not-installed' || claudeState === 'not-signed-in') && (
              <div data-testid="orb-claude-status" style={{ border: '1px solid rgba(238,132,102,0.45)', background: 'rgba(238,132,102,0.08)', borderRadius: 8, padding: '8px 10px', color: '#e8d9c6', fontSize: 12, lineHeight: 1.5 }}>
                {claudeState === 'not-installed'
                  ? <>Claude Code isn't installed, so I can't answer questions yet. Install it from <b>claude.com/claude-code</b>, then open me again.</>
                  : <>Claude Code isn't signed in, so I can't answer questions yet. Sign in once in the Terminal.</>}
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  {claudeState === 'not-signed-in' && (
                    <button type="button" data-testid="orb-claude-signin" onClick={() => { setOpen(false); void launchClaudeInTerminal(false); }}
                      style={{ height: 24, padding: '0 10px', borderRadius: 6, border: '1px solid color-mix(in srgb, var(--acid) 45%, transparent)', background: 'color-mix(in srgb, var(--acid) 12%, transparent)', color: '#d4cfc0', fontFamily: 'inherit', fontSize: 11.5, cursor: 'pointer' }}>
                      Sign in
                    </button>
                  )}
                  <button type="button" data-testid="orb-claude-recheck" onClick={() => { setClaudeState(null); void claudeStatus().then(setClaudeState); }}
                    style={{ height: 24, padding: '0 10px', borderRadius: 6, border: '1px solid color-mix(in srgb, var(--acid) 25%, transparent)', background: 'transparent', color: '#8a8270', fontFamily: 'inherit', fontSize: 11.5, cursor: 'pointer' }}>
                    Check again
                  </button>
                </div>
              </div>
            )}
            {/* The menu shows before the chat starts; during a chat "Tours" brings it back. */}
            {!thinking && (history.length === 0 || showMenu) && (
              <div style={{ color: '#8a8270' }}>
                <div style={{ marginBottom: 8 }}>how can i help?</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {/* Commander — opens the glass popup for custom sessions */}
                  <button
                    type="button"
                    onClick={() => { setOpen(false); setCommanderOpen(true); }}
                    style={{
                      textAlign: 'left',
                      background: 'linear-gradient(90deg, color-mix(in srgb, var(--acid) 18%, transparent) 0%, color-mix(in srgb, var(--acid) 6%, transparent) 60%, color-mix(in srgb, var(--acid) 10%, transparent) 100%)',
                      border: '1px solid color-mix(in srgb, var(--acid) 40%, transparent)',
                      color: 'var(--accent-on-dark)',
                      padding: '6px 8px',
                      borderRadius: 4,
                      fontFamily: 'inherit',
                      fontSize: 11.5,
                      cursor: 'pointer',
                      textShadow: '0 0 6px color-mix(in srgb, var(--acid) 35%, transparent)',
                      letterSpacing: '0.02em',
                      marginBottom: 4,
                    }}
                  >
                    <><LineGlyph name="chevron" size={10} /> commander · plan a session</>
                  </button>
                  {/* Claude Code in the board terminal, permission prompts off (#206).
                      Not in Easy: Easy has no terminal (D23). */}
                  {!easyMode && <button
                    type="button"
                    data-testid="orb-claude-bypass"
                    title="Opens the terminal and starts Claude Code with permission prompts off (claude --dangerously-skip-permissions)"
                    onClick={() => {
                      setOpen(false);
                      void launchClaudeInTerminal(true).then((r) => { if (!r.ok) emit('sys.error', `Claude Code: ${r.message}`, { severity: 'warn' }); });
                    }}
                    style={{
                      textAlign: 'left',
                      background: 'linear-gradient(90deg, rgba(217,119,87,0.24) 0%, rgba(217,119,87,0.08) 60%, rgba(217,119,87,0.14) 100%)',
                      border: '1px solid rgba(217, 119, 87, 0.65)',
                      color: '#e8916f',
                      padding: '6px 8px',
                      borderRadius: 4,
                      fontFamily: 'inherit',
                      fontSize: 11.5,
                      cursor: 'pointer',
                      letterSpacing: '0.02em',
                      marginBottom: 4,
                      // Claude orange glow — static (no animation, frame budget #197).
                      textShadow: '0 0 6px rgba(217,119,87,0.55)',
                      boxShadow: '0 0 10px rgba(217,119,87,0.35), inset 0 0 8px rgba(217,119,87,0.12)',
                    }}
                  >
                    <><LineGlyph name="chevron" size={10} /> claude code</>
                  </button>}
                  {/* Voice flows are hidden until proper voice tutorials exist — the
                      text Tutorials below replace them (maintainer, 2026-11-05). */}
                  {FLOWS.filter((f) => !HIDDEN_FLOW_IDS.has(f.id)).map((flow) => (
                    <button
                      key={flow.id}
                      type="button"
                      onClick={() => launchFlow(flow)}
                      style={{
                        textAlign: 'left',
                        background: 'color-mix(in srgb, var(--acid) 6%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--acid) 15%, transparent)',
                        color: '#d4cfc0',
                        padding: '5px 8px',
                        borderRadius: 4,
                        fontFamily: 'inherit',
                        fontSize: 11.5,
                        cursor: 'pointer',
                      }}
                    >
                      {`› ${flow.label}`}
                    </button>
                  ))}
                  {/* Guided tours — one short text tutorial per part of the app. */}
                  <div style={{ marginTop: 8, fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#8a8270' }}>Tutorials</div>
                  {/* engagement.md F12 — the whole loop, first. */}
                  <button
                    type="button"
                    data-testid="orb-tour-first-day"
                    onClick={() => { setOpen(false); startTour('first-day'); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', width: '100%', boxSizing: 'border-box',
                      background: 'color-mix(in srgb, var(--acid) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--acid) 40%, transparent)', color: '#d4cfc0',
                      padding: '8px 10px', borderRadius: 8, fontFamily: 'inherit', cursor: 'pointer',
                    }}
                  >
                    <span aria-hidden style={{ width: 26, height: 26, borderRadius: '50%', background: 'var(--accent-on-dark)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="#0e1012"><path d="M8 5v14l11-7z" /></svg>
                    </span>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                      <span style={{ fontSize: 12, fontWeight: 700 }}>Start here · Your first day</span>
                      <span style={{ fontSize: 11, color: '#8a8270' }}>plan one real thing and do it · 4 min</span>
                    </span>
                  </button>
                  <div data-testid="orb-tours" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4 }}>
                    {toursIn(easyMode ? 'easy' : 'advanced').filter((t) => t.id !== 'first-day').map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        data-testid={`orb-tour-${t.id}`}
                        title={t.summary}
                        onClick={() => { setOpen(false); startTour(t.id); }}
                        style={{
                          textAlign: 'left', background: 'transparent', border: '1px solid color-mix(in srgb, var(--acid) 15%, transparent)', color: '#d4cfc0',
                          padding: '5px 8px', borderRadius: 4, fontFamily: 'inherit', fontSize: 11, cursor: 'pointer',
                          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        }}
                      >
                        {tourTitleOn(t.title, useBoardStore.getState().board).split(' — ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {history.map((m, i) => (m.role === 'ai' && !m.text && !m.tools?.length ? null : (
              <div key={i} data-testid={m.role === 'ai' ? 'orb-chat-answer' : 'orb-chat-question'} style={{ color: m.role === 'user' ? '#8a8270' : m.error ? '#ee8466' : '#d4cfc0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                <span style={{ color: m.role === 'user' ? '#8a8270' : m.error ? '#ee8466' : 'var(--accent-on-dark)', marginRight: 4 }}>
                  {m.role === 'user' ? '›' : '◆'}
                </span>
                {m.text.replace(/\*\*(.+?)\*\*/g, '$1')}
                {/* What it did on the board (the krnl commands it ran), quietly. */}
                {m.tools && m.tools.length > 0 && (
                  <div data-testid="orb-chat-tools" style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, color: '#8a8270', fontFamily: 'var(--font-mono)' }}>
                    {m.tools.map((t, j) => <span key={j} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>· {t}</span>)}
                  </div>
                )}
              </div>
            )))}
            {thinking && !(history.length && history[history.length - 1]!.role === 'ai' && history[history.length - 1]!.text) && (
              <div data-testid="orb-chat-thinking">
                <span style={{ color: 'var(--accent-on-dark)', marginRight: 6 }}>◆</span>
                <span style={{ display: 'inline-flex', gap: 3, marginLeft: 4 }}>
                  {[0, 1, 2].map((j) => (
                    <span
                      key={j}
                      style={{
                        width: 5, height: 5, borderRadius: '50%',
                        display: 'inline-block',
                        background: 'var(--accent-on-dark)', boxShadow: '0 0 6px var(--accent-on-dark)',
                        animation: 'ai-dot 1.2s ease-in-out infinite',
                        animationDelay: `${j * 0.15}s`,
                      }}
                    />
                  ))}
                </span>
              </div>
            )}
          </div>

          {/* Input form */}
          <form
            onSubmit={onSubmit}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '10px 12px',
              borderTop: '1px solid color-mix(in srgb, var(--acid) 15%, transparent)',
              background: 'rgba(0, 0, 0, 0.2)',
            }}
          >
            <span style={{ color: 'var(--accent-on-dark)', fontWeight: 700 }}><LineGlyph name="chevron" /></span>
            <input
              ref={inputRef}
              data-testid="orb-chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={thinking ? 'thinking…' : 'ask anything'}
              disabled={thinking}
              autoComplete="off"
              spellCheck={false}
              style={{
                flex: 1, background: 'transparent', border: 0, outline: 0,
                color: '#d4cfc0', fontFamily: 'inherit', fontSize: 12.5, padding: '4px 0',
              }}
            />
            {thinking && (
              <button type="button" data-testid="orb-chat-stop" onClick={stopAsking}
                style={{ height: 24, padding: '0 10px', borderRadius: 6, border: '1px solid color-mix(in srgb, var(--acid) 35%, transparent)', background: 'transparent', color: '#d4cfc0', fontFamily: 'inherit', fontSize: 11.5, cursor: 'pointer' }}>
                Stop
              </button>
            )}
          </form>
        </div>
      )}

      {/* Orb button */}
      <button
        type="button"
        data-testid="orb-button"
        aria-label={`AI assistant — ${orbState}. Click to ${open ? 'close' : 'open'} chat.`}
        aria-live="polite"
        onMouseDown={onMouseDown}
        onClick={onOrbClick}
        style={orbButtonStyle}
      >
        {/* canvas-smoothness F8: the swirl turns as its own HTML layer between the
            ball and its highlight. A turning <g> inside the SVG repainted the
            Orb (and re-layered the whole page) on every frame. */}
        <span style={{ position: 'relative', display: 'block', width: 64, height: 64 }}>
        <svg viewBox="0 0 80 80" width="64" height="64" style={{ display: 'block' }}>
          <defs>
            {/* #316 — the whole orb follows the accent (only its middle did, so a
                pink accent drew a pink-and-green orb). Running keeps its violet. */}
            <radialGradient id="orbGrad" cx="35%" cy="35%" r="70%">
              <stop offset="0%"   style={{ stopColor: isRunning ? '#ece6ff' : 'color-mix(in srgb, var(--acid) 30%, #ffffff)' }} stopOpacity="1" />
              <stop offset="35%"  style={{ stopColor: isRunning ? '#b4a0ff' : 'var(--acid)' }} stopOpacity="0.95" />
              <stop offset="70%"  style={{ stopColor: isRunning ? '#6b4ea8' : ORB_DEEP }} stopOpacity="0.9" />
              <stop offset="100%" style={{ stopColor: isRunning ? '#1a1030' : 'color-mix(in srgb, var(--acid) 16%, #000000)' }} stopOpacity="1" />
            </radialGradient>
            <radialGradient id="orbHi" cx="32%" cy="28%" r="22%">
              <stop offset="0%"   stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </radialGradient>
            <filter id="orbBlur" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="0.4" />
            </filter>
          </defs>
          <circle cx="40" cy="40" r="38" fill="url(#orbGrad)" opacity="0.18" />
          <circle cx="40" cy="40" r="32" fill="url(#orbGrad)" opacity="0.35" />
          <circle cx="40" cy="40" r="26" fill="url(#orbGrad)" filter="url(#orbBlur)" />
        </svg>
        <span aria-hidden style={{ position: 'absolute', inset: 0, display: 'block', willChange: 'transform', animation: isPurple
                ? 'ai-swirl 1.8s linear infinite'
                : isSpeaking
                  ? 'ai-swirl 3s linear infinite'
                  : isRunning
                    ? 'ai-swirl 2.5s linear infinite'
                    : 'ai-swirl 8s linear infinite' }}>
          <svg viewBox="0 0 80 80" width="64" height="64" style={{ display: 'block' }}>
            <ellipse cx="40" cy="36" rx="22" ry="7"
              style={{ fill: isRunning ? '#b4a0ff' : 'var(--acid)' }} opacity="0.35" />
            <ellipse cx="40" cy="44" rx="18" ry="5"
              style={{ fill: isRunning ? '#6b4ea8' : ORB_DEEP }} opacity="0.4" />
          </svg>
        </span>
        <svg viewBox="0 0 80 80" width="64" height="64" aria-hidden style={{ position: 'absolute', inset: 0, display: 'block' }}>
          <ellipse cx="32" cy="30" rx="9" ry="6" fill="url(#orbHi)" />
          <circle cx="29" cy="27" r="2" fill="#ffffff" opacity="0.9" />
        </svg>
        </span>

        {/* Pulse rings — listening + speaking */}
        {showRings && (
          <>
            {[0, 0.5, 1].map((delay, idx) => (
              <span
                key={idx}
                style={{
                  position: 'absolute', inset: 8, borderRadius: '50%',
                  border: '1.5px solid color-mix(in srgb, var(--acid) 50%, transparent)',
                  pointerEvents: 'none',
                  animation: 'ai-ring 1.6s ease-out infinite',
                  animationDelay: `${delay}s`,
                }}
              />
            ))}
          </>
        )}

        {/* Running ring — plum during command execution */}
        {showRunRing && (
          <span
            style={{
              position: 'absolute', inset: 4, borderRadius: '50%',
              border: '1.5px solid rgba(180, 140, 240, 0.55)',
              pointerEvents: 'none',
              animation: 'ai-ring 2.2s ease-out infinite',
            }}
          />
        )}
      </button>
    </div>
    </>
  );
}
