// Settings › Connected services (Decision 69, views-api.md F5). Read-only keys
// that let other apps and screens (Terminus, a friend's own screen backend,
// Home Assistant) read views of the board from the owner's KRNL0 server.
//
// Owner, 2026-12-08: the two-pane page with a live preview was cluttered and
// clipped ("I hate the visualization ... remove it"). Now plain Settings rows
// (draft A on the canvas "KRNL0 0.20 UI drafts"): the address, then one row
// per key with what it reads and when it was last used, a new key made in a
// row under the list, and the key shown once in a box to copy (draft B).

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppSelect } from '../ui/AppSelect';
import { HoldButton } from '../ui/HoldButton';
import { SettingsIcon } from '../ui/SettingsIcons';
import type { ViewName } from '../../../shared/views/build';
import { readServiceKeysState, viewAddress, type AddServiceKeyResult, type ServiceBoard, type ServiceKeyInfo, type ServiceKeysState } from '../../../shared/sync/serviceKeys';

const VIEW_CHOICES: ReadonlyArray<{ id: ViewName; title: string; hint: string }> = [
  { id: 'today', title: 'Today', hint: 'Plans, events, habits' },
  { id: 'week', title: 'Week', hint: 'Seven days ahead' },
  { id: 'timer', title: 'Timer', hint: 'The focus timer, live' },
];
const viewTitle = (v: ViewName): string => VIEW_CHOICES.find((c) => c.id === v)?.title ?? v;

