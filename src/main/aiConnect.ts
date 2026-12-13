// Decision 84 — AI tools on this computer can use KRNL0 (Settings › AI tools,
// on by default). While the switch is on, this running app writes a small
// connection file for the person's own account: where its CLI socket is and the
// token for this launch. bin/krnl.js reads it when it is not inside KRNL0's own
// Terminal, so Claude Code, Codex and other agents can run `krnl` from any
// folder. A stable `krnl` lives beside it (~/.krnl0/bin), run by KRNL0's own
// executable, so no Node install is needed.
//
// The token is new on every launch; the file is removed when the app quits or
// the switch goes off, so an old token never works. On POSIX the file is 0600;
// on Windows the user profile folder is already readable by this account only.

import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

export interface ConnectionInfo {
  v: 1;
  socket: string;
  token: string;
  pid: number;
  version: string;
  /** The stable `krnl` (a .cmd on Windows). */
  cli: string;
}

/** Where the connection file lives: KRNL0_CONNECT_FILE, else ~/.krnl0/connection.json for the installed app. Dev runs and worktrees write none unless KRNL0_CONNECT_FILE is set, so they never take over the installed app's. */
export function connectionFilePath(env: NodeJS.ProcessEnv, packaged: boolean, home = homedir()): string | null {
  const own = env['KRNL0_CONNECT_FILE'];
  if (own) return own;
  return packaged ? join(home, '.krnl0', 'connection.json') : null;
}

/** The stable krnl shims, run by this executable as Node (no Node install needed). */
export function shimText(platform: NodeJS.Platform, exe: string): { name: string; text: string } {
  if (platform === 'win32') {
    return { name: 'krnl.cmd', text: `@echo off\r\nsetlocal\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${exe}" "%~dp0krnl.js" %*\r\n` };
  }
  return { name: 'krnl', text: `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${exe}" "$(dirname "$0")/krnl.js" "$@"\n` };
}

interface Opts {
  file: string;
  socket: string;
  token: string;
  version: string;
  /** The per-launch CLI folder (holds krnl.js and its package.json). */
  cliDir: string;
  exe?: string;
  platform?: NodeJS.Platform;
  pid?: number;
}

/** Write the connection file and the stable krnl beside it. Never throws. */
export function publishConnection(o: Opts): ConnectionInfo | null {
  const platform = o.platform ?? process.platform;
  const dir = join(o.file, '..');
  const bin = join(dir, 'bin');
  try {
    mkdirSync(bin, { recursive: true });
    for (const f of ['krnl.js', 'package.json']) {
      const src = join(o.cliDir, f);
      if (existsSync(src)) copyFileSync(src, join(bin, f));
    }
    const shim = shimText(platform, o.exe ?? process.execPath);
    const cli = join(bin, shim.name);
    writeFileSync(cli, shim.text);
    if (platform !== 'win32') try { chmodSync(cli, 0o755); } catch { /* non-fatal */ }
    const info: ConnectionInfo = { v: 1, socket: o.socket, token: o.token, pid: o.pid ?? process.pid, version: o.version, cli };
    writeFileSync(o.file, JSON.stringify(info, null, 2), { mode: 0o600 });
    if (platform !== 'win32') try { chmodSync(o.file, 0o600); } catch { /* non-fatal */ }
    return info;
  } catch {
    return null;
  }
}

/** Remove the connection file if it is this launch's (another KRNL0 may have written its own since). */
export function withdrawConnection(file: string, pid = process.pid): void {
  try {
    if (!existsSync(file)) return;
    const cur = JSON.parse(readFileSync(file, 'utf8')) as { pid?: unknown };
    if (cur.pid === pid) unlinkSync(file);
  } catch {
    try { unlinkSync(file); } catch { /* gone */ }
  }
}
