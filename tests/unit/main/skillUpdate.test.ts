// Settings › Updates › KRNL0 skill (app-updates.md F12).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { blobSha, skillState, updateSkill } from '../../../src/main/skillUpdate';

let home = '';
beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'krnl0-skill-')); });
afterEach(() => { rmSync(home, { recursive: true, force: true }); });

const FILES: Record<string, string> = { 'SKILL.md': '# KRNL0\nnew\n', 'references/canvas.md': 'canvas\n' };
const net = (files = FILES, tree = files, extra: Array<{ path: string; type: string; sha: string }> = []) => async (url: string) => {
  const ok = (text: string) => ({ ok: true, status: 200, text: async () => text });
  if (url.includes('api.github.com')) return ok(JSON.stringify({ sha: 'x', tree: [...Object.entries(tree).map(([p, t]) => ({ path: `skills/krnl0/${p}`, type: 'blob', sha: blobSha(t) })), { path: 'README.md', type: 'blob', sha: 'y' }, ...extra] }));
  return ok(files[url.split('/main/skills/krnl0/')[1]!] ?? '');
};
const skill = (...p: string[]) => join(home, ...p, 'skills', 'krnl0');

describe('the skill of the AI tools here', () => {
  it('uses Git’s own checksum, whatever the line ends are', () => {
    expect(blobSha('hello\n')).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
    expect(blobSha('hello\r\n')).toBe(blobSha('hello\n'));
  });
  it('installs it for every AI tool that is here', async () => {
    mkdirSync(join(home, '.claude')); mkdirSync(join(home, '.agents'));
    expect((await skillState({ fetch: net(), home })).status).toBe('missing');
    expect(await updateSkill({ fetch: net(), home })).toMatchObject({ status: 'current', changed: true });
    expect(readFileSync(join(skill('.claude'), 'references', 'canvas.md'), 'utf8')).toBe('canvas\n');
    expect(existsSync(join(skill('.agents'), 'SKILL.md'))).toBe(true);
    expect(existsSync(skill('.gemini'))).toBe(false);
    expect((await skillState({ fetch: net(), home })).status).toBe('current');
  });
  it('updates an old one where it is, and leaves other files in it alone', async () => {
    mkdirSync(skill('.claude'), { recursive: true });
    writeFileSync(join(skill('.claude'), 'SKILL.md'), 'old');
    writeFileSync(join(skill('.claude'), 'mine.md'), 'mine');
    expect((await skillState({ fetch: net(), home })).status).toBe('old');
    await updateSkill({ fetch: net(), home });
    expect(readFileSync(join(skill('.claude'), 'SKILL.md'), 'utf8')).toBe(FILES['SKILL.md']);
    expect(readFileSync(join(skill('.claude'), 'mine.md'), 'utf8')).toBe('mine');
  });
  it('writes nothing when a file is not what GitHub listed, or there is no network', async () => {
    mkdirSync(skill('.claude'), { recursive: true });
    writeFileSync(join(skill('.claude'), 'SKILL.md'), 'old');
    expect((await updateSkill({ fetch: net({ ...FILES, 'references/canvas.md': 'changed' }, FILES), home })).status).toBe('error');
    expect((await updateSkill({ fetch: async () => { throw new TypeError('fetch failed'); }, home })).message).toContain('no internet connection');
    expect(readFileSync(join(skill('.claude'), 'SKILL.md'), 'utf8')).toBe('old');
  });
  it('never writes outside the skill’s folder', async () => {
    mkdirSync(join(home, '.claude'));
    await updateSkill({ fetch: net(FILES, FILES, [{ path: 'skills/krnl0/../../evil.md', type: 'blob', sha: blobSha('') }]), home });
    expect(existsSync(join(home, '.claude', 'evil.md'))).toBe(false);
    expect(existsSync(join(home, '.claude', 'skills', 'evil.md'))).toBe(false);
  });
});