const ago = (ms: number | null): string => {
  if (ms === null) return 'not used yet';
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return 'used just now';
  if (m < 60) return `used ${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `used ${h} h ago` : `used ${Math.round(h / 24)} days ago`;
};

async function loadState(): Promise<ServiceKeysState> {
  const raw = await window.krnl?.serviceKeys?.().catch(() => null);
  return raw ? readServiceKeysState(raw) : { kind: 'not-connected' };
}

function useCopy(): [string | null, (what: string, text: string) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  const copy = useCallback((what: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(what);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(null), 1600);
    });
  }, []);
  return [copied, copy];
}

/** The board a key reads: its own, or the first board on the server. */
const boardOf = (key: { boards: string[] }, boards: ServiceBoard[]): ServiceBoard | null =>
  key.boards.length ? boards.find((b) => b.id === key.boards[0]) ?? null : boards[0] ?? null;

export function ServicesSection() {
  const [state, setState] = useState<ServiceKeysState | null>(null);
  const [adding, setAdding] = useState(false);
  const [made, setMade] = useState<Extract<AddServiceKeyResult, { ok: true }> | null>(null);
  const [copied, copy] = useCopy();

  const refresh = useCallback(async () => {
    const s = await loadState();
    setState(s);
    return s;
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  if (state === null) return <p className="st-text" data-testid="services-loading">Asking your server…</p>;
  if (state.kind === 'not-connected') {
    return <p className="st-text">Connected services need KRNL0 server. This page works once this app syncs with one (Settings › Sync).</p>;
  }
  if (state.kind === 'off' || state.kind === 'unreachable') {
    return <SharingOff state={state} copied={copied} copy={copy} onCheck={() => { setState(null); void refresh(); }} />;
  }

  const keys = state.keys;
  const live = made ? keys.find((k) => k.id === made.info.id) ?? made.info : null;

  return (
    <div className="cs" data-testid="settings-services">
      <section className="cs-rows">
        <div className="cs-rowx">
          <div className="cs-rowx__text">
            <div className="st-row__title">Address</div>
            <div className="cs-rowx__value" data-testid="services-address">{state.origin}</div>
          </div>
          <button type="button" className="cs-btn cs-btn--s" onClick={() => copy('address', state.origin)}>
            <SettingsIcon name="copy" size={13} />{copied === 'address' ? 'Copied' : 'Copy'}
          </button>
        </div>
      </section>

      {made && live && <KeyReady made={made} live={live} copied={copied} copy={copy} refresh={refresh} onDone={() => setMade(null)} />}

      <div className="cs-listhead">
        <span className="cs-head">KEYS · {keys.length}</span>
        {!adding && (
          <button type="button" className="cs-btn cs-btn--s" onClick={() => { setAdding(true); setMade(null); }} data-testid="services-new">
            <SettingsIcon name="plus" size={13} />New key
          </button>
        )}
      </div>

      <section className="cs-rows" role="list" aria-label="Keys">
        {keys.length === 0 && !adding && (
          <div className="cs-rowx"><p className="st-text" style={{ flex: 1 }}>Make a key for each app or screen that should show your day: Terminus on an e-ink screen, a friend's own backend, Home Assistant. It can only read, and you can delete it any time.</p></div>
        )}
        {keys.map((k) => (
          <KeyRow key={k.id} k={k} board={boardOf(k, state.boards)} onDeleted={() => { if (made?.info.id === k.id) setMade(null); void refresh(); }} />
        ))}
        {adding && (
          <NewKey
            boards={state.boards}
            onCancel={() => setAdding(false)}
            onMade={(r) => { setMade(r); setAdding(false); void refresh(); }}
          />
        )}
      </section>
      <p className="cs-hint">A key reads only what you tick. Never notes, links, files or other boards.</p>
    </div>
  );
}

function KeyRow({ k, board, onDeleted }: { k: ServiceKeyInfo; board: ServiceBoard | null; onDeleted: () => void }) {
  return (
    <div className="cs-rowx" role="listitem" data-testid={`services-key-${k.id}`}>
      <div className="cs-rowx__text">
        <div className="st-row__title">{k.name}</div>
        <div className="st-row__hint">Reads {k.views.map(viewTitle).join(', ')} · {board?.name ?? 'Board'} · {ago(k.lastUsedAt)}</div>
      </div>
      <HoldButton
        label="Hold to delete"
        holdingLabel="Keep holding…"
        accent="var(--rust)"
        testId="services-delete"
        onConfirm={() => { void window.krnl?.serviceKeyRemove?.(k.id).then(onDeleted); }}
      />
    </div>
  );
}

function SharingOff({ state, copied, copy, onCheck }: {
  state: Extract<ServiceKeysState, { kind: 'off' | 'unreachable' }>;
  copied: string | null;
  copy: (what: string, text: string) => void;
  onCheck: () => void;
}) {
  const command = 'krnl0 config set viewsApi on';
  return (
    <section className="st-card" data-testid="services-off">
      <div className="cs-row">
        <h3 className="st-card__title" style={{ flex: 1 }}>SHARING VIEWS</h3>
        <span className="cs-off">{state.kind === 'off' ? 'OFF' : 'NOT REACHED'}</span>
      </div>
      {state.kind === 'off' ? (
        <>
          <p className="st-text">Your server doesn't share views yet, so no other app can read your board. To turn it on, run this on the server, then restart it. An older server needs an update first.</p>
          <div className="cs-field"><span className="cs-field__text cs-strong">{command}</span></div>
        </>
      ) : (
        <p className="st-text">{state.message || 'Your server could not be reached.'}</p>
      )}
      <div className="cs-row" style={{ justifyContent: 'flex-end' }}>
        {state.kind === 'off' && (
          <button type="button" className="cs-btn cs-btn--s" onClick={() => copy('command', command)}>
            <SettingsIcon name="copy" size={14} />{copied === 'command' ? 'Copied' : 'Copy'}
          </button>
        )}
        <button type="button" className="cs-btn cs-btn--p" onClick={onCheck} data-testid="services-check">Check again</button>
      </div>
    </section>
  );
}

function NewKey({ boards, onCancel, onMade }: {
  boards: ServiceBoard[];
  onCancel: () => void;
  onMade: (r: Extract<AddServiceKeyResult, { ok: true }>) => void;
}) {
  const [name, setName] = useState('');
  const [views, setViews] = useState<ViewName[]>(['today']);
  const [boardId, setBoardId] = useState<string>(boards[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const board = boards.find((b) => b.id === boardId) ?? boards[0] ?? null;
  const toggle = (v: ViewName) => setViews((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : VIEW_CHOICES.map((c) => c.id).filter((x) => x === v || cur.includes(x))));
  const can = name.trim().length > 0 && views.length > 0 && !busy;

  const make = async () => {
    if (!can) return;
    setBusy(true);
    setError(null);
    // The first board is the default; name it only when another one was picked.
    const pick = board && board.id !== boards[0]?.id ? [board.id] : [];
    const raw = await window.krnl?.serviceKeyAdd?.(name.trim(), views, pick).catch((e: unknown) => ({ ok: false, message: String(e) }));
    setBusy(false);
    const r = (raw ?? { ok: false, message: 'Your server could not be reached.' }) as AddServiceKeyResult;
    if (r.ok) onMade(r);
    else setError(r.message);
  };

  return (
    <div className="cs-new" data-testid="services-new-form">
      <span className="cs-head">NEW KEY</span>
      <div className="cs-new__line">
        <input
          className="cs-input"
          value={name}
          maxLength={60}
          placeholder="Name, e.g. Hall screen"
          aria-label="Name"
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void make(); if (e.key === 'Escape') { e.preventDefault(); onCancel(); } }}
          data-own-escape
          data-testid="services-name"
        />
        <div className="cs-pills" role="group" aria-label="What it can read">
          {VIEW_CHOICES.map((c) => {
            const on = views.includes(c.id);
            return (
              <button key={c.id} type="button" role="checkbox" aria-checked={on} title={c.hint} className="cs-pill" onClick={() => toggle(c.id)} data-testid={`services-view-${c.id}`}>
                {on && <SettingsIcon name="check" size={11} />}{c.title}
              </button>
            );
          })}
        </div>
      </div>
      {boards.length > 1 && (
        <div className="cs-new__line">
          <span className="cs-label">Board</span>
          <AppSelect value={board?.id ?? ''} options={boards.map((b) => ({ value: b.id, label: b.name }))} onChange={setBoardId} ariaLabel="Board" testId="services-board" style={{ minWidth: 180 }} />
        </div>
      )}
      {error && <p className="cs-error" role="alert">{error}</p>}
      <div className="cs-new__actions">
        <button type="button" className="cs-btn cs-btn--s" onClick={onCancel}>Cancel</button>
        <button type="button" className="cs-btn cs-btn--p" disabled={!can} onClick={() => void make()} data-testid="services-make">
          {busy ? 'Making…' : 'Make the key'}
        </button>
      </div>
    </div>
  );
}

function KeyReady({ made, live, copied, copy, refresh, onDone }: {
  made: Extract<AddServiceKeyResult, { ok: true }>;
  live: ServiceKeyInfo;
  copied: string | null;
  copy: (what: string, text: string) => void;
  refresh: () => Promise<ServiceKeysState>;
  onDone: () => void;
}) {
  const first = made.info.views[0] ?? 'today';
  const address = viewAddress(made.origin, first);
  const used = live.lastUsedAt !== null;
  // Ask the server every 3 s until the other app reads for the first time (at most 10 min).
  useEffect(() => {
    if (used) return;
    const until = Date.now() + 10 * 60_000;
    const t = window.setInterval(() => { if (Date.now() > until) window.clearInterval(t); else void refresh(); }, 3000);
    return () => window.clearInterval(t);
  }, [used, refresh]);

  return (
    <section className="cs-ready" data-testid="services-ready" aria-live="polite">
      <div className="st-row__title">The key for “{made.info.name}” is ready</div>
      <p className="st-text">Copy it now and paste it into the other app. It is shown only this once.</p>
      <div className="cs-new__line">
        <div className="cs-field" style={{ flex: 1 }}><span className="cs-field__text cs-strong" data-testid="services-key-value">{made.key}</span></div>
        <button type="button" className="cs-btn cs-btn--p" onClick={() => copy('key', made.key)}><SettingsIcon name="copy" size={13} />{copied === 'key' ? 'Copied' : 'Copy key'}</button>
      </div>
      <div className="cs-new__line">
        <div className="cs-field" style={{ flex: 1 }}><span className="cs-field__text">{address}</span></div>
        <button type="button" className="cs-btn cs-btn--s" onClick={() => copy('url', address)}><SettingsIcon name="copy" size={13} />{copied === 'url' ? 'Copied' : 'Copy address'}</button>
      </div>
      <div className="cs-new__actions">
        <span className={used ? 'cs-dot cs-dot--on' : 'cs-dot'} aria-hidden />
        <span className="cs-hint" style={{ flex: 1 }} data-testid="services-first-read">{used ? `Read for the first time ${ago(live.lastUsedAt).replace('used ', '')}: it works.` : 'Waiting for the other app to read it…'}</span>
        <button type="button" className="cs-btn cs-btn--s" onClick={onDone} data-testid="services-done">Done</button>
      </div>
    </section>
  );
}
