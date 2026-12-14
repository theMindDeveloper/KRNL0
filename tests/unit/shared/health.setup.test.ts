// health-biometrics F45-F50: the guided Google setup — one list of steps for the
// window and `krnl health setup` (Google's Personal mode), the key watch, plain errors.
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, utimesSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

import { SETUP_STEPS, PERSONAL_PROJECT, BEFORE_YOU_START, setupGuideText, withProject } from '../../../src/shared/health/setupSteps';
import { AiSetupLog, aiSetupPrompt, aiStepWords, isAiStep } from '../../../src/shared/health/aiSetup';
import { findClientFile } from '../../../src/main/health/report';
import { plainError } from '../../../src/renderer/components/nodes/HealthNode/HealthSetup';

describe('the setup steps (F46)', () => {
  it('has four steps in order, each with a title, words and every click', () => {
    expect(SETUP_STEPS.map((s) => s.id)).toEqual(['twostep', 'personal', 'api', 'file']);
    for (const s of SETUP_STEPS) {
      expect(s.title.length).toBeGreaterThan(5); expect(s.text.length).toBeGreaterThan(20);
      expect(s.details.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('every step with a Google page links the console; the key step needs none', () => {
    for (const s of SETUP_STEPS.filter((x) => x.id !== 'file')) {
      expect(s.links.length).toBeGreaterThan(0);
      for (const l of s.links) expect(l.url).toMatch(/^https:\/\/(console\.cloud|myaccount)\.google\.com\//);
    }
    expect(SETUP_STEPS.find((s) => s.id === 'file')!.links).toEqual([]);
  });

  it('uses Personal mode: no publishing, no consent screen, no scopes to add', () => {
    expect(SETUP_STEPS.find((s) => s.id === 'personal')!.links[0]!.url).toBe('https://console.cloud.google.com/auth/overview/personal');
    const words = SETUP_STEPS.map((s) => `${s.title} ${s.text} ${s.details.join(' ')}`).join(' ');
    expect(words).not.toMatch(/Publish app|In production|External|scope/i);
    expect(SETUP_STEPS.find((s) => s.id === 'api')!.copy.map((c) => c.value)).toEqual([PERSONAL_PROJECT]);
  });

  it('says what Google asks first: the phone app, then 2-Step Verification as step 1', () => {
    expect(BEFORE_YOU_START.join(' ')).toMatch(/Fitbit/);
    expect(SETUP_STEPS[0]!.title).toMatch(/2-Step Verification/);
  });

  it('opens a page in a known project', () => {
    expect(withProject('https://console.cloud.google.com/auth/scopes', 'krnl0-health-ab12')).toBe('https://console.cloud.google.com/auth/scopes?project=krnl0-health-ab12');
    expect(withProject('https://x.test/a?b=1', 'p')).toBe('https://x.test/a?b=1&project=p');
    expect(withProject('https://x.test/a', null)).toBe('https://x.test/a');
  });

  it('the CLI guide walks the same three steps (F50)', () => {
    const t = setupGuideText();
    SETUP_STEPS.forEach((s, i) => expect(t).toContain(`${i + 1}. ${s.title}`));
    expect(t).toContain('krnl health setup --find');
    expect(t).toContain('2-Step Verification');
    expect(t).not.toContain('gcloud');
    expect(t).toContain('krnl health setup --prompt');
    for (const d of SETUP_STEPS[1]!.details) expect(t).toContain(d);
  });
});

describe('let my AI help (F86-F87)', () => {
  it('the prompt connects through krnl by its full path, per system', () => {
    expect(aiSetupPrompt('win')).toContain('~/.krnl0/bin/krnl.cmd info --json');
    expect(aiSetupPrompt('mac')).toContain('~/.krnl0/bin/krnl info --json');
    expect(aiSetupPrompt('mac')).not.toContain('krnl.cmd');
  });

  it('the prompt reports to KRNL0, walks every step, and leaves sign-in, codes, terms and Allow to the person', () => {
    const p = aiSetupPrompt('win');
    expect(p).toContain('health setup ai start --agent');
    for (const s of ['twostep', 'personal', 'api', 'key', 'connect', 'done']) expect(p).toContain(`${s}:`);
    expect(p).toContain('auth/overview/personal');
    expect(p).toContain('health setup --find');
    expect(p).toMatch(/Never type my password or a code/);
    expect(p).toMatch(/Never open, print or copy that file/);
    expect(p).toMatch(/browser or my screen/);
  });

  it('the log keeps the agent name, starts over on start, and reads in plain words', () => {
    let t = 1000;
    const log = new AiSetupLog(() => t);
    log.add('start', { agent: 'Claude Code' });
    t += 5000;
    log.add('personal', { note: '  Opened   Personal mode ' });
    const l = log.list();
    expect(l.map((e) => e.step)).toEqual(['start', 'personal']);
    expect(l[1]!.agent).toBe('Claude Code');
    expect(l[1]!.note).toBe('Opened Personal mode');
    expect(aiStepWords(l[0]!)).toBe('Claude Code is connected to KRNL0');
    log.add('start', { agent: 'Codex' });
    expect(log.list().map((e) => e.agent)).toEqual(['Codex']);
    t += 3 * 60 * 60_000;
    expect(log.list()).toEqual([]);
    expect(isAiStep('done')).toBe(true);
    expect(isAiStep('rm -rf')).toBe(false);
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
