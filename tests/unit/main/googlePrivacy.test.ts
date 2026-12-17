/** Decision 73 / calendar-sync F23, NF10 — Google Calendar data never reaches an AI tool through `krnl`. */
import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { seedBoard } from '../../../src/main/persistence/board';
import { SysFacade } from '../../../src/sys/SysFacade';
import { claudeArgs } from '../../../src/main/assistant/askClaude';
import type { CalendarLinksPort, ConnectResult, LinkRow } from '../../../src/shared/calsync/port';
import { GOOGLE_CALENDAR_LABEL, googleDataOf, hideGoogleInText, hideGoogleInValue } from '../../../src/shared/calsync/googlePrivacy';

vi.mock('electron', () => ({
  app: { getName: vi.fn(() => 'krnl0-test'), getAppPath: vi.fn(() => tmpdir()), on: vi.fn() },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

const GOOGLE_TEXTS = ['Dentist appointment', 'Dr. Lee practice', 'Family', 'Standup sync', 'Meeting room 4'];

const routine = (id: string, name: string, day: number, at: string, extra: Record<string, unknown> = {}) => ({
  id, name, createdAt: '2026-12-01T08:00:00.000Z', log: [], archived: false, color: 'acid', kind: 'routine',
  schedule: { kind: 'weekly', days: [day], timeOfDay: at, durationMin: 30 }, startsOn: '2026-12-01', ...extra,
});

/** A board with a Google calendar, a two-way KRNL0 calendar in Google, an iCalendar address link, and KRNL0's own event. */
function board(): Record<string, unknown> {
  const b = seedBoard() as unknown as { nodes: Array<{ kind: string; isMother?: boolean; state: Record<string, unknown> }> } & Record<string, unknown>;
  const mother = b.nodes.find((n) => n.kind === 'habit' && n.isMother)!;
  mother.state = {
    ...mother.state,
    habits: [
      routine('h-google', 'Standup sync', 2, '09:00', { icsUid: 'abc123@google.com', place: 'Meeting room 4' }),
      routine('h-own', 'Gym session', 3, '18:00'),
    ],
  };
  b['calendarLinks'] = [
    {
      id: 'l-family', kind: 'google', account: 'owner@example.com', accountId: 'g1', remoteId: 'family@group', role: 'read', name: 'Family',
      color: 'rose', on: true, provider: 'google', timeZone: 'Europe/Berlin', device: 'd1',
      events: [{ id: 'e1', title: 'Dentist appointment', start: '2026-12-14T15:00', end: '2026-12-14T16:00', place: 'Dr. Lee practice' }],
    },
    {
      id: 'l-mirror', kind: 'google', account: 'owner@example.com', accountId: 'g1', remoteId: 'krnl0@group', role: 'mirror', name: 'KRNL0',
      color: 'moss', on: true, provider: 'google', timeZone: 'Europe/Berlin', device: 'd1', events: [],
      map: [
        { id: 'abc123@google.com', key: 'e:h-google', ref: 'r1', l: 'x', r: 'y' },
        { id: 'h-own@krnl0', key: 'e:h-own', ref: 'r2', l: 'x', r: 'y' },
      ],
    },
    {
      id: 'l-work', kind: 'ics', role: 'read', name: 'Work address', color: 'teal', on: true, provider: 'link', timeZone: 'Europe/Berlin', device: 'd1',
      events: [{ id: 'w1', title: 'Team call', start: '2026-12-15T10:00', end: '2026-12-15T10:30' }],
    },
  ];
  return b;
}

function boardFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'krnl-gpriv-'));
  const p = join(dir, 'board.json');
  writeFileSync(p, JSON.stringify(board()));
  return p;
}

const noGoogle = (text: string) => { for (const t of GOOGLE_TEXTS) expect(text).not.toContain(t); };

function fakePort(rows: LinkRow[], listed: ConnectResult): CalendarLinksPort {
  const nope = async () => ({ ok: false as const, message: 'not here' });
  return {
    connectApple: async () => ({ ok: false, reason: 'signIn', message: 'no' }),
    connectCalDav: async () => ({ ok: false, reason: 'signIn', message: 'no' }),
    connectGoogle: async () => listed,
    accountCalendars: async () => listed,
    addAccountCalendars: async () => ({ ok: true, message: 'added' }),
    accounts: () => [],
    signOut: async () => ({ ok: true, message: 'signed out' }),
    nudge: () => {},
    preview: async () => ({ ok: false, reason: 'notAddress', message: 'no' }),
    add: nope, set: nope, remove: nope,
    check: async () => ({ ok: true, message: 'checked' }),
    list: () => rows,
  };
}

