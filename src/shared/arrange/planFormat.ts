// What an assistant may send to `krnl arrange plan`, checked before anything is
// made. Every mistake is said at once and in words: the reader is a program
// that will write the plan again.

import { BLOCK_COLORS } from '../blockColors';
import { normalizeScheduleAt } from '../scheduleAt';

export interface PlanTask {
  text?: string;
  ref?: string;
  min?: number;
  kind?: string;
  after: string[];
  when?: string;
}
export interface PlanTopic { title: string; color?: string; note?: string; tasks: PlanTask[] }
export interface Plan {
  topics: PlanTopic[];
  events: { title: string; refs: string[] } | null;
  habits: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parsePlan(json: unknown): { ok: true; plan: Plan } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const say = (m: string): void => { errors.push(m); };
  const only = (o: Obj, keys: readonly string[], where: string): void => {
    for (const k of Object.keys(o)) if (!keys.includes(k)) say(`${where} has an unknown field "${k}" (allowed: ${keys.join(', ')})`);
  };
  const word = (v: unknown, where: string): string | undefined => {
    if (v === undefined || v === null) return undefined;
    if (typeof v !== 'string' || !v.trim()) { say(`${where} must be text`); return undefined; }
    return v.trim();
  };
  const words = (v: unknown, where: string): string[] => {
    if (v === undefined || v === null) return [];
    const list = typeof v === 'string' ? [v] : v;
    if (!Array.isArray(list)) { say(`${where} must be a list of names`); return []; }
    return [...new Set(list.map((x, i) => word(x, `${where}[${i}]`)).filter((x): x is string => !!x))];
  };

  if (!isObj(json)) return { ok: false, errors: ['a plan is a JSON object with "topics", "events" or "habits"'] };
  only(json, ['topics', 'events', 'habits'], 'the plan');

  const topics: PlanTopic[] = [];
  if (json['topics'] !== undefined && !Array.isArray(json['topics'])) say('topics must be a list');
  for (const [i, t] of (Array.isArray(json['topics']) ? (json['topics'] as unknown[]) : []).entries()) {
    const at = `topics[${i}]`;
    if (!isObj(t)) { say(`${at} must be an object with a "title"`); continue; }
    only(t, ['title', 'color', 'note', 'tasks'], at);
    const title = word(t['title'], `${at}.title`);
    if (!title) { if (t['title'] === undefined) say(`${at} needs a "title"`); continue; }
    const topic: PlanTopic = { title, tasks: [] };
    const color = word(t['color'], `"${title}".color`);
    if (color) {
      const hit = BLOCK_COLORS.find((c) => c.id === color.toLowerCase() || c.label.toLowerCase() === color.toLowerCase());
      if (hit) topic.color = hit.id;
      else if (color.toLowerCase() === 'neutral') topic.color = 'neutral';
      else say(`"${title}": "${color}" is not a colour (${BLOCK_COLORS.map((c) => c.id).join(', ')}, neutral)`);
    }
    const note = word(t['note'], `"${title}".note`);
    if (note) topic.note = note;
    if (t['tasks'] !== undefined && !Array.isArray(t['tasks'])) say(`"${title}".tasks must be a list`);
    for (const [k, raw] of (Array.isArray(t['tasks']) ? (t['tasks'] as unknown[]) : []).entries()) {
      const where = `"${title}".tasks[${k}]`;
      // A bare text is a task with nothing else to say about it.
      const x = typeof raw === 'string' ? { text: raw } : raw;
      if (!isObj(x)) { say(`${where} must be an object with a "text" or a "ref"`); continue; }
      only(x, ['text', 'ref', 'min', 'kind', 'after', 'when'], where);
      const text = word(x['text'], `${where}.text`);
      const ref = word(x['ref'], `${where}.ref`);
      if (!text && !ref) { if (x['text'] === undefined && x['ref'] === undefined) say(`${where} needs a "text" (a new task) or a "ref" (one that exists)`); continue; }
      if (text && ref) say(`${where} has both "text" and "ref": give one`);
      const task: PlanTask = { after: words(x['after'], `${where}.after`), ...(ref ? { ref } : { text: text! }) };
      const min = x['min'];
      if (min !== undefined && min !== null) {
        if (typeof min === 'number' && Number.isFinite(min) && min >= 1 && min <= 480) task.min = Math.round(min);
        else say(`${where}.min must be minutes, 1 to 480`);
      }
      const kind = word(x['kind'], `${where}.kind`);
      if (kind) task.kind = kind;
      const when = word(x['when'], `${where}.when`);
      if (when) {
        const iso = normalizeScheduleAt(when.replace(/^(\d{4}-\d{2}-\d{2}) +/, '$1T'));
        if (iso) task.when = iso; else say(`${where}.when must be a day and time like 2026-12-19T14:00, got "${when}"`);
      }
      topic.tasks.push(task);
    }
    const same = topics.find((o) => o.title.toLowerCase() === title.toLowerCase());
    if (same) say(`two topics are called "${title}": put their tasks in one`);
    topics.push(topic);
  }

  let events: Plan['events'] = null;
  if (json['events'] !== undefined && json['events'] !== null) {
    const e = json['events'];
    if (Array.isArray(e)) events = { title: 'Events', refs: words(e, 'events') };
    else if (isObj(e)) {
      only(e, ['title', 'refs'], 'events');
      events = { title: word(e['title'], 'events.title') ?? 'Events', refs: words(e['refs'], 'events.refs') };
    } else say('events must be { "title": "Events", "refs": ["..."] }');
    if (events && !events.refs.length) events = null;
    if (events && topics.some((t) => t.title.toLowerCase() === events!.title.toLowerCase())) say(`a topic is called "${events.title}" too: give the events another title`);
  }
  const habits = words(json['habits'], 'habits');
  if (!errors.length && !topics.length && !events && !habits.length) say('the plan is empty: give it "topics", "events" or "habits"');
  return errors.length ? { ok: false, errors } : { ok: true, plan: { topics, events, habits } };
}
