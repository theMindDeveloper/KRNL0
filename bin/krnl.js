#!/usr/bin/env node
// krnl — RPC client for the KRNL0 Electron main process.
// Connects to the running app's named pipe / Unix domain socket, sends a
// single request, streams stdout/stderr frames to the terminal, and exits
// with the server-supplied exit code.
//
// Transport: line-delimited JSON (same wire format as server.ts).
// Auth:      $KRNL0_RPC_TOKEN — injected by pty:create into the PTY env.
// Address:   $KRNL0_RPC_SOCKET — injected by pty:create into the PTY env.
// Outside KRNL0's Terminal (Decision 84): the running app's connection file,
// $KRNL0_CONNECT_FILE or ~/.krnl0/connection.json, written while
// Settings › AI tools is on.

import * as net from 'net';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

// ── Version ────────────────────────────────────────────────────────────────

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Decision 84: the running app's connection, for tools outside KRNL0's Terminal.
function readConnection() {
  const file = process.env['KRNL0_CONNECT_FILE'] || path.join(os.homedir(), '.krnl0', 'connection.json');
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof c.socket !== 'string' || typeof c.token !== 'string') return null;
    // A file left by a KRNL0 that is no longer running is ignored.
    if (typeof c.pid === 'number') { try { process.kill(c.pid, 0); } catch (e) { if (e && e.code === 'ESRCH') return null; } }
    return c;
  } catch {
    return null;
  }
}
const inTerminal = !!(process.env['KRNL0_RPC_SOCKET'] && process.env['KRNL0_RPC_TOKEN']);
const conn = inTerminal ? null : readConnection();

function readVersion() {
  if (conn && typeof conn.version === 'string') return conn.version;
  try {
    // bin/krnl.js is one level below project root
    const pkgPath = path.join(__dirname, '..', 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf8');
    return JSON.parse(raw).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const VERSION = readVersion();

// ── Arg parsing ────────────────────────────────────────────────────────────

let argv = process.argv.slice(2);
const [cmd] = argv;

// T15: krnl (no args) — short overview
if (!cmd) {
  process.stdout.write(`krnl0 v${VERSION} — canvas CLI\nRun 'krnl help' for usage.\n`);
  process.exit(0);
}

// T10: krnl version
if (cmd === 'version') {
  process.stdout.write(`krnl0 v${VERSION}\n`);
  process.exit(0);
}

// T11: krnl whoami — diagnostic
if (cmd === 'whoami') {
  const socket = process.env['KRNL0_RPC_SOCKET'] ?? conn?.socket ?? '<unset>';
  const token = process.env['KRNL0_RPC_TOKEN'] ?? conn?.token;
  const pid = process.env['KRNL0_MAIN_PID'] ?? (conn ? String(conn.pid) : '<unset>');
  process.stdout.write(`via    : ${inTerminal ? "KRNL0's Terminal" : conn ? 'AI tools connection (~/.krnl0)' : 'not connected'}\n`);
  process.stdout.write(`socket : ${socket}\n`);
  process.stdout.write(`token  : ${token ? '(set)' : '(unset)'}\n`);
  process.stdout.write(`pid    : ${pid}\n`);
  if (token && socket && socket !== '<unset>') {
    const ok = await probe(socket, token);
    process.stdout.write(`auth   : ${ok ? '✓' : '✗'}\n`);
  }
  process.exit(0);
}

// `--password-stdin` (krnl sync pair): read the password here, so it never
// shows in the shell history or the process list; it travels only over the
// token-protected local socket.
if (argv.includes('--password-stdin')) {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const pw = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
  argv = argv.filter((a) => a !== '--password-stdin').concat([`--password=${pw}`]);
}

// `krnl arrange plan -` and `--file <path>`: the app never sees this terminal's
// stdin or folder, so the plan is read here and sent as text. A byte order mark
// (PowerShell may put one in front) is not part of it.
if (argv[0] === 'arrange' && argv[1] === 'plan' && !argv.includes('--help')) {
  const at = argv.indexOf('--file');
  let text = null;
  if (at > 0 && argv[at + 1]) {
    try { text = fs.readFileSync(argv[at + 1], 'utf8'); } catch {
      process.stderr.write(`krnl: cannot read ${argv[at + 1]}\n`);
      process.exit(1);
    }
    argv = [...argv.slice(0, at), ...argv.slice(at + 2)];
  } else if (argv.includes('-')) {
    const chunks = [];
    for await (const ch of process.stdin) chunks.push(ch);
    text = Buffer.concat(chunks).toString('utf8');
    argv = argv.filter((a) => a !== '-');
  }
  if (text !== null) argv = ['arrange', 'plan', text.replace(/^\uFEFF/, '').trim(), ...argv.slice(2)];
}

// Route to RPC
const socketPath = process.env['KRNL0_RPC_SOCKET'] || conn?.socket;
const token = process.env['KRNL0_RPC_TOKEN'] || conn?.token;

if (!socketPath || !token) {
  process.stderr.write(
    'krnl: KRNL0 is not reachable. Open the KRNL0 app (Settings › AI tools must be on),\n' +
    "or run this in KRNL0's own Terminal.\n",
  );
  process.exit(1);
}

const id = crypto.randomUUID();
// Decision 76: say when an AI assistant runs this command (Claude Code sets
// CLAUDECODE, other agents AI_AGENT), so the app can ask the user once before
// the assistant reads their health data. A privacy guard, not a security wall.
const assistant = ['CLAUDECODE', 'AI_AGENT', 'CODEX_SANDBOX', 'GEMINI_CLI', 'KRNL0_ASSISTANT'].some((k) => !!process.env[k]);
const request = JSON.stringify({ v: 1, token, id, argv, ...(assistant ? { caller: 'assistant' } : {}) }) + '\n';

rpcCall(socketPath, token, id, argv);

// ── RPC call ───────────────────────────────────────────────────────────────

function rpcCall(sockPath, _token, reqId, _argv) {
  const socket = net.createConnection(sockPath, () => {
    socket.write(request);
  });

  let buf = '';

  socket.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let frame;
      try { frame = JSON.parse(trimmed); } catch { continue; }
      if (frame.id !== reqId) continue;
      if (frame.kind === 'stdout') {
        process.stdout.write(frame.data + '\n');
      } else if (frame.kind === 'stderr') {
        process.stderr.write(frame.data + '\n');
      } else if (frame.kind === 'exit') {
        socket.destroy();
        process.exit(frame.code ?? 0);
      }
    }
  });

  socket.on('error', (err) => {
    process.stderr.write(`krnl: cannot connect to KRNL0 app (${err.message})\n`);
    process.exit(1);
  });

  // The app closed the connection before answering (it quit mid-command): a
  // failure, never a silent success.
  socket.on('close', () => {
    process.stderr.write('krnl: KRNL0 closed the connection before the command finished\n');
    process.exit(1);
  });
}

async function probe(sockPath, tok) {
  return new Promise((resolve) => {
    const probeId = crypto.randomUUID();
    const socket = net.createConnection(sockPath, () => {
      socket.write(JSON.stringify({ v: 1, token: tok, id: probeId, argv: ['version'] }) + '\n');
    });
    socket.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const frame = JSON.parse(trimmed);
          if (frame.id === probeId && frame.kind === 'exit') {
            socket.destroy();
            resolve(frame.code !== 126);
            return;
          }
        } catch { /* ignore */ }
      }
    });
    socket.on('error', () => resolve(false));
    setTimeout(() => { socket.destroy(); resolve(false); }, 3000);
  });
}
