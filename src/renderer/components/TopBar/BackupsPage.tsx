// Settings › Backups (owner, 2026-12-08: "a UI for the backups so the user
// could click to add a backup, or load a backup, see how many backups he has").
// One page, the same rows as the rest of Settings: how many copies there are,
// Back up now and Show folder, then every copy of this board on this computer
// and, with a server, the server's last versions. Loading one is a hold (no
// second dialog), and the board as it is now is kept as a copy first.
// CLI: `krnl backup list|now|restore`, `krnl sync history|restore`.

import { useCallback, useEffect, useState } from 'react';
import { HoldButton } from '../ui/HoldButton';
import { SettingsIcon } from '../ui/SettingsIcons';

interface Copy { id: string; kind: string; at: number; windows: number; items: number; label: string }
interface ServerVersion { rev: number; updatedAt: string; deleted: boolean; summary: { nodes: number; items: number } | null }

const when = (ms: number): string => new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ago = (ms: number): string => {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
};
const what = (windows: number, items: number): string => `${windows} window${windows === 1 ? '' : 's'} · ${items} item${items === 1 ? '' : 's'}`;

export function BackupsPage({ serverConnected }: { serverConnected: boolean }): JSX.Element {
  const [copies, setCopies] = useState<Copy[] | null>(null);
  const [server, setServer] = useState<ServerVersion[] | null | 'none'>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = (await window.krnl?.backupsList?.().catch(() => null)) as { ok: boolean; backups?: Copy[] } | null;
    setCopies(r?.ok ? r.backups ?? [] : []);
    if (serverConnected) {
      const h = (await window.krnl?.syncHistory?.().catch(() => null)) as { ok: boolean; revisions?: ServerVersion[] } | null;
      setServer(h?.ok ? (h.revisions ?? []).filter((v) => !v.deleted) : 'none');
    }
  }, [serverConnected]);
  useEffect(() => { void load(); }, [load]);

  const backUp = async (): Promise<void> => {
    setBusy(true);
    const r = (await window.krnl?.backupsNow?.().catch((e: unknown) => ({ ok: false, message: String(e) }))) as { ok: boolean; message?: string; entry?: Copy } | null;
    setBusy(false);
    setNote(r?.ok && r.entry ? `Copied: ${what(r.entry.windows, r.entry.items)}.` : r?.message ?? 'The copy could not be made.');
    void load();
  };
  const loadCopy = async (c: Copy): Promise<void> => {
    const r = (await window.krnl?.backupsRestore?.(c.id).catch((e: unknown) => ({ ok: false, message: String(e) }))) as { ok: boolean; message?: string } | null;
    setNote(r?.ok ? `Loaded the copy from ${when(c.at)}. The board as it was is kept as a copy.` : r?.message ?? 'The copy could not be loaded.');
    void load();
  };
  const loadVersion = async (v: ServerVersion): Promise<void> => {
    const r = (await window.krnl?.syncRestore?.(v.rev).catch((e: unknown) => ({ ok: false, message: String(e) }))) as { ok: boolean; message?: string; rev?: number } | null;
    setNote(r?.ok ? `Version ${v.rev} is back as the newest. Every device receives it.` : r?.message ?? 'That version could not be brought back.');
    void load();
  };

  const newest = copies && copies.length > 0 ? copies[0]! : null;

  return (
    <div className="cs" data-testid="settings-backups">
      <section className="cs-rows">
        <div className="cs-rowx">
          <div className="cs-rowx__text">
            <div className="st-row__title">This board</div>
            <div className="st-row__hint" data-testid="backups-count">
              {copies === null ? 'Looking…' : copies.length === 0 ? 'No copies yet' : `${copies.length} ${copies.length === 1 ? 'copy' : 'copies'} on this computer · newest ${ago(newest!.at)}`}
            </div>
          </div>
          <button type="button" className="cs-btn cs-btn--s" onClick={() => { void window.krnl?.appBackupsOpen?.(); }} data-testid="settings-backups-open">
            Show folder
          </button>
          <button type="button" className="cs-btn cs-btn--p" disabled={busy} onClick={() => void backUp()} data-testid="backups-now">
            <SettingsIcon name="plus" size={13} />{busy ? 'Copying…' : 'Back up now'}
          </button>
        </div>
      </section>

      {note && <p className="st-text" role="status" data-testid="backups-note">{note}</p>}

      <div className="cs-listhead"><span className="cs-head">ON THIS COMPUTER</span></div>
      <section className="cs-rows" role="list" aria-label="Copies on this computer">
        {copies !== null && copies.length === 0 && (
          <div className="cs-rowx"><p className="st-text">KRNL0 keeps a copy while you work, one a day for two weeks, and one before every update. Back up now makes one any time.</p></div>
        )}
        {(copies ?? []).map((c) => (
          <div key={c.id} className="cs-rowx" role="listitem" data-testid={`backup-${c.id}`}>
            <div className="cs-rowx__text">
              <div className="st-row__title">{c.label}</div>
              <div className="st-row__hint">{when(c.at)} · {what(c.windows, c.items)}</div>
            </div>
            <HoldButton label="Hold to load" holdingLabel="Keep holding…" accent="var(--acid-ink, var(--acid))" testId={`backup-load-${c.kind}`} onConfirm={() => void loadCopy(c)} />
          </div>
        ))}
      </section>

      {serverConnected && (
        <>
          <div className="cs-listhead"><span className="cs-head">ON YOUR SERVER</span></div>
          <section className="cs-rows" role="list" aria-label="Versions on your server">
            {server === null && <div className="cs-rowx"><p className="st-text">Asking your server…</p></div>}
            {server === 'none' && <div className="cs-rowx"><p className="st-text">Your server keeps no versions yet. Update it to keep the last 50 versions of every board.</p></div>}
            {Array.isArray(server) && server.length === 0 && <div className="cs-rowx"><p className="st-text">No versions of this board on your server yet.</p></div>}
            {Array.isArray(server) && server.map((v, i) => (
              <div key={v.rev} className="cs-rowx" role="listitem" data-testid={`server-version-${v.rev}`}>
                <div className="cs-rowx__text">
                  <div className="st-row__title">Version {v.rev}{i === 0 ? ' · now' : ''}</div>
                  <div className="st-row__hint">{when(Date.parse(v.updatedAt))}{v.summary ? ` · ${what(v.summary.nodes, v.summary.items)}` : ''}</div>
                </div>
                {i > 0 && <HoldButton label="Hold to load" holdingLabel="Keep holding…" accent="var(--acid-ink, var(--acid))" testId="server-version-load" onConfirm={() => void loadVersion(v)} />}
              </div>
            ))}
          </section>
        </>
      )}
      <p className="cs-hint">Loading a copy keeps the board as it is now as a copy first, so you can always go back.</p>
    </div>
  );
}
