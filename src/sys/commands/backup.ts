/**
 * `krnl backup …` — copies of the open board on this computer, the same as
 * Settings › Backups (owner, 2026-12-08). Works with the app closed too.
 */

import { backupNow, listBoardBackups, restoreBoardBackup, type BackupEntry } from '../../main/persistence/backups';
import type { SysResult } from '../SysFacade';

const when = (ms: number): string => new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const line = (b: BackupEntry): string => `  ${when(b.at).padEnd(22)} ${b.label.padEnd(26)} ${String(b.windows).padStart(3)} windows, ${String(b.items).padStart(3)} items   ${b.id}`;

export function run(boardPath: string, command: { sub: 'list'; json: boolean } | { sub: 'now' } | { sub: 'restore'; id: string | undefined }): SysResult {
  if (command.sub === 'list') {
    const list = listBoardBackups(boardPath);
    if (command.json) return { ok: true, message: JSON.stringify(list, null, 2), data: list };
    if (list.length === 0) return { ok: true, message: 'No copies of this board yet. Make one: krnl backup now', data: list };
    return { ok: true, message: [`${list.length} copies of the open board (newest first):`, ...list.map(line), 'Load one: krnl backup restore <id>'].join('\n'), data: list };
  }
  if (command.sub === 'now') {
    const r = backupNow(boardPath);
    return typeof r === 'string' ? { ok: false, message: r } : { ok: true, message: `Copied the board: ${r.windows} windows, ${r.items} items (${r.id}).`, data: r };
  }
  if (!command.id) return { ok: false, message: 'Usage: krnl backup restore <id>   (see: krnl backup list)' };
  const r = restoreBoardBackup(boardPath, command.id);
  if (!r.ok) return { ok: false, message: r.message };
  return { ok: true, message: `Loaded the copy from ${when(r.entry.at)}.${r.kept ? ` The board as it was is kept as ${r.kept.id}.` : ''}`, data: r };
}
