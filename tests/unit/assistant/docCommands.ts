// Reads the `krnl …` commands out of the assistant's instructions (claude/),
// so a test can ask the command registry whether each of them exists.

import { readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { CLI_REGISTRY } from '../../../src/shared/cli/commandRegistry';

export const ROOT = resolve(__dirname, '../../..');

/** Every instruction file the in-app assistant has: claude/CLAUDE.md, claude/AGENTS.md (for Codex) and claude/skills/*.md. */
export function docFiles(): string[] {
  const skills = readdirSync(resolve(ROOT, 'claude/skills')).filter((f) => f.endsWith('.md')).sort();
  return ['claude/CLAUDE.md', 'claude/AGENTS.md', ...skills.map((f) => `claude/skills/${f}`)];
}

export const readDoc = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

export interface DocCommand {
  file: string;
  line: number;
  group: string;
  /** `add|done|streak` names three. Empty for `krnl info --json`. */
  subs: string[];
  flags: string[];
  text: string;
}

/** Other names the parser takes for a registered command. */
const GROUP_ALIAS: Readonly<Record<string, string>> = { event: 'routine', highlight: 'show' };

/** Handled by bin/krnl.js or the parser without an entry in the registry. */
const TOP_LEVEL = new Set(['help', 'undo', 'redo', 'whoami', 'version']);

const isGroup = (w: string): boolean => TOP_LEVEL.has(w) || w in GROUP_ALIAS || CLI_REGISTRY.some((g) => g.group === w) || w === 'arrange';

/** What stands in quotes is the user's words or a plan, never a flag. */
const withoutQuoted = (s: string): string => s.replace(/'[^']*'/g, "'…'").replace(/"[^"]*"/g, '"…"');

/** Words that may follow `group` as its subcommand, by the registry. */
export function subsOf(group: string): Map<string, string> {
  const out = new Map<string, string>();
  const add = (k: string, usage: string): void => { out.set(k, `${out.get(k) ?? ''} ${usage}`); };
  for (const s of CLI_REGISTRY.find((g) => g.group === group)?.subcommands ?? []) {
    add(s.name.split(' ')[0]!, s.usage);
    // `undo`, and `on|off` where the registry names one entry for two words.
    const second = s.usage.split(/\s+/)[1] ?? '';
    for (const w of second.split(/[|[\]<>]+/)) if (/^[a-z]/i.test(w)) add(w, s.usage);
  }
  return out;
}

/** The commands in a piece of text that starts at a command: `krnl a b`, and `… / a c`, `… | a d`, `… · d` after it. */
function split(text: string): string[] {
  const out: string[] = [];
  for (const raw of withoutQuoted(text).split(/(?=\bkrnl\s)|\s(?:\||\/|·|&&|;|→)\s/)) {
    const own = /^krnl\s/.test(raw.trim());
    const t = raw.trim().replace(/^krnl\s+/, '');
    const first = t.split(/\s+/)[0] ?? '';
    const last = out[out.length - 1];
    const lastGroup = last?.split(/\s+/)[0] ?? '';
    if (!t) continue;
    // After its own `krnl` any word counts, so a group that does not exist is seen.
    if ((own && /^[a-z]/.test(first)) || isGroup(first)) out.push(t);
    // `health status · connect …`: the same group again, with its own flags.
    else if (last !== undefined && subsOf(GROUP_ALIAS[lastGroup] ?? lastGroup).has(first)) out.push(`${lastGroup} ${t}`);
    else if (last !== undefined) out[out.length - 1] = `${last} | ${t}`;
  }
  return out;
}

/** Fenced commands and commands in `backticks`, with the line they stand on. */
export function commandTexts(md: string): { line: number; text: string; fenced: boolean }[] {
  const out: { line: number; text: string; fenced: boolean }[] = [];
  const lines = md.split('\n');
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    if (/^\s*```/.test(raw)) { fenced = !fenced; continue; }
    if (!fenced) {
      for (const m of raw.matchAll(/`([^`]+)`/g)) {
        const t = m[1]!.trim().replace(/\\\|/g, '|');
        if (/^krnl\s/.test(t)) out.push({ line: i + 1, text: t, fenced: false });
        else if (/^[a-z-]+ [a-z][a-zA-Z|-]*(\s|$)/.test(t) && isGroup(t.split(' ')[0]!)) out.push({ line: i + 1, text: t, fenced: false });
      }
      continue;
    }
    if (!/^\s*krnl\s/.test(raw)) continue;
    const start = i;
    let text = raw.trim();
    // A plan may stand on several lines inside one pair of single quotes.
    while ((text.match(/'/g)?.length ?? 0) % 2 === 1 && i + 1 < lines.length && /^\s*krnl arrange /.test(raw)) text += `\n${lines[++i]!}`;
    if (!text.includes('\n')) text = text.replace(/\s#\s.*$/, '');
    out.push({ line: start + 1, text: text.trim(), fenced: true });
  }
  return out;
}

export function commandsIn(file: string, md = readDoc(file)): DocCommand[] {
  const out: DocCommand[] = [];
  for (const c of commandTexts(md)) {
    for (const one of split(c.text)) {
      const words = one.split(/\s+/);
      const group = GROUP_ALIAS[words[0]!] ?? words[0]!;
      const sub = words[1] ?? '';
      out.push({
        file,
        line: c.line,
        group,
        subs: /^[a-z][a-zA-Z|-]*$/.test(sub) ? sub.split('|') : [],
        flags: [...one.matchAll(/(?<![\w-])--([a-z][a-z-]*)/g)].map((m) => m[1]!),
        text: one,
      });
    }
  }
  return out;
}

/** Every plan a file hands over: inside `krnl arrange plan '…'`, or piped in from a PowerShell here-string. */
export function plansIn(md: string): { line: number; json: string }[] {
  const out: { line: number; json: string }[] = [];
  const lineAt = (i: number): number => md.slice(0, i).split('\n').length;
  for (const m of md.matchAll(/krnl arrange plan '(\{[^']*)'/g)) out.push({ line: lineAt(m.index), json: m[1]! });
  for (const m of md.matchAll(/@'\n([\s\S]*?)\n'@ \| krnl arrange plan -/g)) out.push({ line: lineAt(m.index), json: m[1]! });
  return out;
}
