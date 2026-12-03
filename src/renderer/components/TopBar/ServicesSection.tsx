// Settings › Connected services (Decision 69, views-api.md F5). Read-only keys
// that let other apps and screens (Terminus, a friend's own screen backend,
// Home Assistant) read views of the board from the owner's KRNL0 server. The
// picked design is A + B: the keys on the left, on the right exactly what the
// selected key reads; a new key is made beside a live preview, shown once,
// and the page turns green when the other app reads for the first time.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBoardStore } from '../../store/boardStore';
import { AppSelect } from '../ui/AppSelect';
import { HoldButton } from '../ui/HoldButton';
import { SettingsIcon } from '../ui/SettingsIcons';
import { buildView, type TimerView, type TodayView, type ViewName, type WeekView } from '../../../shared/views/build';
import { readServiceKeysState, viewAddress, type AddServiceKeyResult, type ServiceBoard, type ServiceKeyInfo, type ServiceKeysState } from '../../../shared/sync/serviceKeys';

const VIEW_CHOICES: ReadonlyArray<{ id: ViewName; title: string; hint: string }> = [
  { id: 'today', title: 'Today', hint: 'Plans, events, habits' },
  { id: 'week', title: 'Week', hint: 'Seven days ahead' },
  { id: 'timer', title: 'Timer', hint: 'The focus timer, live' },
];
const viewTitle = (v: ViewName): string => VIEW_CHOICES.find((c) => c.id === v)?.title ?? v;

const localZone = (): string => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
};

