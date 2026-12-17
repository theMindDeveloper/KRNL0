/**
 * App.tsx — root component.
 *
 * ReactFlowProvider wraps the entire tree so TopBar (fitView), StatusBar
 * (getViewport), and CanvasFlow (ReactFlow) all share one RF instance.
 *
 * Theme bootstrap: reads localStorage['krnl0-theme'] SYNCHRONOUSLY here at
 * module-scope so the correct data-theme attribute is on <html> before React's
 * first paint — satisfying NF4 / Gherkin F6b.
 */

import { CANVAS_FIT_PADDING } from './components/Canvas/fitPadding';
import { useEffect, useRef, useState, Component, type ReactNode } from 'react';
import { ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { CanvasFlow as Canvas } from './components/Canvas/CanvasFlow';
import { StationLayout } from './components/Station/StationLayout';
import { useStationViewportGate } from './components/Station/useStationViewportGate';
import { Orb } from './components/Orb';
import { IS_WEB } from './platform';
import { MobileShell } from './components/Mobile/MobileShell';
import { useFormFactor } from './components/Mobile/useFormFactor';
import { AmbientRadio } from './components/AmbientRadio';
import { TopBar } from './components/TopBar';
import { StatusBar } from './components/StatusBar';
import { useBoardStore } from './store/boardStore';
import { useBoardChannel } from './store/useBoardChannel';
import { RadialChooserHost } from './components/ui/RadialChooser';
import { LogTimeHost, RetagPickerHost } from './components/ui/SpanEditor';
import { TourHost } from './components/Tour/TourHost';
import { DayMoments } from './components/DayMoments';
import { PlanGuide } from './components/PlanGuide';
import { useCliDispatch } from './store/useCliDispatch';
import { installTimeLogWriter } from './store/timeLog';
import { installHealthAutoSync } from './store/healthAutoSync';
import { installHealthLive } from './store/healthLive';
import { warmHealth } from './components/nodes/HealthNode/useHealthData';
import { UndoNoticeBar } from './components/ui/UndoNoticeBar';
import { UpdateNoticeBar } from './components/ui/UpdateNoticeBar';
import { useUpdateBridge } from './store/updateStore';
import { usePocketBridge } from './pocket/usePocketBridge';
import { LaunchHost } from './components/Launch/LaunchHost';
import { runLaunchFlow, useLaunchBridge, useLaunchStore, useMilestoneWatcher } from './launch/launchStore';
import { hideSplashAfterPaint, removeNow, splashBoard } from './splash';

// ── Theme bootstrap (runs synchronously at module import, before first render) ─
// This is the only code path that satisfies "before first paint" for F6b.
(function bootstrapTheme() {
  try {
    const stored = localStorage.getItem('krnl0-theme');
    const theme = stored === 'light' || stored === 'dark' ? stored : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
  } catch {
    // localStorage unavailable (test environment without jsdom, etc.)
  }
})();

// ── Error boundary — catches render crashes and shows a recoverable message ──
interface EBState { error: Error | null }
class ErrorBoundary extends Component<{ children: ReactNode }, EBState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error): EBState {
    return { error };
  }
  handleReset = () => {
    this.setState({ error: null });
    window.location.reload();
  };
  render() {
    if (this.state.error) {
      return (
        <div style={{
          width: '100vw', height: '100vh', display: 'flex',
          flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          background: 'var(--paper)', color: 'var(--ink)',
          fontFamily: 'var(--font-mono)', gap: 16, padding: 32,
        }}>
          <span style={{ color: 'var(--rust)', fontSize: 13, letterSpacing: '0.06em' }}>
            ■ KRNL0 — RENDER ERROR
          </span>
          <pre style={{
            fontSize: 11, color: 'var(--ink-3)', maxWidth: 600,
            whiteSpace: 'pre-wrap', wordBreak: 'break-word',
          }}>
            {this.state.error.message}
          </pre>
          <button
            type="button"
            onClick={this.handleReset}
            style={{
              background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)', border: 'none',
              borderRadius: 'var(--radius)', padding: '8px 20px',
              fontFamily: 'var(--font-mono)', fontSize: 11, cursor: 'pointer',
              letterSpacing: '0.04em', textTransform: 'uppercase',
            }}
          >
            RELOAD
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ── AppInner — mounts inside ReactFlowProvider so useStationViewportGate ──
// can safely read boardStore after board is loaded.
function AppInner() {
  const { effectiveMode, isFallingBack } = useStationViewportGate();
  // Web on a phone or an iPad: the mobile shell (Decision 51). Desktop app: always the Station / Canvas.
  const formFactor = useFormFactor();
  const { fitView } = useReactFlow();

  // Centre the viewport on the mother row whenever the layout mode changes,
  // and on first mount once nodes exist. RF remounts on toggle (ADR § 9.3
  // strategy A), so this fires after the new tree's RF instance is ready.
  // Delay one rAF + a short tick so the new RF wrapper has measured its
  // container before fitView reads its dimensions.
  const lastModeRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastModeRef.current === effectiveMode) return;
    lastModeRef.current = effectiveMode;
    const id = window.setTimeout(() => {
      try {
        // maxZoom: 1 keeps fitView from over-zooming when the visible set is
        // small (e.g. a single task node). Matches seedBoard's default zoom.
        // In Free mode, start where reading starts: the first four windows
        // from the left at a readable size (all six side by side fit at ~34%,
        // where no text can be read — new-user review). FIT and the minimap
        // still show everything.
        const first = effectiveMode === 'canvas'
          ? (useBoardStore.getState().board?.nodes ?? [])
              .filter((n) => (n as { isMother?: boolean }).isMother === true)
              .sort((x, y) => x.position.x - y.position.x)
              .slice(0, 4)
              .map((n) => ({ id: n.id }))
          : [];
        fitView({ padding: CANVAS_FIT_PADDING, duration: 400, maxZoom: 1, ...(first.length === 4 ? { nodes: first } : {}) });
      } catch {
        /* RF not ready yet — skipped */
      }
    }, 120);
    return () => window.clearTimeout(id);
  }, [effectiveMode, fitView]);

  // Launch experience: the canvas is on screen — finish the splash, then the
  // patch notice / What's new / Welcome back (launch-experience.md F3, F5).
  useMilestoneWatcher();
  useEffect(() => {
    let cancelPaint: (() => void) | null = null;
    let unsubBoard: (() => void) | null = null;
    let unsubInfo: (() => void) | null = null;
    // A switch to another board is not a start: no What's new, no Welcome back.
    const startFlow = (): void => { if (!window.__krnlBoardSwitch) window.setTimeout(runLaunchFlow, 500); };
    const onBoard = (): void => {
      // Two frames: the canvas has painted the board before the splash fades.
      // A window still hidden behind the splash gets no frames: hideSplashAfterPaint falls back to a timer.
      cancelPaint = hideSplashAfterPaint();
      if (useLaunchStore.getState().info) startFlow();
      else unsubInfo = useLaunchStore.subscribe((st) => { if (st.info) { unsubInfo?.(); unsubInfo = null; startFlow(); } });
    };
    if (useBoardStore.getState().board) onBoard();
    else unsubBoard = useBoardStore.subscribe((st) => { if (st.board) { unsubBoard?.(); unsubBoard = null; onBoard(); } });
    // Never leave the splash up if the board somehow never arrives.
    const failsafe = window.setTimeout(removeNow, 15_000);
    return () => { cancelPaint?.(); unsubBoard?.(); unsubInfo?.(); window.clearTimeout(failsafe); };
  }, []);

  if (formFactor !== 'desktop') {
    return (
      <>
        <MobileShell ff={formFactor} />
        <RadialChooserHost />
        <LogTimeHost />
        <RetagPickerHost />
        <DayMoments />
        <UndoNoticeBar />
        <LaunchHost />
      </>
    );
  }

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
      }}
    >
      <TopBar floating={effectiveMode === 'canvas'} />
      <div style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
        {/* ADR 0008 § 9.3 strategy A — one remount on toggle, same provider. */}
        {effectiveMode === 'station' ? <StationLayout /> : <Canvas />}
        {/* Orb (AI bubble) is available in both modes — tutorials and chat
            work the same. ScriptRunner gates camera moves so station mode
            doesn't yank the embedded canvas around. */}
        {!IS_WEB && <Orb />}
        <AmbientRadio />
      </div>
      <StatusBar fallbackNotice={isFallingBack} />
      <RadialChooserHost />
      <LogTimeHost />
      <RetagPickerHost />
      <TourHost />
      <DayMoments />
      <PlanGuide />
      <UndoNoticeBar />
      {!IS_WEB && <UpdateNoticeBar />}
      <LaunchHost />
    </div>
  );
}

