/**
 * `krnl view …` and `krnl service-key …` (Decision 69, views-api.md F4, F6).
 * `view` prints what another service reads through the server's Views API,
 * built here from the board on this computer (no server needed). `service-key`
 * makes, lists and deletes the read-only keys those services use, on the
 * server this computer syncs with.
 */

import { existsSync } from 'fs';
import { dirname, join } from 'path';
import type { Board } from '../../shared/types';
import { buildView, VIEW_NAMES, type TodayView, type View, type ViewName, type WeekView, type TimerView } from '../../shared/views/build';
import { boardFromDoc } from '../../shared/views/board';
import type { SyncPort } from '../../shared/sync/port';
import { viewAddress, type ServiceKeyInfo } from '../../shared/sync/serviceKeys';
import { loadBoardFrom } from '../../main/persistence/board';
import { BOARD_FILE, BOARDS_DIRNAME, readBoardsIndex, resolveBoard } from '../../main/persistence/boards';
import type { SysResult } from '../SysFacade';

const localZone = (): string => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
};

function timerLine(v: TodayView['timer']): string | null {
  if (v.status === 'idle') return null;
  const what = v.label ? ` · ${v.label}` : '';
  if (v.status === 'focus') return `timer: focus${what}${v.endsLabel ? `, ends ${v.endsLabel}` : ''}`;
  if (v.status === 'paused') return `timer: paused${what}${v.leftMin !== null ? `, ${v.leftMin} min left` : ''}`;
  if (v.status === 'break') return `timer: break${v.endsLabel ? `, ends ${v.endsLabel}` : ''}`;
  return `timer: session over${what}`;
}

function readable(v: View): string {
  const lines = [`${v.view} · ${v.date.label} · ${v.board.name}`];
  if (v.view === 'today') {
    const t = v as TodayView;
    lines.push(`plans (${t.plansCount}):`, ...t.plans.map((p) => `  ${p.time ?? (p.flag === 'overdue' ? 'late ' : '     ')} ${p.text}`));
    if (t.plansDoneCount) lines.push(`done today: ${t.plansDone.map((p) => p.text).join(', ')}`);
    lines.push(`agenda (${t.agendaCount}):`, ...t.agenda.map((a) => `  ${a.startLabel}–${a.endLabel} ${a.title}${a.place ? ` · ${a.place}` : ''}`));
    const timer = timerLine(t.timer);
    if (timer) lines.push(timer);
    if (t.habitsCount) lines.push(`habits: ${t.habits.map((h) => `${h.done ? '✓ ' : ''}${h.name}${h.countLabel ? ` ${h.countLabel}` : ''}`).join(' · ')}`);
  } else if (v.view === 'week') {
    for (const d of (v as WeekView).days) lines.push(`${d.today ? '›' : ' '} ${d.label}: ${d.items.map((i) => `${i.time ? `${i.time} ` : ''}${i.title}`).join(', ') || '–'}`);
  } else {
    lines.push(timerLine((v as TimerView).timer) ?? 'timer: idle');
  }
  lines.push(`changes by itself at ${v.nextChangeAt.slice(11, 16)}`);
  return lines.join('\n');
}

/** `krnl view <today|week|timer> [--board <name|id>] [--json]`. */
export function viewShow(ctx: { boardPath: string }, view: string | undefined, boardRef: string | undefined, json: boolean): SysResult {
  if (!view || !(VIEW_NAMES as readonly string[]).includes(view)) {
    return { ok: false, message: `Usage: krnl view <${VIEW_NAMES.join('|')}> [--board <name>] [--json]` };
  }
  const dir = dirname(ctx.boardPath);
  let meta = { id: 'board', name: 'Board' };
  let path = ctx.boardPath;
  if (existsSync(join(dir, 'boards.json'))) {
    const index = readBoardsIndex(dir);
    const found = boardRef ? resolveBoard(index, boardRef) : index.boards.find((b) => b.id === index.activeId) ?? null;
    if (typeof found === 'string') return { ok: false, message: found };
    if (found) {
      meta = { id: found.id, name: found.name };
      if (found.id !== index.activeId) path = join(dir, BOARDS_DIRNAME, found.id, BOARD_FILE);
    }
  } else if (boardRef) {
    return { ok: false, message: 'This computer has one board; leave out --board.' };
  }
  const board = boardFromDoc(loadBoardFrom(path)) as Board | null;
  if (!board) return { ok: false, message: 'That board could not be read.' };
  const out = buildView(view as ViewName, board, { nowMs: Date.now(), timeZone: localZone(), board: meta });
  return json ? { ok: true, message: JSON.stringify(out, null, 2), data: out } : { ok: true, message: readable(out), data: out };
}