describe('Decision 73 — krnl leaves Google Calendar data out', () => {
  it('board show --json has no Google event, place or calendar name; KRNL0 and address links stay', async () => {
    const res = await new SysFacade({ boardPath: boardFile() }).run(['board', 'show', '--json']);
    expect(res.ok).toBe(true);
    noGoogle(res.message!);
    noGoogle(JSON.stringify(res.data));
    expect(res.message).toContain('Gym session');
    expect(res.message).toContain('Team call');
    const links = (JSON.parse(res.message!) as { calendarLinks: Array<{ id: string; name: string; events: unknown[] }> }).calendarLinks;
    expect(links.find((l) => l.id === 'l-family')).toMatchObject({ name: GOOGLE_CALENDAR_LABEL, events: [] });
    expect(links.find((l) => l.id === 'l-work')!.events).toHaveLength(1);
  });

  it('a text line about a Google event is left out with a note', async () => {
    const res = await new SysFacade({ boardPath: boardFile() }).run(['routine', 'list']);
    expect(res.ok).toBe(true);
    noGoogle(res.message!);
    expect(res.message).toContain('Gym session');
    expect(res.message).toMatch(/from Google Calendar not shown/);
  });

  it('the window (sys:run) still sees everything', async () => {
    const res = await new SysFacade({ boardPath: boardFile(), showGoogleData: true }).run(['board', 'show', '--json']);
    for (const t of GOOGLE_TEXTS) expect(res.message).toContain(t);
  });

  it('cal links names a Google calendar "Google calendar"', async () => {
    const rows = (board()['calendarLinks'] as LinkRow[]).map((l) => ({ ...l, here: true }));
    const port = fakePort(rows, { ok: false, reason: 'signIn', message: 'no' });
    const text = await new SysFacade({ boardPath: boardFile(), calendars: port }).run(['cal', 'links']);
    noGoogle(text.message!);
    expect(text.message).toContain(GOOGLE_CALENDAR_LABEL);
    expect(text.message).toContain('Work address');
    const json = await new SysFacade({ boardPath: boardFile(), calendars: port }).run(['cal', 'links', '--json']);
    noGoogle(json.message!);
  });

  it('calendar names a Google sign-in lists are hidden before they are on the board', async () => {
    const listed: ConnectResult = {
      ok: true, accountId: 'g2', account: 'owner@example.com', provider: 'google', sending: false,
      calendars: [{ id: 'c1', name: 'Book club' }, { id: 'c2', name: 'Kids school' }],
    };
    const facade = new SysFacade({ boardPath: boardFile(), calendars: fakePort([], listed) });
    const res = await facade.run(['cal', 'link', 'google', '--calendars', 'Nope']);
    expect(res.message).not.toContain('Book club');
    expect(res.message).not.toContain('Kids school');
    expect(res.message).toContain(GOOGLE_CALENDAR_LABEL);
  });

  it('the assistant beside the board gets only Bash, limited to krnl, with none of the owner\'s settings or connectors', () => {
    const args = claudeArgs();
    const after = (flag: string, n = 1) => args.slice(args.indexOf(flag) + 1, args.indexOf(flag) + 1 + n);
    expect(after('--tools')).toEqual(['Bash']);
    expect(after('--permission-mode')).toEqual(['dontAsk']);
    expect(after('--setting-sources')).toEqual(['project']);
    expect(args).toContain('--strict-mcp-config');
    expect(args).not.toContain('--mcp-config');
    expect(after('--allowedTools')).toEqual(['Bash(krnl:*)']);
    expect(after('--disallowedTools', 2)).toEqual(['Read(//**)', 'Read(~/**)']);
    // That rule also hides CLAUDE.md from Claude Code (2.1.337), so it is handed over (0.22.1).
    expect(after('--append-system-prompt-file', 1)).toEqual(['CLAUDE.md']);
  });
});