// Shown when board.json exists but can't be read (locked by antivirus / a
// sync client, or unreadable and impossible to back up). Main refuses to hand
// back a seed in that case, so nothing is overwritten while this is up.
function BoardLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" data-testid="board-load-error" style={{
      width: '100vw', height: '100vh', display: 'flex',
      flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      background: 'var(--paper)', color: 'var(--ink)',
      fontFamily: 'var(--font-mono)', gap: 14, padding: 32, textAlign: 'center',
    }}>
      <span style={{ color: 'var(--rust)', fontSize: 13, letterSpacing: '0.06em' }}>
        ■ KRNL0 — BOARD NOT LOADED
      </span>
      <span style={{ fontSize: 12, color: 'var(--ink-2)', maxWidth: 520, lineHeight: 1.5 }}>
        Your board file couldn&apos;t be read, so nothing was changed. Close any program that may be
        holding it (a sync client or antivirus scan), then try again.
      </span>
      <pre style={{ fontSize: 11, color: 'var(--ink-3)', maxWidth: 600, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
        {message}
      </pre>
      <button
        type="button"
        onClick={onRetry}
        style={{
          background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)', border: 'none',
          borderRadius: 'var(--radius)', padding: '8px 20px',
          fontFamily: 'var(--font-mono)', fontSize: 11, cursor: 'pointer',
          letterSpacing: '0.04em', textTransform: 'uppercase',
        }}
      >
        TRY AGAIN
      </button>
    </div>
  );
}