const ago = (ms: number | null): string => {
  if (ms === null) return 'never used';
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return 'used just now';
  if (m < 60) return `used ${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `used ${h} h ago` : `used ${Math.round(h / 24)} days ago`;
};

const OFF = 'Sharing views is off on your server. Turn it on there: krnl0 config set viewsApi on, then restart the server.';

function keyLine(k: ServiceKeyInfo, boards: Map<string, string>): string {
  const where = k.boards.length ? k.boards.map((b) => boards.get(b) ?? b).join(', ') : 'first board';
  return `${k.id}  ${k.name}  ·  ${k.views.join(', ')}  ·  ${where}  ·  ${ago(k.lastUsedAt)}`;
}

/** `krnl service-key [list] [--json]`. */
export async function serviceKeyList(port: SyncPort, json: boolean): Promise<SysResult> {
  const s = await port.serviceKeys();
  if (s.kind === 'not-connected') return { ok: false, message: 'Not connected to a KRNL0 server. Connect one: krnl sync connect <address>', data: { exitCode: 1 } };
  if (s.kind === 'off') return { ok: false, message: OFF, data: { exitCode: 1 } };
  if (s.kind === 'unreachable') return { ok: false, message: `Can't reach the server: ${s.message}`, data: { exitCode: 1 } };
  if (json) return { ok: true, message: JSON.stringify({ keys: s.keys, boards: s.boards }, null, 2), data: s };
  const names = new Map(s.boards.map((b) => [b.id, b.name]));
  if (s.keys.length === 0) return { ok: true, message: 'No keys yet. Make one: krnl service-key add "Hall screen" --views today', data: s };
  return { ok: true, message: s.keys.map((k) => keyLine(k, names)).join('\n'), data: s };
}

/** `krnl service-key add <name> [--views today,week,timer] [--board <name|id>]`. */
export async function serviceKeyAdd(port: SyncPort, name: string | undefined, views: string | undefined, boardRef: string | undefined): Promise<SysResult> {
  if (!name) return { ok: false, message: 'Usage: krnl service-key add <name> [--views today,week,timer] [--board <name>]' };
  const wanted = (views ?? 'today').split(',').map((v) => v.trim()).filter(Boolean);
  const bad = wanted.find((v) => !(VIEW_NAMES as readonly string[]).includes(v));
  if (bad) return { ok: false, message: `Unknown view "${bad}". Views: ${VIEW_NAMES.join(', ')}` };
  let boards: string[] = [];
  if (boardRef) {
    const s = await port.serviceKeys();
    if (s.kind !== 'on') return serviceKeyList(port, false);
    const r = boardRef.trim().toLowerCase();
    const hit = s.boards.filter((b) => b.id === boardRef || b.name.toLowerCase() === r);
    if (hit.length !== 1) return { ok: false, message: `No single board "${boardRef}" on the server. Boards: ${s.boards.map((b) => b.name).join(', ')}` };
    boards = [hit[0]!.id];
  }
  const r = await port.addServiceKey(name, wanted as ViewName[], boards);
  if (!r.ok) return { ok: false, message: r.message, data: { exitCode: 1 } };
  const first = r.info.views[0] ?? 'today';
  return {
    ok: true,
    message: [
      `Key "${r.info.name}" can read: ${r.info.views.join(', ')}.`,
      '',
      `  ${r.key}`,
      '',
      'Copy it now: it is not shown again. The other app sends it as the header',
      '  authorization: Bearer <key>',
      `to ${viewAddress(r.origin, first)}`,
    ].join('\n'),
    data: { id: r.info.id, key: r.key, address: viewAddress(r.origin, first) },
  };
}

/** `krnl service-key remove <id>`. */
export async function serviceKeyRemove(port: SyncPort, id: string | undefined): Promise<SysResult> {
  if (!id) return { ok: false, message: 'Usage: krnl service-key remove <id>   (see: krnl service-key list)' };
  const r = await port.removeServiceKey(id);
  return r.ok ? { ok: true, message: `Key ${id} no longer works.` } : { ok: false, message: r.message ?? 'The key could not be deleted.', data: { exitCode: 1 } };
}
