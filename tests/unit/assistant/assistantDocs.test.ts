/** What the in-app assistant is taught (claude/CLAUDE.md, claude/skills/*.md) is true: its commands exist, its plans are valid, and nobody is taught to place cards by hand. */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { CLI_REGISTRY } from '../../../src/shared/cli/commandRegistry';
import { SysParser } from '../../../src/sys/parser';
import { BLOCK_COLORS } from '../../../src/shared/blockColors';
import { ADDED_FLAGS, ARRANGE_COMMANDS, outsideRefs, tasksOf, validatePlan, type Plan } from './arrangeContract';
import { ROOT, commandsIn, commandTexts, docFiles, plansIn, readDoc, subsOf, type DocCommand } from './docCommands';

const inRegistry = CLI_REGISTRY.some((g) => g.group === 'arrange');

/** Handled by bin/krnl.js or the parser, with no group of their own in the registry. */
const TOP_LEVEL = new Set(['help', 'undo', 'redo', 'whoami', 'version']);

/** The parser takes these, the registry (and so `krnl help`) does not name them. Each is tried on the parser below. */
const PARSER_ONLY: Readonly<Record<string, { flags: string[]; argv: string[] }>> = {
  'board save': { flags: [], argv: ['board', 'save', 'x.json'] },
  'board load': { flags: [], argv: ['board', 'load', 'x.json'] },
  'time rename': { flags: ['tag'], argv: ['time', 'rename', 'a', 'b', '--tag', 'study'] },
  'pomo add': { flags: ['tag'], argv: ['pomo', 'add', '--start', '09:00', '--end', '10:00', '--text', 'a', '--tag', 'study'] },
  'pomo retag': { flags: ['text', 'tag'], argv: ['pomo', 'retag', 'abcd', '--text', 'a', '--tag', 'study'] },
};

/** What is wrong with one command, or nothing. */
function problems(c: DocCommand): string[] {
  const at = `${c.file}:${c.line} \`${c.text}\``;
  if (TOP_LEVEL.has(c.group)) return [];
  const subs = c.group === 'arrange' && !inRegistry
    ? new Map(Object.entries(ARRANGE_COMMANDS).map(([s, f]) => [s, f.map((x) => `--${x}`).join(' ')]))
    : subsOf(c.group);
  if (subs.size === 0) return [`${at}: no group "${c.group}"`];
  const out: string[] = [];
  let usage = '';
  // `krnl show calendar`: the word after the group is what to show, not a subcommand.
  const named = c.group === 'show' ? c.subs.filter((s) => subs.has(s)) : c.subs;
  for (const s of named) {
    const key = `${c.group} ${s}`;
    if (!subs.has(s) && !PARSER_ONLY[key]) { out.push(`${at}: no "${key}"`); continue; }
    usage += ` ${subs.get(s) ?? ''} ${(PARSER_ONLY[key]?.flags ?? []).map((f) => `--${f}`).join(' ')}`;
    if (!inRegistry) usage += ` ${(ADDED_FLAGS[key] ?? []).map((f) => `--${f}`).join(' ')}`;
  }
  if (named.length === 0) usage = [...subs.values()].join(' ');
  // The analytics reads write their three range flags as [range].
  if (usage.includes('[range]')) usage += ' --range --from --to';
  for (const f of c.flags) if (!new RegExp(`--${f}(?![\\w-])`).test(usage)) out.push(`${at}: no flag --${f}`);
  return out;
}

const FILES = docFiles();

