// health-biometrics F45-F50: the guided Google setup — one list of steps for the
// window and `krnl health setup`, the key watch, gcloud for steps 1-2, plain errors.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, utimesSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const exec = vi.hoisted(() => ({ answers: [] as Array<{ error: boolean; stdout: string; stderr?: string }>, calls: [] as string[][] }));
vi.mock('child_process', () => ({
  execFile: (_cmd: string, args: string[], _opts: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
    exec.calls.push(args);
    const a = exec.answers.shift() ?? { error: true, stdout: '' };
    cb(a.error ? new Error('fail') : null, a.stdout, a.stderr ?? '');
  },
}));

import { SETUP_STEPS, HEALTH_SCOPES, PROJECT_NAME, APP_NAME, setupGuideText, withProject } from '../../../src/shared/health/setupSteps';
import { findClientFile } from '../../../src/main/health/report';
import { gcloudSetup, gcloudStatus } from '../../../src/main/health/gcloud';
import { plainError } from '../../../src/renderer/components/nodes/HealthNode/HealthSetup';

describe('the setup steps (F46)', () => {
  it('has six steps in order, each with a title and words', () => {
    expect(SETUP_STEPS.map((s) => s.id)).toEqual(['project', 'api', 'consent', 'scopes', 'client', 'file']);
    for (const s of SETUP_STEPS) { expect(s.title.length).toBeGreaterThan(5); expect(s.text.length).toBeGreaterThan(20); }
  });

  it('every step with a Google page links the console; the key step needs none', () => {
    for (const s of SETUP_STEPS.filter((x) => x.id !== 'file')) {
      expect(s.links.length).toBeGreaterThan(0);
      for (const l of s.links) expect(l.url).toMatch(/^https:\/\/console\.cloud\.google\.com\//);
    }
    expect(SETUP_STEPS.find((s) => s.id === 'file')!.links).toEqual([]);
  });

  it('copies what you type: the project name, the app name, the four scopes', () => {
    const all = SETUP_STEPS.flatMap((s) => s.copy.map((c) => c.value));
    expect(all).toContain(PROJECT_NAME);
    expect(all).toContain(APP_NAME);
    expect(all).toContain(HEALTH_SCOPES.join('\n'));
    expect(HEALTH_SCOPES).toHaveLength(4);
  });

  it('opens a page in the project gcloud made', () => {
    expect(withProject('https://console.cloud.google.com/auth/scopes', 'krnl0-health-ab12')).toBe('https://console.cloud.google.com/auth/scopes?project=krnl0-health-ab12');
    expect(withProject('https://x.test/a?b=1', 'p')).toBe('https://x.test/a?b=1&project=p');
    expect(withProject('https://x.test/a', null)).toBe('https://x.test/a');
  });

  it('the CLI guide walks the same six steps (F50)', () => {
    const t = setupGuideText();
    SETUP_STEPS.forEach((s, i) => expect(t).toContain(`${i + 1}. ${s.title}`));
    expect(t).toContain('krnl health setup --find');
    expect(t).toContain('krnl health setup --gcloud');
  });
});

describe('the key watch (F47)', () => {
  it('finds only a key downloaded since the step began', () => {
    const dir = mkdtempSync(join(tmpdir(), 'krnl0-dl-'));
    const old = join(dir, 'client_secret_old.apps.googleusercontent.com.json');
    writeFileSync(old, '{}');
    const t = Date.now() / 1000 - 3600;
    utimesSync(old, t, t);
    expect(findClientFile(dir, Date.now() - 60_000)).toBeNull();
    expect(findClientFile(dir)).toBe(old);
    writeFileSync(join(dir, 'client_secret_new.apps.googleusercontent.com.json'), '{}');
    expect(findClientFile(dir, Date.now() - 60_000)).toMatch(/client_secret_new/);
  });
});

describe('gcloud does steps 1 and 2 (F48)', () => {
  beforeEach(() => { exec.answers = []; exec.calls = []; });

  it('not installed: says so in plain words', async () => {
    exec.answers = [{ error: true, stdout: '' }];
    expect(await gcloudStatus()).toEqual({ installed: false, account: null });
    exec.answers = [{ error: true, stdout: '' }];
    const r = await gcloudSetup();
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/not installed/);
  });

  it('installed but signed out: asks for a sign-in', async () => {
    exec.answers = [{ error: false, stdout: 'Google Cloud SDK 500.0.0' }, { error: false, stdout: '(unset)' }];
    const r = await gcloudSetup();
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/not signed in/);
  });

  it('makes the project, turns on the API, and names the project', async () => {
    exec.answers = [{ error: false, stdout: 'Google Cloud SDK' }, { error: false, stdout: 'you@example.com' }, { error: false, stdout: '' }, { error: false, stdout: '' }];
    const r = await gcloudSetup();
    expect(r.ok).toBe(true);
    expect(r.project).toMatch(/^krnl0-health-[0-9a-f]{6}$/);
    expect(exec.calls[2]!.slice(0, 3)).toEqual(['projects', 'create', r.project]);
    expect(exec.calls[3]).toContain('health.googleapis.com');
    expect(exec.calls[3]).toContain(`--project=${r.project}`);
  });

  it('a project limit reads as plain words, never the tool output', async () => {
    exec.answers = [{ error: false, stdout: 'x' }, { error: false, stdout: 'you@example.com' }, { error: true, stdout: '', stderr: 'ERROR: (gcloud.projects.create) project quota exceeded' }];
    const r = await gcloudSetup();
    expect(r.ok).toBe(false);
    expect(r.message).not.toMatch(/ERROR|gcloud\.projects/);
    expect(r.message).toMatch(/limit/);
  });
});

describe('errors in plain words (F49)', () => {
  it('maps every reason to a sentence with no technical text', () => {
    for (const reason of ['notSetUp', 'signIn', 'notLinked', 'scope', undefined, 'whatever']) {
      const m = plainError({ ok: false, message: 'invalid_grant: 400 Bad Request', reason });
      expect(m).not.toMatch(/invalid_grant|400|Bad Request/);
      expect(m.length).toBeGreaterThan(20);
    }
    expect(plainError({ ok: false, message: '', reason: 'notLinked' })).toMatch(/Fitbit/);
  });
});
