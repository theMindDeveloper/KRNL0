// `krnl arrange` as docs/06-requirements/canvas-arrange.md describes it: its
// commands and flags, and the plan's JSON. The instructions in claude/ and the
// evaluation set are held against this.

/** Used until the `arrange` group is in the command registry; then the registry is asked, and must say the same. (`--board <ref>`, which every one takes, is not taught.) */
export const ARRANGE_COMMANDS: Readonly<Record<string, readonly string[]>> = {
  show: ['json'],
  plan: ['file', 'dry', 'json'],
  tidy: ['all', 'topics', 'dry', 'json'],
  check: ['json'],
  put: ['frame', 'json'],
};
/** Flags the contract adds to commands that are there already. */
export const ADDED_FLAGS: Readonly<Record<string, readonly string[]>> = { 'task add': ['frame'] };

export interface PlanTask { text?: string; ref?: string; min?: number; kind?: string; after?: string[]; when?: string }
export interface PlanTopic { title: string; color?: string; note?: string; tasks?: PlanTask[] }
export interface Plan { topics?: PlanTopic[]; events?: { title?: string; refs?: string[] }; habits?: string[] }

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isName = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isNames = (v: unknown): v is string[] => Array.isArray(v) && v.every(isName);

const realDateTime = (v: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const at = new Date(Date.UTC(y, mo - 1, d, h, mi));
  return at.getUTCMonth() === mo - 1 && at.getUTCDate() === d && h < 24 && mi < 60;
};

// >>> SWITCH HERE once src/shared/arrange is merged: the lead replaces this
// >>> validator by the engine's own `parsePlan` (same answer: a list of errors,
// >>> empty = fine). Everything that validates a plan in these tests calls it.
/** What is wrong with a plan, in words. Empty = it matches the contract. */
export function validatePlan(v: unknown): string[] {
  const e: string[] = [];
  const keys = (o: Obj, allowed: string[], where: string): void => {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) e.push(`${where}: unknown field "${k}"`);
  };
  if (!isObj(v)) return ['a plan is a JSON object'];
  keys(v, ['topics', 'events', 'habits'], 'plan');
  if (v['topics'] === undefined && v['events'] === undefined && v['habits'] === undefined) e.push('the plan is empty');

  const topics = v['topics'] ?? [];
  if (!Array.isArray(topics)) return [...e, 'topics: a list'];
  topics.forEach((t: unknown, i) => {
    const at = `topics[${i}]`;
    if (!isObj(t)) { e.push(`${at}: an object`); return; }
    keys(t, ['title', 'color', 'note', 'tasks'], at);
    if (!isName(t['title'])) e.push(`${at}: needs a title`);
    if (t['color'] !== undefined && !isName(t['color'])) e.push(`${at}.color: a colour name`);
    if (t['note'] !== undefined && typeof t['note'] !== 'string') e.push(`${at}.note: text`);
    const tasks = t['tasks'] ?? [];
    if (!Array.isArray(tasks)) { e.push(`${at}.tasks: a list`); return; }
    tasks.forEach((k: unknown, j) => {
      const w = `${at}.tasks[${j}]`;
      if (!isObj(k)) { e.push(`${w}: an object`); return; }
      keys(k, ['text', 'ref', 'min', 'kind', 'after', 'when'], w);
      if (!isName(k['text']) && !isName(k['ref'])) e.push(`${w}: needs a text or a ref`);
      if (k['min'] !== undefined && !(typeof k['min'] === 'number' && k['min'] > 0)) e.push(`${w}.min: minutes above 0`);
      if (k['kind'] !== undefined && !isName(k['kind'])) e.push(`${w}.kind: a label`);
      if (k['after'] !== undefined && !isNames(k['after'])) e.push(`${w}.after: a list of names`);
      if (k['when'] !== undefined && !(typeof k['when'] === 'string' && realDateTime(k['when']))) e.push(`${w}.when: YYYY-MM-DDTHH:MM`);
    });
  });

  const ev = v['events'];
  if (ev !== undefined) {
    if (!isObj(ev)) e.push('events: an object');
    else {
      keys(ev, ['title', 'refs'], 'events');
      if (ev['title'] !== undefined && typeof ev['title'] !== 'string') e.push('events.title: text');
      if (ev['refs'] !== undefined && !isNames(ev['refs'])) e.push('events.refs: a list of names');
    }
  }
  if (v['habits'] !== undefined && !isNames(v['habits'])) e.push('habits: a list of names');
  if (e.length === 0) {
    const circle = circleIn(v as Plan);
    if (circle) e.push(`a circle: ${circle.join(' → ')}`);
  }
  return e;
}

export const nameOf = (t: PlanTask): string => (t.text ?? t.ref ?? '').trim();
export const tasksOf = (p: Plan): PlanTask[] => (p.topics ?? []).flatMap((t) => t.tasks ?? []);

/** Names in `after` that are no task of this plan: they have to exist on the board. */
export function outsideRefs(p: Plan): string[] {
  const own = new Set(tasksOf(p).map(nameOf));
  return [...new Set(tasksOf(p).flatMap((t) => t.after ?? []).filter((a) => !own.has(a)))];
}

function circleIn(p: Plan): string[] | null {
  const after = new Map(tasksOf(p).map((t) => [nameOf(t), t.after ?? []]));
  const done = new Set<string>();
  const walk = (n: string, path: string[]): string[] | null => {
    if (path.includes(n)) return [...path.slice(path.indexOf(n)), n];
    if (done.has(n)) return null;
    for (const a of after.get(n) ?? []) { const c = walk(a, [...path, n]); if (c) return c; }
    done.add(n);
    return null;
  };
  for (const n of after.keys()) { const c = walk(n, []); if (c) return c; }
  return null;
}