describe('every command the assistant is taught exists', () => {
  it.each(FILES)('%s', (file) => {
    const cmds = commandsIn(file);
    expect(cmds.length, 'the reader found no commands: it is broken, not the file').toBeGreaterThan(file === 'claude/AGENTS.md' ? 1 : 3);
    expect(cmds.flatMap(problems)).toEqual([]);
  });

  it('reads the instructions as they are written (the guard itself)', () => {
    const md = ['```', 'krnl nope add', 'krnl task fly "x"', 'krnl task add "a --fake" --warp 3   # --no', "krnl arrange plan '{", '  "topics": []', "}' --dry", 'krnl habit pin|unpin / pomo tag <ref>', '```', 'Use `habit explode` or `krnl edge list --json`.'].join('\n');
    const cmds = commandsIn('x.md', md);
    expect(cmds.map((c) => `${c.group} ${c.subs.join('|')} ${c.flags.join(',')}`.trim())).toEqual([
      'nope add', 'task fly', 'task add warp', 'arrange plan dry', 'habit pin|unpin', 'pomo tag', 'habit explode', 'edge list json',
    ]);
    expect(cmds.flatMap(problems)).toHaveLength(4);
  });

  it('nothing sets the focus kind, which the app refuses (#180)', () => {
    for (const f of FILES) expect(commandTexts(readDoc(f)).filter((c) => c.fenced && /\btask kind\b.*\bfocus\b/.test(c.text)), f).toEqual([]);
  });

  it.each(Object.entries(PARSER_ONLY))('%s: missing in the registry, known to the parser', (_name, p) => {
    expect(SysParser.parse(p.argv)).not.toBeNull();
    expect(SysParser.parse(p.argv)?.kind).not.toBe('invalid');
  });
});

describe('the arrange commands are the ones of the contract', () => {
  it.runIf(inRegistry)('the registry has each with its flags, and nothing the instructions do not know', () => {
    const subs = subsOf('arrange');
    expect([...subs.keys()].sort()).toEqual(Object.keys(ARRANGE_COMMANDS).sort());
    for (const [sub, usage] of subs) {
      const flags = [...usage.matchAll(/--([a-z][a-z-]*)/g)].map((m) => m[1]!).filter((f) => f !== 'board');
      for (const f of flags) expect(ARRANGE_COMMANDS[sub], `arrange ${sub} --${f} is new: teach it or leave it out on purpose`).toContain(f);
    }
    for (const [sub, flags] of Object.entries(ARRANGE_COMMANDS)) {
      expect(subs.has(sub), `arrange ${sub}`).toBe(true);
      for (const f of flags) expect(subs.get(sub), `arrange ${sub}`).toContain(`--${f}`);
    }
    for (const [cmd, flags] of Object.entries(ADDED_FLAGS)) {
      const [group, sub] = cmd.split(' ') as [string, string];
      for (const f of flags) expect(subsOf(group).get(sub), cmd).toContain(`--${f}`);
    }
  });
});

describe('nobody is taught to place cards by hand', () => {
  // `--at` with a time (task schedule, habit schedule, event add) is fine; with a place it is not.
  const BY_HAND = [/--at[= ]+<?(?:x|-?\d+)\s*,\s*(?:y|-?\d+)/, /--to[= ]+<?(?:x|-?\d+)\s*,/, /--[xy]\b/, /\bnode (?:move|set-position)\b/, /\bframe (?:add|resize|fit)\b/, /\|(?:set-position|move)\b.*\bnode\b|\bnode [a-z|]*\b(?:set-position|move)\b/];
  it.each(FILES)('%s', (file) => {
    const bad = commandTexts(readDoc(file)).filter((c) => BY_HAND.some((r) => r.test(c.text)));
    expect(bad.map((c) => `${file}:${c.line} ${c.text}`)).toEqual([]);
  });

  it('knows a place from a time', () => {
    const hit = (s: string): boolean => BY_HAND.some((r) => r.test(s));
    for (const s of ['krnl text add --at 10,20', 'krnl image add a.png --at x,y', 'krnl node move ab12 --to 4,5', 'krnl node list|read|set-position', 'krnl frame fit ab12', 'krnl node set-position a --x 1 --y 2']) expect(hit(s), s).toBe(true);
    for (const s of ['krnl task schedule ab12 --at 2026-12-18T07:15', 'krnl event add "Class" --days mon,wed --at 10:00 --for 90', 'krnl event move Class --on 2026-11-25 --at 13:00', 'krnl cal show --from 2026-12-14 --to 2026-12-20', 'krnl frame list --json']) expect(hit(s), s).toBe(false);
  });
});

