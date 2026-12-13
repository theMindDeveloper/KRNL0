// Decision 73 — Google Calendar data never reaches an AI tool.
//
// Google's Limited Use rules forbid handing Google user data to AI services
// that may train on it, and KRNL0 cannot know what an assistant does with
// what it reads. So everything KRNL0 received from the Google Calendar API is
// left out of what `krnl` prints to a terminal or an assistant: the KRNL0
// window shows it, the command line does not.
//
// What counts as Google data on a board:
//   - a Google calendar link (kind 'google'): its name and every event it
//     brought in (title, place, times);
//   - an event made on Google's side in the two-way "KRNL0" calendar: the
//     mirror's match list keys it `e:<habitId>` with a UID KRNL0 did not make
//     (KRNL0's own end in `@krnl0`).
// Calendars added by an iCalendar address or iCloud are not Google API data.
//
// Pure: no Node or Electron imports.

import type { CalendarLink } from './types';
import type { CalendarLinksPort, ConnectResult } from './port';

/** What replaces a Google calendar's name. */
export const GOOGLE_CALENDAR_LABEL = 'Google calendar';

/** The Google data of one board: event texts (a line or record holding one is left out whole) and calendar names. */
export interface GoogleData {
  /** Titles and places of Google events, and of events made on Google's side. */
  eventTexts: string[];
  /** Names of Google calendars (replaced by GOOGLE_CALENDAR_LABEL). */
  calendarNames: string[];
  /** Board events (habit ids) made on Google's side. */
  habitIds: Set<string>;
  /**
   * The person's own KRNL0 words (to-dos and tasks, their own habits and events, tags). 0.21.1:
   * a Google event called "GenAI" hid every line holding the person's own task "GenAI VL" (their
   * study sessions vanished from `health sessions`). Own words longer than a Google text are taken
   * out of a line before it is checked; one equal to a Google text is not (that would show the event).
   */
  ownTexts?: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One-letter texts are left alone: hiding every "a" would hide everything. */
const MIN_TEXT = 2;

function addText(set: Set<string>, v: unknown): void {
  if (typeof v !== 'string') return;
  const t = v.trim();
  if (t.length >= MIN_TEXT) set.add(t);
}

export function emptyGoogleData(): GoogleData {
  return { eventTexts: [], calendarNames: [], habitIds: new Set(), ownTexts: [] };
}

/** The person's own words on a board: to-do texts, their own (not Google's) habits and events, tag names. */
function ownTextsOf(board: Record<string, unknown>, googleHabitIds: Set<string>): Set<string> {
  const own = new Set<string>();
  if (!Array.isArray(board['nodes'])) return own;
  for (const n of board['nodes']) {
    if (!isObj(n) || !isObj(n['state'])) continue;
    const st = n['state'];
    if (Array.isArray(st['items'])) for (const it of st['items']) if (isObj(it)) { addText(own, it['text']); addText(own, it['tag']); }
    if (Array.isArray(st['tagLibrary'])) for (const t of st['tagLibrary']) addText(own, isObj(t) ? t['name'] : t);
    if (Array.isArray(st['habits'])) for (const h of st['habits']) if (isObj(h) && typeof h['id'] === 'string' && !googleHabitIds.has(h['id'])) addText(own, h['name']);
    addText(own, st['title']);
  }
  return own;
}

/** The Google data of a board (any shape: an unreadable board has none). */
export function googleDataOf(board: unknown, extraCalendarNames: Iterable<string> = []): GoogleData {
  const events = new Set<string>();
  const names = new Set<string>();
  for (const n of extraCalendarNames) addText(names, n);
  const habitIds = new Set<string>();
  if (!isObj(board)) return { eventTexts: [], calendarNames: [...names], habitIds, ownTexts: [] };
  const links = Array.isArray(board['calendarLinks']) ? board['calendarLinks'] : [];
  for (const l of links) {
    if (!isObj(l) || l['kind'] !== 'google') continue;
    // The two-way calendar's name ("KRNL0") is KRNL0's own, not Google's.
    if (l['role'] !== 'mirror') addText(names, l['name']);
    if (Array.isArray(l['events'])) for (const e of l['events']) if (isObj(e)) { addText(events, e['title']); addText(events, e['place']); }
    if (Array.isArray(l['map'])) {
      for (const m of l['map']) {
        if (!isObj(m) || typeof m['key'] !== 'string' || typeof m['id'] !== 'string') continue;
        if (m['key'].startsWith('e:') && !m['id'].endsWith('@krnl0')) habitIds.add(m['key'].slice(2));
      }
    }
  }
  if (habitIds.size && Array.isArray(board['nodes'])) {
    for (const n of board['nodes']) {
      if (!isObj(n) || !isObj(n['state']) || !Array.isArray(n['state']['habits'])) continue;
      for (const h of n['state']['habits']) {
        if (!isObj(h) || typeof h['id'] !== 'string' || !habitIds.has(h['id'])) continue;
        addText(events, h['name']);
        addText(events, h['place']);
        addText(events, h['note']);
      }
    }
  }
  // A Google event that shares its name with a calendar is hidden as an event (the stricter rule).
  for (const e of events) names.delete(e);
  return { eventTexts: [...events], calendarNames: [...names], habitIds, ownTexts: [...ownTextsOf(board, habitIds)] };
}

export function mergeGoogleData(a: GoogleData, b: GoogleData): GoogleData {
  const events = new Set([...a.eventTexts, ...b.eventTexts]);
  return {
    eventTexts: [...events],
    calendarNames: [...new Set([...a.calendarNames, ...b.calendarNames])].filter((n) => !events.has(n)),
    habitIds: new Set([...a.habitIds, ...b.habitIds]),
    ownTexts: [...new Set([...(a.ownTexts ?? []), ...(b.ownTexts ?? [])])],
  };
}

export function hasGoogleData(g: GoogleData): boolean {
  return g.eventTexts.length > 0 || g.calendarNames.length > 0 || g.habitIds.size > 0;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole-word matches of any of the texts (longest first; letters and digits on either side do not count). */
function matcher(texts: readonly string[]): RegExp | null {
  if (!texts.length) return null;
  const alts = [...texts].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts})(?![\\p{L}\\p{N}])`, 'gu');
}

interface Matchers { events: RegExp | null; names: RegExp | null; own?: RegExp | null }

/**
 * The person's own words that may be taken out of a line before it is checked: longer than, and
 * holding, a Google text (never one equal to it: a line naming the Google event itself stays hidden).
 */
function ownMatcher(g: GoogleData): RegExp | null {
  const events = new Set(g.eventTexts);
  const own = (g.ownTexts ?? []).filter((t) => !events.has(t) && g.eventTexts.some((e) => t.length > e.length && t.includes(e)));
  return matcher(own);
}

const hitsRaw = (re: RegExp | null, s: string) => { if (!re) return false; re.lastIndex = 0; return re.test(s); };
/** Whether a text holds a Google text outside the person's own words. */
const hits = (re: RegExp | null, s: string, own?: RegExp | null) => hitsRaw(re, own ? s.replace(own, ' ') : s);
const renamed = (re: RegExp | null, s: string) => (re ? s.replace(re, GOOGLE_CALENDAR_LABEL) : s);

/** An object that carries Google event data itself (its own strings, not its children's). */
/**
 * KRNL0's own fields: its tags, colours, kinds, ids and dates are the app's words, never Google's
 * (0.21.1: a to-do tagged "study" was dropped whole from `todo list --json` because a Google event
 * shared the word). Only text fields are checked for a Google event title.
 */
const OWN_KEYS = new Set(['tag', 'tagSource', 'tags', 'kind', 'color', 'colour', 'unit', 'status', 'role', 'source', 'view', 'mode']);
const isOwnKey = (k: string): boolean => OWN_KEYS.has(k) || /(?:^id|Id|Ids|At|On|Ms|Min|Sec)$/.test(k);

function isGoogleRecord(o: Record<string, unknown>, g: GoogleData, m: Matchers): boolean {
  if (typeof o['id'] === 'string' && g.habitIds.has(o['id'])) return true;
  for (const [k, v] of Object.entries(o)) if (!isOwnKey(k) && typeof v === 'string' && hits(m.events, v, m.own)) return true;
  return false;
}

function hideValue(v: unknown, g: GoogleData, m: Matchers): unknown {
  if (typeof v === 'string') {
    if (hits(m.events, v, m.own)) return '';
    return renamed(m.names, v);
  }
  if (Array.isArray(v)) {
    return v.filter((x) => !(isObj(x) && isGoogleRecord(x, g, m)) && !(typeof x === 'string' && hits(m.events, x, m.own))).map((x) => hideValue(x, g, m));
  }
  if (isObj(v)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = typeof x === 'string' && isOwnKey(k) ? x : hideValue(x, g, m);
    // A Google calendar keeps its row (so it can be renamed, hidden or removed) but none of its events.
    if (v['kind'] === 'google' && Array.isArray(v['events'])) out['events'] = [];
    if (v['kind'] === 'google' && Array.isArray(v['map'])) out['map'] = [];
    if (v['kind'] === 'google' && v['role'] !== 'mirror' && typeof v['name'] === 'string') out['name'] = GOOGLE_CALENDAR_LABEL;
    return out;
  }
  return v;
}

/**
 * How to hide. Calendar names ("Work", "Family") are ordinary words, so they
 * are replaced only in the calendar commands' own replies (`names`); a Google
 * calendar's row is renamed wherever it appears.
 */
export interface HideOptions { names?: boolean }

/** Any JSON value with Google's data taken out. */
export function hideGoogleInValue(v: unknown, g: GoogleData, opts: HideOptions = {}): unknown {
  if (!hasGoogleData(g)) return v;
  return hideValue(v, g, { events: matcher(g.eventTexts), names: opts.names ? matcher(g.calendarNames) : null, own: ownMatcher(g) });
}

/** A command's printed text with Google's data taken out: JSON stays JSON; a line about a Google event is left out whole. */
export function hideGoogleInText(text: string, g: GoogleData, opts: HideOptions = {}): string {
  if (!hasGoogleData(g) || !text) return text;
  const t = text.trim();
  if ((t.startsWith('{') || t.startsWith('[')) && t.length > 1) {
    try {
      const parsed: unknown = JSON.parse(t);
      const pretty = /\n\s/.test(t);
      return JSON.stringify(hideGoogleInValue(parsed, g, opts), null, pretty ? 2 : undefined);
    } catch { /* not JSON: hidden as text */ }
  }
  const m: Matchers = { events: matcher(g.eventTexts), names: opts.names ? matcher(g.calendarNames) : null, own: ownMatcher(g) };
  const lines = text.split('\n');
  const kept = lines.filter((l) => !hits(m.events, l, m.own)).map((l) => renamed(m.names, l));
  const left = lines.length - kept.length;
  if (left) kept.push(`(${left} line${left === 1 ? '' : 's'} from Google Calendar not shown: Google calendar data is only shown in the KRNL0 window)`);
  return kept.join('\n');
}

/** Whether a link holds Google API data. */
export const isGoogleLink = (l: Pick<CalendarLink, 'kind'>): boolean => l.kind === 'google';

/**
 * The calendars port, noting into `names` the Google calendars a sign-in or a
 * calendar list returns (they are Google data before they are on the board).
 */
export function noteGoogleCalendarNames(port: CalendarLinksPort, names: string[]): CalendarLinksPort {
  const note = (r: ConnectResult): ConnectResult => {
    if (r.ok && r.provider === 'google') for (const c of r.calendars) names.push(c.name);
    return r;
  };
  return {
    connectApple: (e, p) => port.connectApple(e, p),
    connectCalDav: (s, u, p) => port.connectCalDav(s, u, p),
    connectGoogle: async () => note(await port.connectGoogle()),
    accountCalendars: async (id) => note(await port.accountCalendars(id)),
    addAccountCalendars: (id, show, send) => port.addAccountCalendars(id, show, send),
    accounts: () => port.accounts(),
    signOut: (ref) => port.signOut(ref),
    nudge: () => port.nudge(),
    preview: (url) => port.preview(url),
    add: (url, opts) => port.add(url, opts),
    set: (ref, patch) => port.set(ref, patch),
    remove: (ref) => port.remove(ref),
    check: (ref) => port.check(ref),
    list: () => port.list(),
  };
}