const ago = (ms: number | null): string => {
  if (ms === null) return 'never used';
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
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
  const [mode, setMode] = useState<'list' | 'new' | 'ready'>('list');
  const [selected, setSelected] = useState<string | null>(null);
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
  const current = keys.find((k) => k.id === selected) ?? keys[0] ?? null;

  if (mode === 'new') {
    return (
      <NewKey
        boards={state.boards}
        onCancel={() => setMode('list')}
        onMade={(r) => { setMade(r); setMode('ready'); setSelected(r.info.id); void refresh(); }}
      />
    );
  }
  if (mode === 'ready' && made) {
    const live = keys.find((k) => k.id === made.info.id) ?? made.info;
    return <KeyReady made={made} live={live} copied={copied} copy={copy} refresh={refresh} onDone={() => { setMade(null); setMode('list'); }} />;
  }

  return (
    <div className="cs" data-testid="settings-services">
      <div className="cs-bar">
        <span className="cs-on"><SettingsIcon name="check" size={12} />ON</span>
        <span className="cs-bar__addr">{state.origin}</span>
        <button type="button" className="cs-btn cs-btn--s" onClick={() => copy('address', state.origin)}>
          <SettingsIcon name="copy" size={13} />{copied === 'address' ? 'Copied' : 'Copy address'}
        </button>
      </div>
      <div className="cs-split">
        <div className="cs-keys" role="list" aria-label="Keys">
          <span className="cs-label">Keys · {keys.length}</span>
          {keys.map((k) => (
            <button
              key={k.id}
              type="button"
              role="listitem"
              className="cs-key"
              aria-current={current?.id === k.id ? 'true' : undefined}
              onClick={() => setSelected(k.id)}
              data-testid={`services-key-${k.id}`}
            >
              <span className="cs-key__name"><SettingsIcon name="key" size={13} />{k.name}</span>
              <span className="cs-chips">{k.views.map((v) => <span key={v} className="cs-chip">{viewTitle(v)}</span>)}</span>
              <span className="cs-hint">{boardOf(k, state.boards)?.name ?? 'Board'} · {ago(k.lastUsedAt)}</span>
            </button>
          ))}
          <button type="button" className="cs-btn cs-btn--p" onClick={() => setMode('new')} data-testid="services-new">
            <SettingsIcon name="plus" size={14} />New key
          </button>
        </div>
        <div className="cs-side">
          {current ? (
            <>
              <Preview views={current.views} board={boardOf(current, state.boards)} label={`What ${current.name} sees`} />
              <div className="cs-row">
                <span className="cs-hint" style={{ flex: 1 }}>Only this. Never notes, links, files or other boards.</span>
                <HoldButton
                  label="Hold to delete key"
                  holdingLabel="Keep holding…"
                  accent="var(--rust)"
                  testId="services-delete"
                  onConfirm={() => {
                    void window.krnl?.serviceKeyRemove?.(current.id).then(() => { setSelected(null); void refresh(); });
                  }}
                />
              </div>
            </>
          ) : (
            <div className="cs-empty">
              <SettingsIcon name="screen" size={22} />
              <p className="st-text">Make a key for each app or screen that should show your day: Terminus on an e-ink screen, a friend's own backend, Home Assistant. It can only read, and you can delete it any time.</p>
            </div>
          )}
        </div>
      </div>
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
    <div className="cs" data-testid="services-new-form">
      <div className="cs-split">
        <div className="cs-form">
          <h3 className="st-card__title">NEW KEY</h3>
          <label className="cs-col">
            <span className="cs-label">Name</span>
            <input
              className="cs-input"
              value={name}
              maxLength={60}
              placeholder="Hall screen"
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void make(); }}
              data-testid="services-name"
            />
          </label>
          <div className="cs-col" role="group" aria-label="What it can read">
            <span className="cs-label">What it can read</span>
            {VIEW_CHOICES.map((c) => {
              const on = views.includes(c.id);
              return (
                <button key={c.id} type="button" role="checkbox" aria-checked={on} className="cs-choice" onClick={() => toggle(c.id)} data-testid={`services-view-${c.id}`}>
                  <span className="cs-box" aria-hidden>{on && <SettingsIcon name="check" size={12} />}</span>
                  <span className="cs-col" style={{ gap: 2 }}>
                    <span className="cs-choice__title">{c.title}</span>
                    <span className="cs-hint">{c.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {boards.length > 1 && (
            <div className="cs-col">
              <span className="cs-label">Board</span>
              <AppSelect value={board?.id ?? ''} options={boards.map((b) => ({ value: b.id, label: b.name }))} onChange={setBoardId} ariaLabel="Board" testId="services-board" style={{ width: '100%' }} />
            </div>
          )}
        </div>
        <Preview views={views} board={board} label="It will see exactly this" />
      </div>
      {error && <p className="cs-error" role="alert">{error}</p>}
      <div className="cs-row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="cs-btn cs-btn--s" onClick={onCancel}>Cancel</button>
        <button type="button" className="cs-btn cs-btn--p" disabled={!can} onClick={() => void make()} data-testid="services-make">
          <SettingsIcon name="key" size={14} />{busy ? 'Making…' : 'Make the key'}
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
    <div className="cs" data-testid="services-ready">
      <section className="st-card cs-ready">
        <div className="cs-row">
          <span className="cs-tick" aria-hidden><SettingsIcon name="check" size={14} /></span>
          <h3 className="st-card__title" style={{ flex: 1 }}>{made.info.name.toUpperCase()} IS READY</h3>
          <span className="cs-hint">shown only this once</span>
        </div>
        <div className="cs-col">
          <span className="cs-label">Key</span>
          <div className="cs-row">
            <div className="cs-field" style={{ flex: 1 }}><span className="cs-field__text cs-strong" data-testid="services-key-value">{made.key}</span></div>
            <button type="button" className="cs-btn cs-btn--s" onClick={() => copy('key', made.key)}><SettingsIcon name="copy" size={14} />{copied === 'key' ? 'Copied' : 'Copy'}</button>
          </div>
        </div>
        <div className="cs-col">
          <span className="cs-label">Address for {viewTitle(first)}</span>
          <div className="cs-row">
            <div className="cs-field" style={{ flex: 1 }}><span className="cs-field__text">{address}</span></div>
            <button type="button" className="cs-btn cs-btn--s" onClick={() => copy('url', address)}><SettingsIcon name="copy" size={14} />{copied === 'url' ? 'Copied' : 'Copy'}</button>
          </div>
        </div>
        <p className="cs-hint" style={{ color: 'var(--ink-2)', margin: 0 }}>In Terminus: add an Extension that polls this address, with the header authorization: Bearer and the key.</p>
      </section>
      <section className="st-card" aria-live="polite">
        <div className="cs-row">
          <span className={used ? 'cs-dot cs-dot--on' : 'cs-dot'} aria-hidden />
          <span className="cs-strong" style={{ flex: 1 }} data-testid="services-first-read">{used ? `First read ${ago(live.lastUsedAt)}: it works.` : 'Waiting for the first read…'}</span>
          {!used && <span className="cs-hint">updates by itself</span>}
        </div>
      </section>
      <div className="cs-row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="cs-btn cs-btn--p" onClick={onDone} data-testid="services-done">Done</button>
      </div>
    </div>
  );
}

/** Exactly what a key reads, built here from the open board with the same code as the server. */
function Preview({ views, board, label }: { views: readonly ViewName[]; board: ServiceBoard | null; label: string }) {
  const local = useBoardStore((s) => s.board);
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void window.krnl?.boardsList?.().then((l) => { if (live && l) setActiveId(l.activeId); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const isOpen = !!board && (activeId === null || activeId === board.id);
  const built = useMemo(() => {
    if (!local || !isOpen || !board) return null;
    const opts = { nowMs: Date.now(), timeZone: localZone(), board: { id: board.id, name: board.name } };
    try {
      return {
        today: views.includes('today') ? (buildView('today', local, opts) as TodayView) : null,
        week: views.includes('week') ? (buildView('week', local, opts) as WeekView) : null,
        timer: views.includes('timer') ? (buildView('timer', local, opts) as TimerView) : null,
      };
    } catch { return null; }
  }, [local, isOpen, board, views]);

  return (
    <div className="cs-preview">
      <span className="cs-label cs-row" style={{ gap: 6 }}><SettingsIcon name="screen" size={14} />{label}</span>
      <div className="cs-paper" data-testid="services-preview">
        {views.length === 0 && <p className="cs-hint">Choose at least one thing it can read.</p>}
        {views.length > 0 && !board && <p className="cs-hint">Your server has no boards yet. Sync this app with it first.</p>}
        {views.length > 0 && board && !isOpen && <p className="cs-hint">Open the board “{board.name}” to see its preview here.</p>}
        {built && (
          <>
            <div className="cs-row" style={{ alignItems: 'baseline' }}>
              <span className="cs-date">{(built.today ?? built.week ?? built.timer)?.date.label}</span>
              <span className="cs-hint" style={{ marginLeft: 'auto' }}>{board?.name}</span>
            </div>
            {built.today && <TodayPreview v={built.today} />}
            {built.week && <WeekPreview v={built.week} />}
            {(built.timer ?? built.today) && <TimerPreview t={(built.timer ?? built.today)!.timer} />}
          </>
        )}
      </div>
    </div>
  );
}

function TodayPreview({ v }: { v: TodayView }) {
  return (
    <>
      <div className="cs-col" style={{ gap: 5 }}>
        <span className="cs-head">PLANS</span>
        {v.plans.length === 0 && <span className="cs-hint">Nothing planned</span>}
        {v.plans.map((p) => (
          <div key={p.id} className="cs-line">
            <span className={p.flag === 'overdue' ? 'cs-when cs-when--late' : 'cs-when'}>{p.time ?? (p.flag === 'overdue' ? 'late' : p.flag === 'due' ? 'due' : '–')}</span>
            <span>{p.text}</span>
          </div>
        ))}
      </div>
      {v.agenda.length > 0 && (
        <div className="cs-col" style={{ gap: 5 }}>
          <span className="cs-head">EVENTS</span>
          {v.agenda.map((a) => (
            <div key={a.id} className="cs-line"><span className="cs-when">{a.startLabel}</span><span>{a.title}{a.place ? ` · ${a.place}` : ''}</span></div>
          ))}
        </div>
      )}
      {v.habits.length > 0 && (
        <div className="cs-col" style={{ gap: 5 }}>
          <span className="cs-head">HABITS</span>
          <div className="cs-chips">
            {v.habits.map((h) => <span key={h.id} className="cs-chip">{h.done && <SettingsIcon name="check" size={11} />}{h.name}{h.countLabel ? ` ${h.countLabel.split(' ')[0]}` : ''}</span>)}
          </div>
        </div>
      )}
    </>
  );
}

function WeekPreview({ v }: { v: WeekView }) {
  return (
    <div className="cs-col" style={{ gap: 5 }}>
      <span className="cs-head">THIS WEEK</span>
      {v.days.map((d) => (
        <div key={d.ymd} className="cs-line">
          <span className={d.today ? 'cs-when cs-strong' : 'cs-when'}>{d.label.slice(0, 3)}</span>
          <span>{d.items.length ? d.items.map((i) => `${i.time ? `${i.time} ` : ''}${i.title}`).join(', ') : '–'}</span>
        </div>
      ))}
    </div>
  );
}

function TimerPreview({ t }: { t: TodayView['timer'] }) {
  const words = t.status === 'idle' ? 'Timer not running'
    : t.status === 'focus' ? `Focus${t.label ? ` · ${t.label}` : ''}`
    : t.status === 'paused' ? `Paused${t.label ? ` · ${t.label}` : ''}`
    : t.status === 'break' ? 'Break'
    : 'Session over';
  const sub = t.endsLabel ? `ends ${t.endsLabel} · ${t.sessionsToday} sessions today` : `${t.sessionsToday} sessions today`;
  return (
    <div className="cs-timer">
      <span style={{ color: 'var(--rust)', display: 'grid' }}><SettingsIcon name="timer" size={16} /></span>
      <span className="cs-col" style={{ gap: 2 }}><span className="cs-strong">{words}</span><span className="cs-hint">{sub}</span></span>
    </div>
  );
}
