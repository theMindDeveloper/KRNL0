/** `krnl cal direction` and the Calendar menu share one setting (calendar.setDirection). */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { SysParser } from '../../../src/sys/parser';
import { calDirection } from '../../../src/sys/commands/cal';
import { calendarSetDirection } from '../../../src/renderer/components/nodes/CalendarNode/commands';
import { CalendarStateSchema, type CalendarState } from '../../../src/renderer/components/nodes/CalendarNode/types';

const base: CalendarState = { selectedDate: null, anchorDate: '2026-05-13' };
const boardFile = (): string => {
  const p = join(mkdtempSync(join(tmpdir(), 'krnl-dir-')), 'board.json');
  writeFileSync(p, JSON.stringify({ version: 1, schemaVersion: 2, savedAt: '', viewport: { x: 0, y: 0, zoom: 1 }, edges: [], nodes: [{ id: 'mother-calendar', kind: 'calendar', isMother: true, position: { x: 0, y: 0 }, state: base, config: { view: 'week' } }] }));
  return p;
};

describe('calendar direction', () => {
  it('takes the two words and nothing else', () => {
    expect(calendarSetDirection(base, { direction: 'rows' }).direction).toBe('rows');
    expect(calendarSetDirection({ ...base, direction: 'rows' }, { direction: 'columns' }).direction).toBe('columns');
    expect(calendarSetDirection(base, { direction: 'sideways' })).toBe(base);
  });
  it('an older board without it is still valid', () => {
    expect(CalendarStateSchema.safeParse(base).success).toBe(true);
    expect(CalendarStateSchema.safeParse({ ...base, direction: 'rows' }).success).toBe(true);
    expect(CalendarStateSchema.safeParse({ ...base, direction: 'up' }).success).toBe(false);
  });
  it('parses krnl cal direction', () => {
    expect(SysParser.parse(['cal', 'direction', 'rows'])).toEqual({ kind: 'cal', sub: 'direction', direction: 'rows', json: false });
    expect(SysParser.parse(['cal', 'direction', '--json'])).toEqual({ kind: 'cal', sub: 'direction', direction: undefined, json: true });
  });
  it('says which it is, changes it, and refuses anything else', () => {
    const boardPath = boardFile();
    let changed = 0;
    const ctx = { boardPath, onBoardChanged: () => { changed += 1; } } as never;
    expect(calDirection(ctx, undefined).message).toContain('columns');
    expect(calDirection(ctx, 'rows')).toMatchObject({ ok: true, data: { direction: 'rows' } });
    expect(changed).toBe(1);
    expect((JSON.parse(readFileSync(boardPath, 'utf8')) as { nodes: Array<{ state: CalendarState }> }).nodes[0]!.state.direction).toBe('rows');
    expect(JSON.parse(calDirection(ctx, undefined, true).message)).toEqual({ direction: 'rows' });
    expect(calDirection(ctx, 'down').ok).toBe(false);
  });
});
