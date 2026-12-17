/** bin/krnl.js reads a plan from stdin or a file itself: the app sees neither the caller's stdin nor its folder. */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { spawn } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createServer, type Server } from 'net';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

let server: Server;
let dir = '';
let got: string[] = [];
const address = process.platform === 'win32' ? `\\\\.\\pipe\\krnl0-test-${process.pid}` : join(tmpdir(), `krnl0-test-${process.pid}.sock`);

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'krnl0-bin-'));
  server = createServer((s) => {
    let buf = '';
    s.on('data', (d) => {
      buf += d.toString('utf8');
      if (!buf.includes('\n')) return;
      const req = JSON.parse(buf) as { id: string; argv: string[] };
      got = req.argv;
      s.write(`${JSON.stringify({ v: 1, id: req.id, kind: 'exit', code: 0 })}\n`);
    });
    s.on('error', () => undefined);
  });
  await new Promise<void>((r) => server.listen(address, r));
});
afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

/** Its own pipe and token, so it never looks for a running KRNL0. */
const run = (args: string[], stdin = ''): Promise<number | null> => new Promise((done) => {
  const p = spawn(process.execPath, [resolve(__dirname, '../../../bin/krnl.js'), ...args], { cwd: dir, env: { ...process.env, KRNL0_RPC_SOCKET: address, KRNL0_RPC_TOKEN: 't' } });
  p.on('close', done);
  p.stdin.end(stdin);
});

const PLAN = '{ "topics": [ { "title": "R&D für \\"uns\\"",\n  "tasks": ["a"] } ] }';

it('- takes the plan from stdin, without a byte order mark', async () => {
  expect(await run(['arrange', 'plan', '-', '--dry'], `﻿${PLAN}\r\n`)).toBe(0);
  expect(got).toEqual(['arrange', 'plan', PLAN, '--dry']);
});
it('--file is read from the folder the command is typed in', async () => {
  writeFileSync(join(dir, 'plan.json'), PLAN);
  expect(await run(['arrange', 'plan', '--json', '--file', 'plan.json'])).toBe(0);
  expect(got).toEqual(['arrange', 'plan', PLAN, '--json']);
});
it('a file that is not there is said, and nothing is sent', async () => {
  got = [];
  expect(await run(['arrange', 'plan', '--file', 'nope.json'])).toBe(1);
  expect(got).toEqual([]);
});
