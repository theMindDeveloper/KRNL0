// The read standard (Decision 74, docs/06-requirements/analytics-cli.md §2.3,
// §2.4, §2.9). Every analytics-style read builds one envelope; `--json` prints
// it, the text form is rendered from the same object. Pure.

import { unitOf } from './glossary';

export const READ_SCHEMA = 'krnl.read/1';

/** Lists are cut at a whole row past this many characters (F20). */
export const MAX_LIST_CHARS = 16_000;
export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 500;
/** Briefs (F20). */
export const BRIEF_MAX_LINES = 60;
export const BRIEF_MAX_CHARS = 4_000;
/** Decision 74 F20: a --json brief stays within this many characters on any day and data. */
export const BRIEF_JSON_MAX_CHARS = 8_000;

export interface ReadRange {
  from: string;
  to: string;
  days: number;
  tz: string;
}

export interface Truncated {
  shown: number;
  total: number;
  next: string;
}

export interface ReadEnvelope<T = unknown> {
  schema: typeof READ_SCHEMA;
  command: string;
  range: ReadRange | null;
  generatedAt: string;
  sources: Record<string, string>;
  demo: boolean;
  data: T;
  units: Record<string, string>;
  notes: string[];
  more: string[];
  truncated: Truncated | null;
}

/** The system time zone's name (or "local" when the runtime does not say). */
export function localTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'local';
  } catch {
    return 'local';
  }
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** ISO 8601 with the local offset: 2026-12-10T10:00:00+01:00. */
export function isoLocal(ms: number): string {
  const d = new Date(ms);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** "HH:MM" local. */
export function hmLocal(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Units of every numeric field found in `data` (walks objects and arrays). */
export function unitsOf(data: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (v: unknown, depth: number): void => {
    if (depth > 6 || v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      for (const x of v.slice(0, 20)) walk(x, depth + 1);
      return;
    }
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x === 'number') {
        const u = unitOf(k);
        if (u) out[k] = u;
      } else walk(x, depth + 1);
    }
  };
  walk(data, 0);
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/** Numeric fields in `data` with no glossary entry (the F4 test uses it). */
export function fieldsWithoutUnit(data: unknown): string[] {
  const missing = new Set<string>();
  const walk = (v: unknown): void => {
    if (v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) { for (const x of v) walk(x); return; }
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x === 'number') { if (!unitOf(k)) missing.add(k); } else walk(x);
    }
  };
  walk(data);
  return [...missing].sort();
}

export interface EnvelopeInput<T> {
  command: string;
  range: ReadRange | null;
  now: number;
  data: T;
  sources?: Record<string, string>;
  demo?: boolean;
  notes?: string[];
  more?: string[];
  truncated?: Truncated | null;
}

export function envelope<T>(i: EnvelopeInput<T>): ReadEnvelope<T> {
  return {
    schema: READ_SCHEMA,
    command: i.command,
    range: i.range,
    generatedAt: isoLocal(i.now),
    sources: i.sources ?? {},
    demo: i.demo ?? false,
    data: i.data,
    units: unitsOf(i.data),
    notes: i.notes ?? [],
    more: i.more ?? [],
    truncated: i.truncated ?? null,
  };
}

/**
 * A page of rows: `limit` rows from `offset`, then cut at a whole row once the
 * JSON passes MAX_LIST_CHARS. `next` is the same command with the next offset.
 */
export function pageRows<R>(rows: readonly R[], limit: number, offset: number, command: string): { rows: R[]; truncated: Truncated | null } {
  const lim = Math.max(1, Math.min(MAX_LIMIT, Math.floor(limit)));
  const off = Math.max(0, Math.floor(offset));
  const slice = rows.slice(off, off + lim);
  let size = 2;
  let n = 0;
  for (const r of slice) {
    const s = JSON.stringify(r).length + 1;
    if (n > 0 && size + s > MAX_LIST_CHARS) break;
    size += s;
    n++;
  }
  const shown = slice.slice(0, n);
  const end = off + shown.length;
  if (end >= rows.length) return { rows: shown, truncated: null };
  const base = command.replace(/\s--offset(?:=|\s+)\S+/g, '').trim();
  return { rows: shown, truncated: { shown: shown.length, total: rows.length, next: `${base} --offset ${end}` } };
}

/** CSV of rows (header from the first row's keys; arrays joined with ";"). */
export function toCsv(rows: ReadonlyArray<Record<string, unknown>>): string {
  if (rows.length === 0) return '';
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown): string => {
    if (v === null || v === undefined) return '';
    const s = Array.isArray(v) ? v.join(';') : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n');
}

/** Keep only `fields` (in that order) of each row; unknown names are ignored. */
export function pickFields<R extends Record<string, unknown>>(rows: readonly R[], fields: readonly string[] | undefined): Array<Record<string, unknown>> {
  if (!fields || fields.length === 0) return rows as Array<Record<string, unknown>>;
  return rows.map((r) => Object.fromEntries(fields.filter((f) => f in r).map((f) => [f, r[f]])));
}

/**
 * The text form (§2.4): a title with the range and time zone, `##` sections of
 * lines, notes, and the drill-down commands last.
 */
export function renderText(env: ReadEnvelope, title: string, sections: ReadonlyArray<{ title: string; lines: readonly string[] }>): string {
  const r = env.range;
  const head = r ? `# ${title} · ${r.from === r.to ? r.from : `${r.from} → ${r.to}`} (${r.days} day${r.days === 1 ? '' : 's'}, ${r.tz})` : `# ${title}`;
  const out: string[] = [head];
  if (env.demo) out.push('DEMO DATA: made-up numbers, not yours.');
  for (const n of env.notes) out.push(`note: ${n}`);
  for (const s of sections) {
    if (s.lines.length === 0) continue;
    out.push(`## ${s.title}`, ...s.lines.map((l) => `  ${l}`));
  }
  if (env.truncated) out.push(`(${env.truncated.shown} of ${env.truncated.total} shown; more: ${env.truncated.next})`);
  if (env.more.length) out.push('## More', ...env.more.map((m) => `  ${m}`));
  return out.join('\n');
}

/** "1h05", "45m". */
export function fmtMin(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h${pad(m % 60)}`;
}