describe('googlePrivacy (pure)', () => {
  it('finds Google data: link names and events, and events made on Google\'s side only', () => {
    const g = googleDataOf(board());
    expect(g.calendarNames).toEqual(['Family']);
    expect(g.eventTexts).toEqual(expect.arrayContaining(['Dentist appointment', 'Dr. Lee practice', 'Standup sync', 'Meeting room 4']));
    expect(g.eventTexts).not.toContain('Gym session');
    expect(g.eventTexts).not.toContain('Team call');
    expect([...g.habitIds]).toEqual(['h-google']);
  });

  it('matches whole words only, and leaves one-letter texts alone', () => {
    const g = googleDataOf({ calendarLinks: [{ kind: 'google', role: 'read', name: 'Gc', events: [{ title: 'Gym' }, { title: 'x' }] }] });
    expect(g.eventTexts).toEqual(['Gym']);
    expect(hideGoogleInText('Gymnastics at 9\nGym at 10\nx marks', g)).toBe('Gymnastics at 9\nx marks\n(1 line from Google Calendar not shown: Google calendar data is only shown in the KRNL0 window)');
  });

  it('keeps JSON as JSON, pretty when it was pretty', () => {
    const g = { eventTexts: ['Dentist appointment'], calendarNames: [], habitIds: new Set<string>() };
    const out = hideGoogleInText(JSON.stringify([{ title: 'Dentist appointment' }, { title: 'Gym' }], null, 2), g);
    expect(JSON.parse(out)).toEqual([{ title: 'Gym' }]);
    expect(out).toContain('\n  ');
    expect(hideGoogleInValue({ note: 'see Dentist appointment' }, g)).toEqual({ note: '' });
  });

  it('a board without Google data comes back unchanged', () => {
    const plain = seedBoard();
    const g = googleDataOf(plain);
    expect(hideGoogleInValue(plain, g)).toBe(plain);
    expect(hideGoogleInText('anything', g)).toBe('anything');
  });
});

// 0.21.1 (owner's real board): a Google event "GenAI" hid every line holding the person's own
// task "GenAI VL", so `health sessions` showed nothing but "5 lines … not shown".
describe('own words that hold a Google event title stay visible (0.21.1)', () => {
  const board = {
    calendarLinks: [{ kind: 'google', name: 'Uni', events: [{ title: 'GenAI', place: 'B 101' }] }],
    nodes: [{ kind: 'todo', isMother: true, state: { items: [{ id: 't1', text: 'GenAI VL', tag: 'Study' }] } }],
  };
  it('a line about the person’s own task is kept; a line naming the Google event is still hidden', async () => {
    const { googleDataOf, hideGoogleInText } = await import('../../../src/shared/calsync/googlePrivacy');
    const g = googleDataOf(board);
    const out = hideGoogleInText('session 10:00 GenAI VL 45 min\nGenAI 12:00 in B 101\nother line', g);
    expect(out).toContain('GenAI VL 45 min');
    expect(out).not.toContain('12:00');
    expect(out).not.toContain('B 101');
    expect(out).toContain('1 line from Google Calendar not shown');
  });
  it('in JSON, a record holding only the person’s own task is kept', async () => {
    const { googleDataOf, hideGoogleInValue } = await import('../../../src/shared/calsync/googlePrivacy');
    const g = googleDataOf(board);
    const out = hideGoogleInValue({ sessions: [{ task: 'GenAI VL', min: 45 }, { title: 'GenAI', at: '12:00' }] }, g) as { sessions: unknown[] };
    expect(out.sessions).toEqual([{ task: 'GenAI VL', min: 45 }]);
  });
  it('an own item named exactly like the Google event does not unhide the event', async () => {
    const { googleDataOf, hideGoogleInText } = await import('../../../src/shared/calsync/googlePrivacy');
    const g = googleDataOf({ ...board, nodes: [{ kind: 'todo', isMother: true, state: { items: [{ id: 't2', text: 'GenAI' }] } }] });
    expect(hideGoogleInText('GenAI 12:00', g)).not.toContain('12:00');
  });
});

describe('KRNL0’s own fields never hide a record (0.21.1)', () => {
  it('a to-do whose tag shares a word with a Google event stays; the Google event still goes', async () => {
    const { googleDataOf, hideGoogleInValue } = await import('../../../src/shared/calsync/googlePrivacy');
    const g = googleDataOf({ calendarLinks: [{ kind: 'google', name: 'Uni', events: [{ title: 'study' }] }], nodes: [] });
    const out = hideGoogleInValue([
      { id: 'a1', text: 'GenAI VL', tag: 'study', tagSource: 'auto' },
      { id: 'e1', title: 'study', startAt: '2026-12-13T10:00' },
    ], g) as Array<Record<string, unknown>>;
    expect(out).toEqual([{ id: 'a1', text: 'GenAI VL', tag: 'study', tagSource: 'auto' }]);
  });
});
