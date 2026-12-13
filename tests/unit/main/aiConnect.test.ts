// Decision 84 — AI tools on this computer reach KRNL0 through krnl from any folder.
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as net from 'net';
import { spawn } from 'child_process';
import { connectionFilePath, publishConnection, shimText, withdrawConnection } from '../../../src/main/aiConnect';
import { applyPrefsPatch, parseAppState } from '../../../src/shared/appState';
import { SysParser } from '../../../src/sys/parser';
const parseCommand = (a: string[]) => SysParser.parse(a);

const dirs: string[] = [];
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'krnl0-ai-')); dirs.push(d); return d; };
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe('AI tools switch (Decision 84)', () => {
  it('is on by default and can be switched off', () => {
    expect(parseAppState(null).aiTools).toBe(true);
    expect(parseAppState({}).aiTools).toBe(true);
    const off = applyPrefsPatch(parseAppState(null), { aiTools: false });
    expect(off.aiTools).toBe(false);
    expect(parseAppState(JSON.parse(JSON.stringify(off))).aiTools).toBe(false);
  });

  it('krnl app ai-tools [on|off] parses', () => {
    expect(parseCommand(['app', 'ai-tools'])).toEqual({ kind: 'app', sub: 'ai-tools', on: undefined });
    expect(parseCommand(['app', 'ai-tools', 'off'])).toEqual({ kind: 'app', sub: 'ai-tools', on: false });
    expect(parseCommand(['app', 'ai-tools', 'maybe']).kind).toBe('invalid');
  });
});

describe('connection file', () => {
  it('lives in ~/.krnl0 for the installed app only; dev runs need KRNL0_CONNECT_FILE', () => {
    expect(connectionFilePath({}, true, '/home/a')).toBe(join('/home/a', '.krnl0', 'connection.json'));
    expect(connectionFilePath({}, false, '/home/a')).toBeNull();
    expect(connectionFilePath({ KRNL0_CONNECT_FILE: '/x/c.json' }, false, '/home/a')).toBe('/x/c.json');
  });

  it('shims run the app executable as Node', () => {
    expect(shimText('win32', 'C:\\K\\KRNL0.exe')).toEqual({ name: 'krnl.cmd', text: expect.stringContaining('set ELECTRON_RUN_AS_NODE=1') });
    expect(shimText('win32', 'C:\\K\\KRNL0.exe').text).toContain('"C:\\K\\KRNL0.exe" "%~dp0krnl.js" %*');
    expect(shimText('linux', '/opt/krnl0/krnl0').text).toContain('ELECTRON_RUN_AS_NODE=1 exec "/opt/krnl0/krnl0"');
  });

  it('publishes socket, token and the stable krnl, and withdraws only its own file', () => {
    const d = tmp();
    const cliDir = join(d, 'cli');
    mkdirSync(cliDir);
    writeFileSync(join(cliDir, 'krnl.js'), '// krnl');
    writeFileSync(join(cliDir, 'package.json'), '{"type":"module"}');
    const file = join(d, '.krnl0', 'connection.json');
    const info = publishConnection({ file, socket: 'sock', token: 'tok', version: '0.21.0', cliDir, exe: '/app/krnl0', platform: 'linux', pid: 4242 });
    expect(info?.cli).toBe(join(d, '.krnl0', 'bin', 'krnl'));
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ v: 1, socket: 'sock', token: 'tok', pid: 4242, version: '0.21.0' });
    expect(existsSync(join(d, '.krnl0', 'bin', 'krnl.js'))).toBe(true);
    withdrawConnection(file, 1);
    expect(existsSync(file)).toBe(true);
    withdrawConnection(file, 4242);
    expect(existsSync(file)).toBe(false);
  });
});

describe('bin/krnl.js outside KRNL0\'s Terminal', () => {
  const run = (env: Record<string, string>, args: string[]): Promise<{ code: number; out: string; err: string }> => new Promise((resolve) => {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('KRNL0_'))) as Record<string, string>;
    const p = spawn(process.execPath, [join(process.cwd(), 'bin', 'krnl.js'), ...args], { env: { ...clean, ...env } });
    let out = ''; let err = '';
    p.stdout.on('data', (c) => { out += String(c); });
    p.stderr.on('data', (c) => { err += String(c); });
    p.on('close', (code) => resolve({ code: code ?? -1, out, err }));
  });

  it('uses the connection file to reach the running app', async () => {
    const d = tmp();
    const sock = process.platform === 'win32' ? `\\\\.\\pipe\\krnl0-test-${process.pid}-${Date.now()}` : join(d, 's.sock');
    const server = net.createServer((s) => {
      s.on('data', (b) => {
        const req = JSON.parse(String(b).trim()) as { id: string; token: string; argv: string[] };
        const ok = req.token === 'secret';
        s.write(JSON.stringify({ v: 1, id: req.id, kind: 'stdout', data: ok ? `got ${req.argv.join(' ')}` : 'bad token' }) + '\n');
        s.write(JSON.stringify({ v: 1, id: req.id, kind: 'exit', code: ok ? 0 : 3 }) + '\n');
      });
    });
    await new Promise<void>((r) => server.listen(sock, r));
    const file = join(d, 'connection.json');
    writeFileSync(file, JSON.stringify({ v: 1, socket: sock, token: 'secret', pid: process.pid, version: '0.21.0', cli: '' }));
    try {
      const r = await run({ KRNL0_CONNECT_FILE: file }, ['task', 'list']);
      expect(r.out).toContain('got task list');
      expect(r.code).toBe(0);
    } finally {
      server.close();
    }
  });

  it('says how to connect when the app is not reachable', async () => {
    const r = await run({ KRNL0_CONNECT_FILE: join(tmp(), 'none.json') }, ['task', 'list']);
    expect(r.code).toBe(1);
    expect(r.err).toContain('Settings › AI tools');
  });
});