export function App() {
  const setBoard = useBoardStore((s) => s.setBoard);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useBoardChannel();
  useCliDispatch();
  useUpdateBridge();
  // Decision 38 — version, backup and time away, for the splash and What's new.
  useLaunchBridge();
  // Decision 37 — keep the floating pocket timer in step with the Pomo node.
  usePocketBridge();
  // Decision 35 — log every board change of this window to the time log.
  useEffect(() => installTimeLogWriter(), []);
  // health-biometrics F57: a session starting or ending asks the main process for a Google Health sync
  useEffect(() => installHealthAutoSync(), []);
  // health-biometrics F63-F69: live heart rate over Bluetooth while a session runs
  useEffect(() => installHealthLive(), []);
  // The Health window's first answer, got while nothing else happens, so it opens at once.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const health = useBoardStore.getState().board?.nodes.find((n) => n.kind === 'health' && n.isMother);
      if (!health) return;
      const warm = (): void => warmHealth((health.state as { rangeDays?: number } | undefined)?.rangeDays ?? 30);
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(warm, { timeout: 8000 }); else warm();
    }, 4000);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    // window.krnl?.boardLoad() returns undefined when krnl bridge is absent;
    // the extra ?. on .then() prevents "Cannot read properties of undefined"
    // from crashing the tree when running outside Electron or before preload fires.
    window.krnl?.boardLoad()?.then((data) => {
      setLoadError(null);
      if (data) {
        const board = data as Parameters<typeof setBoard>[0];
        splashBoard({
          mothers: board.nodes.filter((n) => n.isMother).length,
          nodes: board.nodes.length,
          wires: board.edges.length,
        });
        setBoard(board);
      }
    }).catch((err: unknown) => {
      console.error('[krnl] boardLoad failed:', err);
      // Electron prefixes IPC rejections with "Error invoking remote method …".
      const msg = err instanceof Error ? err.message : String(err);
      setLoadError(msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
      removeNow();
    });
  }, [setBoard, attempt]);

  if (loadError !== null) {
    return <BoardLoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} />;
  }

  return (
    <ErrorBoundary>
      <ReactFlowProvider>
        <AppInner />
      </ReactFlowProvider>
    </ErrorBoundary>
  );
}