describe('every plan in the instructions is a good plan', () => {
  const MIN: Readonly<Record<string, number>> = { 'claude/CLAUDE.md': 5, 'claude/skills/canvas-layout.md': 9, 'claude/skills/pipelines.md': 3 };
  const tints = new Set(BLOCK_COLORS.map((c) => c.id));

  it.each(FILES)('%s', (file) => {
    const md = readDoc(file);
    const plans = plansIn(md);
    expect(plans.length).toBeGreaterThanOrEqual(MIN[file] ?? 0);
    // None slips past the reader: each `arrange plan '{` is one of them.
    expect(plans.length).toBeGreaterThanOrEqual([...md.matchAll(/arrange plan '\{/g)].length);
    for (const p of plans) {
      const where = `${file}:${p.line}`;
      const plan = JSON.parse(p.json) as Plan;
      expect(validatePlan(plan), where).toEqual([]);
      // What a step waits for is named in the same plan, so a reader sees it.
      expect(outsideRefs(plan), where).toEqual([]);
      const names = tasksOf(plan).flatMap((t) => (t.text ? [t.text] : []));
      expect(new Set(names).size, `${where}: two tasks with one name`).toBe(names.length);
      const colours = (plan.topics ?? []).flatMap((t) => (t.color ? [t.color] : []));
      for (const c of colours) expect(tints.has(c), `${where}: colour ${c}`).toBe(true);
      expect(new Set(colours).size, `${where}: two topics with one colour`).toBe(colours.length);
    }
  });

  it('no escape like \\u0027: an assistant writes its command as JSON, which turns it into the quote that ends the plan', () => {
    for (const f of FILES) expect(readDoc(f), f).not.toMatch(/\\u[0-9a-f]{4}/i);
  });

  it('the validator says no to what the contract says no to', () => {
    const bad: unknown[] = [
      [], {}, { topics: [{}] }, { topics: [{ title: 'A', x: 4 }] }, { topics: [{ title: 'A', tasks: [{ min: 4 }] }] },
      { topics: [{ title: 'A', tasks: [{ text: 'a', at: '1,2' }] }] }, { topics: [{ title: 'A', tasks: [{ text: 'a', when: '2026-02-30T10:00' }] }] },
      { topics: [{ title: 'A', tasks: [{ text: 'a', after: ['b'] }, { text: 'b', after: ['a'] }] }] }, { habits: 5 }, { events: { refs: [''] } },
    ];
    for (const b of bad) expect(validatePlan(b), JSON.stringify(b)).not.toEqual([]);
    expect(validatePlan({ topics: [{ title: 'Only a title' }] })).toEqual([]);
    expect(validatePlan({ habits: 'Reading' })).toEqual([]);
  });
});

describe('the instructions hold together', () => {
  const main = readDoc('claude/CLAUDE.md');

  it('every skill is in the index, and every linked skill is there', () => {
    const linked = new Set([...main.matchAll(/\]\(skills\/([\w-]+\.md)\)/g)].map((m) => m[1]!));
    expect([...linked].sort()).toEqual(readdirSync(resolve(ROOT, 'claude/skills')).sort());
    for (const f of FILES) for (const m of readDoc(f).matchAll(/(?:\(|`)(?:skills\/)?([a-z-]+\.md)(?:\)|`)/g)) {
      expect(existsSync(resolve(ROOT, 'claude/skills', m[1]!)), `${f} names ${m[1]}`).toBe(true);
    }
  });

  it('the main file says enough on its own: the orb can run krnl but cannot open the skills (askClaude.ts)', () => {
    for (const word of ['## The canvas is a picture', '**Decide, in this order**', 'krnl arrange show', 'krnl arrange check', '"after"', '"when"', '"events"', '"habits"', '"kind"', '"note"']) expect(main).toContain(word);
  });

  it('it stays as short as it was before it taught the canvas (598 lines)', () => {
    expect(main.split('\n').length).toBeLessThanOrEqual(598);
  });

  it('what is said aloud has no ids, sizes or places in it', () => {
    const replies = FILES.flatMap((f) => [...readDoc(f).matchAll(/\*{0,2}Reply:\*{0,2} "([^\n]*)"/g)].map((m) => m[1]!));
    expect(replies.length).toBeGreaterThan(12);
    for (const r of replies) expect(r).not.toMatch(/\b\d+ ?px\b|\d+\s?[x×,]\s?\d+ ?(?:px)?\b|\b[0-9a-f]{4,}-|\bJSON\b|\bkrnl\b/i);
  });
});
