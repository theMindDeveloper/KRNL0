// The KRNL0 skill for the AI tools on this computer (Claude Code, Codex, …):
// Settings › Updates › "KRNL0 skill", `krnl update skill`. It comes from the
// public repository theMindDeveloper/krnl0-skill, without npm or Git: the list
// of its files with their Git checksums, then the files that differ. Every file
// is checked against its checksum before anything is written.

import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { dirname, join } from 'path';
import type { SkillState } from '../shared/update';

const REPO = 'theMindDeveloper/krnl0-skill';
const ROOT = 'skills/krnl0/';
/** Where AI tools look for skills; Codex and most others read ~/.agents. */
const TOOL_HOMES = ['.claude', '.agents', '.gemini'] as const;
const MAX_FILE = 512 * 1024;

export interface SkillFile { path: string; sha: string }
export interface SkillDeps {
  fetch: (url: string) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
  home?: string;
}

/** Git's checksum of a text file, the same whatever its line ends are here. */
export function blobSha(text: string): string {
  const body = Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8');
  return createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex');
}

/** The skill folders on this computer (a link and its target count once). */
export function skillFolders(home: string): string[] {
  const out = new Map<string, string>();
  for (const t of TOOL_HOMES) {
    const dir = join(home, t, 'skills', 'krnl0');
    if (!existsSync(join(dir, 'SKILL.md'))) continue;
    try { const real = realpathSync(dir); if (!out.has(real)) out.set(real, real); } catch { /* a link to nothing */ }
  }
  return [...out.values()];
}

/** Where a first install goes: every AI tool that is here, else Claude Code's folder. */
function newFolders(home: string): string[] {
  const here = TOOL_HOMES.filter((t) => existsSync(join(home, t)));
  return (here.length ? here : ['.claude' as const]).map((t) => join(home, t, 'skills', 'krnl0'));
}

const safe = (p: string): boolean => /^[A-Za-z0-9][\w.-]*(\/[A-Za-z0-9][\w.-]*)*$/.test(p) && !p.includes('..');

async function latest(d: SkillDeps): Promise<{ commit: string; files: SkillFile[] }> {
  const r = await d.fetch(`https://api.github.com/repos/${REPO}/git/trees/main?recursive=1`);
  if (!r.ok) throw new Error(r.status === 403 ? 'GitHub is busy, try again in an hour' : `GitHub answered ${r.status}`);
  const j = JSON.parse(await r.text()) as { sha?: unknown; tree?: unknown };
  const files = (Array.isArray(j.tree) ? (j.tree as Array<{ path?: unknown; type?: unknown; sha?: unknown }>) : [])
    .filter((f) => f.type === 'blob' && typeof f.path === 'string' && f.path.startsWith(ROOT) && typeof f.sha === 'string')
    .map((f) => ({ path: (f.path as string).slice(ROOT.length), sha: f.sha as string }))
    .filter((f) => safe(f.path));
  if (!files.some((f) => f.path === 'SKILL.md')) throw new Error('the skill was not found');
  return { commit: typeof j.sha === 'string' ? j.sha : 'main', files };
}

function differs(folder: string, files: readonly SkillFile[]): SkillFile[] {
  return files.filter((f) => {
    try { return blobSha(readFileSync(join(folder, f.path), 'utf8')) !== f.sha; } catch { return true; }
  });
}

const why = (err: unknown): string => {
  const m = err instanceof Error ? err.message : String(err);
  return /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|net::/i.test(m) ? 'no internet connection' : m;
};

/** For the app and `krnl`: the real network, and the folders of this account (KRNL0_SKILL_HOME for tries). */
export function skillDeps(): SkillDeps {
  const home = process.env['KRNL0_SKILL_HOME'];
  return { fetch: (url) => globalThis.fetch(url, { headers: { 'User-Agent': 'KRNL0' } }), ...(home ? { home } : {}) };
}

/** Is the skill here, and is it the newest? */
export async function skillState(d: SkillDeps): Promise<SkillState> {
  const folders = skillFolders(d.home ?? homedir());
  try {
    const { files } = await latest(d);
    if (!folders.length) return { status: 'missing', message: 'Not installed yet' };
    return folders.some((f) => differs(f, files).length > 0) ? { status: 'old', message: 'A newer version is there' } : { status: 'current', message: 'Up to date' };
  } catch (err) {
    return { status: 'error', message: `Could not check: ${why(err)}` };
  }
}

/** Installs the skill, or updates it everywhere it is. Files of the person's own in the folder stay. */
export async function updateSkill(d: SkillDeps): Promise<SkillState> {
  const home = d.home ?? homedir();
  const found = skillFolders(home);
  const folders = found.length ? found : newFolders(home);
  try {
    const { files } = await latest(d);
    const need = new Map<string, string>();
    for (const folder of folders) for (const f of differs(folder, files)) need.set(f.path, f.sha);
    if (!need.size) return { status: 'current', message: 'Up to date' };
    const text = new Map<string, string>();
    for (const [path, sha] of need) {
      const r = await d.fetch(`https://raw.githubusercontent.com/${REPO}/main/${ROOT}${path}`);
      if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
      const t = await r.text();
      if (t.length > MAX_FILE || blobSha(t) !== sha) throw new Error('a file did not arrive whole, try again in a few minutes');
      text.set(path, t);
    }
    // Everything is here and checked: only now is anything written.
    for (const folder of folders) {
      for (const f of differs(folder, files)) {
        const to = join(folder, f.path);
        mkdirSync(dirname(to), { recursive: true });
        writeFileSync(`${to}.new`, text.get(f.path)!);
        renameSync(`${to}.new`, to);
      }
    }
    return { status: 'current', message: found.length ? 'Updated. Start a new chat in your AI tool to use it' : 'Installed. Start a new chat in your AI tool to use it', changed: true };
  } catch (err) {
    return { status: 'error', message: `Could not update: ${why(err)}` };
  }
}
