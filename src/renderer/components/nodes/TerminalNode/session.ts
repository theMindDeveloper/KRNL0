// TerminalNode session logic — extracted for unit-testability.
// All side-effects (pty calls, terminal writes) are injected via deps.
// MOTD is now emitted by main via pty:data before the shell prompt renders (T1).

import { safeFit, type GuardedFitSurface } from './fitGuard';

/** Minimal Terminal surface needed by startTerminalSession. */
export interface TermSurface {
  cols: number;
  rows: number;
  write(data: string): void;
  onData(handler: (data: string) => void): { dispose(): void };
  focus(): void;
  // Optional — only the real xterm Terminal exposes these. Tests can omit.
  attachCustomKeyEventHandler?(handler: (event: KeyboardEvent) => boolean): void;
  getSelection?(): string;
  clearSelection?(): void;
  scrollToTop?(): void;
  /** xterm's paste: normalises line endings and wraps the text in bracketed-
   *  paste markers when the shell asked for them, then emits it via onData. */
  paste?(text: string): void;
  /** Shell integration (owner, 2026-12-10): the prompt reports its folder (OSC 7). */
  parser?: { registerOscHandler(ident: number, cb: (data: string) => boolean): { dispose(): void } };
  onTitleChange?(handler: (title: string) => void): { dispose(): void };
}

/** What the header shows about the shell: its folder, whether something runs, the title a program set. */
export interface TermMeta { cwd: string | null; busy: boolean; title: string }

/** The folder an OSC 7 report names (file://host/C:/Users/x → C:/Users/x), decoded. */
export function cwdFromOsc7(data: string): string | null {
  const m = /^file:\/\/[^/]*(\/.*)$/.exec(data.trim());
  if (!m || !m[1]) return null;
  let path = m[1];
  try { path = decodeURIComponent(path); } catch { /* keep raw */ }
  // Windows: /C:/Users → C:/Users
  if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1);
  return path;
}

