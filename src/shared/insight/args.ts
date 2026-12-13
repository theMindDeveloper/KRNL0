// Flags and ranges for the read standard (analytics-cli.md §2.2, F3). Pure.

import { addDaysYMD, isValidYMD } from '../ymd';
import { localTz, type ReadRange } from './envelope';

/** Flags that never take a value. */
const BOOL_FLAGS = new Set(['json', 'csv', 'compare', 'yes', 'find', 'wait', 'open', 'done', 'all']);

export function flagOf(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i >= 0 && i + 1 < args.length && !args[i + 1]!.startsWith('--')) return args[i + 1];
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : undefined;
}

export const hasFlag = (args: readonly string[], name: string): boolean => args.includes(`--${name}`);

export function positionals(args: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a.startsWith('--')) {
      if (!a.includes('=') && !BOOL_FLAGS.has(a.slice(2)) && i + 1 < args.length && !args[i + 1]!.startsWith('--')) i++;
      continue;
    }
    out.push(a);
  }
  return out;
}

/** "a,b, c" → ['a','b','c'] (lower-cased when `lower`). */
export function listFlag(args: readonly string[], name: string, lower = false): string[] | undefined {
  const v = flagOf(args, name);
  if (v === undefined) return undefined;
  const parts = v.split(',').map((s) => s.trim()).filter(Boolean);
  return lower ? parts.map((s) => s.toLowerCase()) : parts;
}

export function intFlag(args: readonly string[], name: string, min: number, max: number): number | string | undefined {
  const v = flagOf(args, name);
  if (v === undefined) return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : `--${name} must be a whole number, ${min}–${max}`;
}

const DOWS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** today, yesterday, tomorrow, mon…sun (the last one, today included) or YYYY-MM-DD. */
export function resolveDay(word: string, today: string): string | null {
  const w = word.trim().toLowerCase();
  if (w === 'today') return today;
  if (w === 'yesterday') return addDaysYMD(today, -1);
  if (w === 'tomorrow') return addDaysYMD(today, 1);
  const i = DOWS.indexOf(w.slice(0, 3));
  if (i >= 0 && w.length >= 3) {
    const js = new Date(`${today}T00:00:00`).getDay();
    const todayIdx = (js + 6) % 7;
    return addDaysYMD(today, -((todayIdx - i + 7) % 7));
  }
  return isValidYMD(w) ? w : null;
}

export function daysBetween(from: string, to: string): number {
  const a = new Date(`${from}T12:00:00`).getTime();
  const b = new Date(`${to}T12:00:00`).getTime();
  return Math.round((b - a) / 86_400_000) + 1;
}

export const MAX_RANGE_DAYS = 366;

export interface RangeChoice {
  range: ReadRange;
  /** The period of the same length just before (`--compare`). */
  prev: ReadRange | null;
}

/**
 * The range of a read: `--date D`, `--from/--to`, `--range N` or the default
 * (last `dfltDays` days, or just today when `dfltDays` is 1). Returns a
 * message when the input is wrong (exit 1).
 */
export function rangeOf(args: readonly string[], today: string, dfltDays: number, opts: { maxDays?: number; tz?: string } = {}): RangeChoice | string {
  const tz = opts.tz ?? localTz();
  const maxDays = opts.maxDays ?? MAX_RANGE_DAYS;
  const mk = (from: string, to: string): ReadRange => ({ from, to, days: daysBetween(from, to), tz });
  let from: string;
  let to: string;
  const date = flagOf(args, 'date');
  const f = flagOf(args, 'from');
  const t = flagOf(args, 'to');
  const n = flagOf(args, 'range') ?? flagOf(args, 'days');
  if (date !== undefined) {
    const d = resolveDay(date, today);
    if (!d) return `--date must be YYYY-MM-DD, today, yesterday or a weekday (got "${date}")`;
    from = d; to = d;
  } else if (f !== undefined || t !== undefined) {
    const a = f === undefined ? null : resolveDay(f, today);
    const b = t === undefined ? today : resolveDay(t, today);
    if (f === undefined || !a) return `--from must be YYYY-MM-DD, today, yesterday or a weekday${f === undefined ? ' (give --from with --to)' : ` (got "${f}")`}`;
    if (!b) return `--to must be YYYY-MM-DD, today, yesterday or a weekday (got "${t}")`;
    if (a > b) return `--from (${a}) must be on or before --to (${b})`;
    from = a; to = b;
  } else if (n !== undefined) {
    const k = Number(n);
    if (!Number.isInteger(k) || k < 1 || k > 365) return '--range must be a whole number of days, 1–365';
    from = addDaysYMD(today, -(k - 1)); to = today;
  } else {
    from = addDaysYMD(today, -(dfltDays - 1)); to = today;
  }
  const range = mk(from, to);
  if (range.days > maxDays) return `that range is ${range.days} days; this read takes at most ${maxDays}`;
  const prev = hasFlag(args, 'compare') ? mk(addDaysYMD(from, -range.days), addDaysYMD(from, -1)) : null;
  return { range, prev };
}

/** --limit (default 50, max 500) and --offset. */
export function pagingOf(args: readonly string[], dflt = 50): { limit: number; offset: number } | string {
  const l = intFlag(args, 'limit', 1, 500);
  if (typeof l === 'string') return l;
  const o = intFlag(args, 'offset', 0, 1_000_000);
  if (typeof o === 'string') return o;
  return { limit: l ?? dflt, offset: o ?? 0 };
}
