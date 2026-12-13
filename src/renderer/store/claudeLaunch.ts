// Start Claude Code in the board's terminal (issue #206).
//
// One entry point for the Orb quick action and `krnl term claude [--bypass]`:
// bring the terminal into view (Station: show its panel; Canvas: centre it),
// wait for its shell session, then type the command into it.

import { getLiveTerminal } from '../components/nodes/TerminalNode/liveTerminals';
import { revealWindow, type RevealResult } from './revealWindow';

export const CLAUDE_COMMAND = 'claude';
export const CLAUDE_BYPASS_FLAG = '--dangerously-skip-permissions';

export function claudeCommandLine(bypass: boolean): string {
  return bypass ? `${CLAUDE_COMMAND} ${CLAUDE_BYPASS_FLAG}` : CLAUDE_COMMAND;
}

export interface LaunchResult { ok: boolean; message: string }

interface LaunchDeps {
  /** Writes to a PTY session; defaults to the preload bridge. */
  write?: (sessionId: string, data: string) => Promise<void>;
  /** How long to wait for the terminal's shell to start. */
  timeoutMs?: number;
  /** Poll step while waiting for the session. */
  stepMs?: number;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Make the terminal visible the way its toggle does (Station: put it back in
 * the layout; Free: show it and centre it once drawn), or say why it can't be
 * shown. Never moves the camera to a hidden window (revealWindow.ts).
 */
export function showTerminal(): RevealResult {
  return revealWindow('term', 'Terminal');
}

/** The terminal's id once it is shown, or null when it can't be. */
export function revealTerminal(): string | null {
  const r = showTerminal();
  return r.ok ? r.id : null;
}

export async function launchClaudeInTerminal(bypass: boolean, deps: LaunchDeps = {}): Promise<LaunchResult> {
  return typeInTerminal(claudeCommandLine(bypass), deps);
}

/**
 * Type one command line into the board's Terminal and run it (the assistant's
 * setup uses it for Claude Code's official installer). The person sees it run;
 * anything it asks (a login, a password) is answered there, never by the app.
 */
export async function typeInTerminal(line: string, deps: LaunchDeps = {}): Promise<LaunchResult> {
  const shown = showTerminal();
  if (!shown.ok) return { ok: false, message: shown.message };
  const termId = shown.id;
  const bridge = window.krnl;
  const write = deps.write ?? (bridge ? (id: string, data: string) => bridge.ptyWrite(id, data) : null);
  if (!write) return { ok: false, message: 'No terminal bridge (browser preview)' };
  const timeoutMs = deps.timeoutMs ?? 6000;
  const stepMs = deps.stepMs ?? 100;

  // The panel mounts and the shell spawns asynchronously after reveal.
  let sessionId: string | null = null;
  for (let waited = 0; waited <= timeoutMs; waited += stepMs) {
    sessionId = getLiveTerminal(termId)?.sessionId ?? null;
    if (sessionId) break;
    await sleep(stepMs);
  }
  if (!sessionId) return { ok: false, message: 'The terminal shell did not start in time' };

  await write(sessionId, `${line}\r`);
  getLiveTerminal(termId)?.term.focus();
  return { ok: true, message: `Started "${line}" in the terminal` };
}