/** The last folder of a path, for the header ("C:/Users/momo/krnl0" → "krnl0", "/" stays "/"). */
export function folderName(path: string | null): string {
  if (!path) return '';
  const parts = path.replace(/[\\/]+$/, '').split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/** Minimal FitAddon surface (proposeDimensions lets fits be guarded, #200). */
export type FitSurface = GuardedFitSurface;

/** The krnl preload bridge surface (subset used by the terminal). */
export interface KrnlBridge {
  ptyCreate(cols: number, rows: number, shell?: string): Promise<{ sessionId: string; motd: string; cwd?: string }>;
  ptyWrite(sessionId: string, data: string): void | Promise<void>;
  ptyResize(sessionId: string, cols: number, rows: number): void | Promise<void>;
  ptyKill(sessionId: string): void | Promise<void>;
  onPtyData(sessionId: string, callback: (data: string) => void): () => void;
  onPtyExit(sessionId: string, callback: () => void): () => void;
  // Optional in tests — only the production bridge implements clipboard.
  clipboardReadText?(): Promise<string>;
  clipboardWriteText?(text: string): Promise<void>;
}

export interface SessionDeps {
  term: TermSurface;
  fit: FitSurface;
  krnl: KrnlBridge | undefined;
  onCommand: (command: string, args?: Record<string, unknown>) => void;
  /** Set to the created session ID; callers may read this ref for resize.
   *  `size` is what the PTY was spawned at, so callers skip a no-op resize. */
  setSessionId: (id: string | null, size?: { cols: number; rows: number }) => void;
  /** Returns true if the session has been cancelled (unmounted). */
  isCancelled: () => boolean;
  /** The terminal's saved shell, read at every (re)start; 'default' = OS default. */
  shell?: () => string | undefined;
  /** The header's live facts about the shell (folder, busy, title). */
  onMeta?: (meta: TermMeta) => void;
  /** Receives "start a new shell now" (ending the current one first), for the menu and the ended card. */
  setRestart?: (restart: () => void) => void;
}

/**
 * Performs the one-time terminal session setup: fit, write boot lines, create pty,
 * wire data/exit handlers, wire input→ptyWrite, focus.
 *
 * Returns a cleanup function that kills the pty and removes listeners.
 * Call this inside a rAF tick after the container has real dimensions.
 */
export async function startTerminalSession(deps: SessionDeps): Promise<() => void> {
  const { term, fit, krnl, onCommand, setSessionId, isCancelled } = deps;

  if (isCancelled()) return () => undefined;

  // Defer fit + size capture until the next animation frame so the container
  // has real dimensions. Without this, term.cols/rows default to 80×24 even
  // when the actual viewport is ~50×14, and main generates a 9-row MOTD that
  // immediately scrolls into scrollback once the shell prompt arrives.
  // Guarded (#200): a container still a few pixels wide mid-layout would fit
  // to 2 columns and the shell would draw its prompt two characters a line.
  const fitOk = safeFit(fit, term);

  // Use measured size when fit succeeded; otherwise use a small default that
  // forces renderMotd into its compact one-line form (T5).
  const cols = fitOk ? term.cols : 40;
  const rows = fitOk ? term.rows : 12;

  if (!krnl) return () => undefined;

  // F4: pty:create — returns sessionId (motd is also returned for legacy
  // callers but NOT written to xterm here). The banner now lives in React
  // (MotdBanner.tsx) above the xterm body, because PowerShell + PSReadLine
  // emit screen-clearing escape sequences during init that wipe any
  // pre-written banner. The React banner is outside the shell's reach.
  //
  // The shell lives in a slot that can be refilled: when it exits (`exit`,
  // a crash) or fails to start, the terminal says so and Enter starts a new
  // one — the node never turns into a dead black box.
  let sid: string | null = null;
  let stopShell = (): void => undefined;

  // Shell integration: the prompt reports its folder with OSC 7 (bin/krnl-init.ps1).
  // A prompt means nothing runs; Enter at a prompt means something does. Only
  // shells that report a prompt can say "busy", so the others never get stuck on it.
  const meta: TermMeta = { cwd: null, busy: false, title: '' };
  let marks = false;
  const emit = (): void => deps.onMeta?.({ ...meta });
  term.parser?.registerOscHandler(7, (data) => {
    marks = true;
    const cwd = cwdFromOsc7(data);
    if (cwd) meta.cwd = cwd;
    meta.busy = false;
    emit();
    return true;
  });
  term.onTitleChange?.((title) => { meta.title = title; emit(); });
  let finished = false;
  let starting = false;

  const spawn = async (spawnCols: number, spawnRows: number): Promise<void> => {
    starting = true;
    let created: { sessionId: string; cwd?: string };
    try {
      const shell = deps.shell?.();
      created = shell && shell !== 'default'
        ? await krnl.ptyCreate(spawnCols, spawnRows, shell)
        : await krnl.ptyCreate(spawnCols, spawnRows);
    } catch (err) {
      starting = false;
      const msg = err instanceof Error ? err.message : String(err);
      term.write(`\r\n\x1b[31mThe shell could not start: ${msg.replace(/\n/g, '\r\n')}\x1b[0m\r\nPress Enter to try again.\r\n`);
      return;
    }
    starting = false;
    const id = created.sessionId;
    if (created.cwd && !meta.cwd) { meta.cwd = created.cwd; emit(); }
    if (isCancelled() || finished) {
      krnl.ptyKill(id);
      return;
    }
    sid = id;
    setSessionId(id, { cols: spawnCols, rows: spawnRows });
    onCommand('term.sessionStart', { sessionId: id });

    // F5b: pty:data → xterm.write
    const cleanupData = krnl.onPtyData(id, (data) => {
      term.write(data);
    });
    let cleanupExit = (): void => undefined;
    cleanupExit = krnl.onPtyExit(id, () => {
      cleanupData();
      cleanupExit();
      if (sid === id) { sid = null; setSessionId(null); }
      meta.busy = false; meta.title = ''; emit();
      stopShell = () => undefined;
      term.write('\r\n\x1b[2m[Process exited] Press Enter to start a new shell.\x1b[0m\r\n');
      onCommand('term.sessionEnd', { sessionId: id });
    });
    stopShell = () => {
      krnl.ptyKill(id);
      cleanupData();
      cleanupExit();
    };
  };

  await spawn(cols, rows);
  void fitOk; // kept for future diagnostic logging
  if (isCancelled()) {
    stopShell();
    return () => undefined;
  }

  // Custom key handling — must use attachCustomKeyEventHandler (not a
  // bubble-phase React onKeyDown) because xterm processes keydown internally
  // before bubbling, and would otherwise transmit the raw control bytes
  // (^C, ^V) to the PTY before we get a chance to suppress them.
  //
  // Ctrl+C:  selection → copy. No selection → send 0x03 (SIGINT/ETX).
  // Ctrl+V / Ctrl+Shift+V: read clipboard, write to PTY (bracketed paste
  //   awareness is left to the shell).
  term.attachCustomKeyEventHandler?.((event) => {
    if (event.type !== 'keydown') return true;
    const mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey) return true;

    const k = event.key;

    // Ctrl+Shift+L toggles Station / Canvas (the layout menu, LayoutMenu); not a ^L for the shell.
    if (event.shiftKey && (k === 'l' || k === 'L')) return false;

    if (!event.shiftKey && (k === 'c' || k === 'C')) {
      const sel = term.getSelection?.() ?? '';
      if (sel) {
        void krnl.clipboardWriteText?.(sel);
        term.clearSelection?.();
        return false;
      }
      // Cmd+C (macOS) only ever copies; Ctrl+C without a selection interrupts.
      if (sid && event.ctrlKey) void krnl.ptyWrite(sid, '\x03');
      return false;
    }

    if (k === 'v' || k === 'V') {
      // Prevent xterm from emitting ^V (0x16) to the pty, then paste.
      // Returning false only stops xterm; preventDefault also stops the
      // browser's own paste on xterm's textarea, which would paste a second
      // time through xterm's paste listener.
      event.preventDefault?.();
      void (async () => {
        const text = await krnl.clipboardReadText?.();
        if (!text || !sid) return;
        // Through xterm's paste, so a multi-line paste reaches the shell as
        // one paste (bracketed) instead of running each line as typed.
        if (term.paste) term.paste(text);
        else void krnl.ptyWrite(sid, text);
      })();
      return false;
    }

    return true;
  });

  // F5: xterm input → pty:write.
  // Pass keystrokes through unchanged. Backspace = 0x7f (DEL), which is the
  // POSIX/PowerShell convention. cmd.exe wants 0x08; users on cmd.exe must
  // set KRNL0_SHELL explicitly and accept this trade-off (issue #72).
  // With no shell (exited / failed to start), Enter starts a new one.
  const { dispose: disposeOnData } = term.onData((data) => {
    if (sid) {
      krnl.ptyWrite(sid, data);
      if (marks && !meta.busy && data.includes('\r')) { meta.busy = true; emit(); }
      return;
    }
    if (!starting && data.includes('\r')) {
      const ok = safeFit(fit, term); // too small → keep the last size
      void spawn(ok ? term.cols : cols, ok ? term.rows : rows);
    }
  });

  // Menu "New shell" and the ended card's "Start again": end the current shell, start a fresh one.
  deps.setRestart?.(() => {
    if (starting) return;
    if (sid) {
      const old = sid;
      stopShell();
      stopShell = () => undefined;
      sid = null;
      setSessionId(null);
      onCommand('term.sessionEnd', { sessionId: old });
    }
    meta.busy = false; meta.title = ''; emit();
    term.write('\x1bc');
    const ok = safeFit(fit, term);
    void spawn(ok ? term.cols : cols, ok ? term.rows : rows);
  });

  // Focus immediately so the user can type
  term.focus();

  let cleaned = false;
  return () => {
    if (cleaned) return;
    cleaned = true;
    finished = true;
    // F4b: pty:kill on unmount
    stopShell();
    disposeOnData();
    setSessionId(null);
  };
}
