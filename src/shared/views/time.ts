// Wall-clock time in the owner's time zone. The server often runs in UTC
// (Docker), and boards keep local times ("2026-12-03T14:30"), so every date
// the engine reads or writes goes through these two functions, never through
// the process's own zone.

export interface Wall {
  /** YYYY-MM-DD */
  ymd: string;
  /** Minutes since local midnight. */
  min: number;
  /** "YYYY-MM-DDTHH:MM", comparable with board times. */
  iso: string;
  /** ISO weekday, 1 = Monday … 7 = Sunday. */
  dow: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });
    fmtCache.set(tz, f);
  }
  return f;
}

/** True when `tz` is a time zone this runtime knows. */
export function isTimeZone(tz: string): boolean {
  try { formatter(tz); return true; } catch { return false; }
}

const DOW: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const pad = (n: number) => String(n).padStart(2, '0');

export function wallAt(ms: number, tz: string): Wall {
  const parts: Record<string, string> = {};
  for (const p of formatter(tz).formatToParts(new Date(ms))) parts[p.type] = p.value;
  const ymd = `${parts.year}-${parts.month}-${parts.day}`;
  const h = Number(parts.hour) % 24;
  const m = Number(parts.minute);
  return { ymd, min: h * 60 + m, iso: `${ymd}T${pad(h)}:${pad(m)}`, dow: DOW[parts.weekday ?? 'Mon'] ?? 1 };
}

/** Epoch ms of a wall time in `tz` (minutes may pass 1440: the next day). A time
 *  that does not exist (the spring-forward hour) lands just after the gap. */
export function wallToMs(ymd: string, min: number, tz: string): number {
  const [y, mo, d] = ymd.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, mo - 1, d, 0, min);
  // Two rounds of "how far off is the zone at this instant" settle DST edges.
  let ms = guess;
  for (let i = 0; i < 2; i++) {
    const w = wallAt(ms, tz);
    const [wy, wmo, wd] = w.ymd.split('-').map(Number) as [number, number, number];
    const asUtc = Date.UTC(wy, wmo - 1, wd, 0, w.min);
    ms += guess - asUtc;
  }
  return ms;
}

/** `ymd` moved by `n` days (calendar arithmetic, no zone). */
export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** ISO weekday of a date: 1 = Monday … 7 = Sunday. */
export function isoDow(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return js === 0 ? 7 : js;
}

/** ISO week number. */
export function isoWeek(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const yearStart = Date.UTC(t.getUTCFullYear(), 0, 1);
  return Math.ceil(((t.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

export const hhmm = (min: number): string => `${pad(Math.floor(((min % 1440) + 1440) % 1440 / 60))}:${pad(((min % 60) + 60) % 60)}`;

/** "14:30" → 870, or null. */
export function parseHHMM(s: string | undefined | null): number | null {
  if (typeof s !== 'string' || !/^\d{2}:\d{2}$/.test(s)) return null;
  const h = Number(s.slice(0, 2));
  const m = Number(s.slice(3, 5));
  return h < 24 && m < 60 ? h * 60 + m : null;
}

/** Minutes of a board time "YYYY-MM-DDTHH:MM" when it is on `ymd`, else null. */
export function minOnDay(isoLocal: string | undefined | null, ymd: string): number | null {
  if (typeof isoLocal !== 'string' || isoLocal.slice(0, 10) !== ymd) return null;
  return parseHHMM(isoLocal.slice(11, 16));
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const dayName = (dow: number): string => DAYS[(dow - 1 + 7) % 7] ?? '';
export const monthName = (ymd: string): string => MONTHS[Number(ymd.slice(5, 7)) - 1] ?? '';
export const dayNum = (ymd: string): number => Number(ymd.slice(8, 10));

/** "1h 40m", "25m", "0m". */
export function durationLabel(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m}m`;
  return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
}
