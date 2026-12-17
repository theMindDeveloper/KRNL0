// One task card shape for every state (open, running, missed, done). The
// frame below is shared by TaskNode and DoneCard, so ticking a task never moves
// anything: the check, the title, the tag row, the meter and the ports stay
// where they are — only colours, the one action icon and the words change.
//
//   ┌──────────────────────────────────────────┐
//   │ (✓) Title …………………………………………… [action] │  row 1
//   │ Kind  when                                │  row 2
//   │                                           │
//   │ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬                 │  meter
//   │ left label                    right label │
//   └──────────────────────────────────────────┘
//
// Quiet (the owner's pick of four, 2026-12-17, after a wash over the whole card
// and a solid top were both turned down): a plain card, its colour on the
// circle and the kind's name, and a slight touch of it on the card's edge and
// ground ("a slight one"), so the names are what you read. card.css.

import type { CSSProperties, ReactNode } from 'react';
import './card.css';

export const CARD_W = 220;
export const CARD_H = 120;

export type CardTone = 'open' | 'running' | 'paused' | 'missed' | 'done';

// Its state is the border's.
/** The slight touch of the card's colour: `n` percent of it in another colour. Kept low: at 15 % on the dark card every colour turned to mud. */
const touch = (n: number, on: string): string => `color-mix(in oklab, var(--tone, var(--paper-3)) ${n}%, ${on})`;
const FRAME: Record<CardTone, { border: string; shadow: string }> = {
  open: { border: touch(40, 'var(--paper-3)'), shadow: 'var(--shadow-1)' },
  running: { border: 'var(--acid)', shadow: '0 0 0 3px color-mix(in srgb, var(--acid) 22%, transparent), var(--shadow-1)' },
  paused: { border: 'color-mix(in srgb, var(--acid) 60%, var(--paper-3))', shadow: 'var(--shadow-1)' },
  missed: { border: touch(40, 'var(--paper-3)'), shadow: 'var(--shadow-1)' },
  done: { border: touch(16, 'var(--paper-3)'), shadow: 'var(--shadow-1)' },
};

export function cardFrameStyle(tone: CardTone, color: string): CSSProperties {
  const f = FRAME[tone];
  return {
    ['--tone' as string]: color,
    position: 'relative',
    width: CARD_W,
    minHeight: CARD_H,
    boxSizing: 'border-box',
    padding: '10px 10px 9px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: 7,
    borderRadius: 'var(--radius-lg)',
    border: `1px solid ${f.border}`,
    background: touch(tone === 'done' ? 2 : 4, 'var(--node-bg)'),
    boxShadow: f.shadow,
    transition: 'border-color 0.2s, box-shadow 0.2s, background 0.2s',
  };
}

/** Row 1: check, name, action. The circle is in the card's colour (`--tone`, set on the frame). */
export function CardHead({ done = false, children }: { done?: boolean; children: ReactNode }): JSX.Element {
  return <div className="tc-head" data-done={done || undefined}>{children}</div>;
}

const ICONS = {
  calendar: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12h3.5" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  undo: <><path d="M9 7L4.5 11.5 9 16" /><path d="M5 11.5h9.5a5 5 0 0 1 0 10H12" /></>,
  grip: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M12 13v4M10 15h4" /></>,
  replan: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4.5V11h-6.5" /></>,
  note: <><path d="M5 4.5h10l4 4V19.5H5z" /><path d="M8.5 11h7M8.5 14.5h5" /></>,
  archive: <><rect x="3.5" y="4.5" width="17" height="4.5" rx="1" /><path d="M5 9v10.5h14V9M10 13h4" /></>,
  follows: <path d="M6 4v8a3 3 0 0 0 3 3h10M15 11l4 4-4 4" />,
} satisfies Record<string, ReactNode>;

export type CardIconName = keyof typeof ICONS;

export function CardIcon({ name, size = 12 }: { name: CardIconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0, display: 'block' }}>
      {ICONS[name]}
    </svg>
  );
}

/** Row 2: the kind in its colour, and when. The icon is for a state (running, finished, waiting), not for a date. */
export function CardMetaRow({ tag, icon, when, whenColor }: { tag: string; icon?: CardIconName | undefined; when: string; whenColor?: string | undefined }) {
  return (
    <div className="tc-meta">
      {tag && <span className="task-tag">{tag}</span>}
      <span className="tc-when" style={whenColor ? { color: whenColor } : undefined}>
        {icon && <CardIcon name={icon} size={12} />}
        <span>{when}</span>
      </span>
    </div>
  );
}

/** The meter: one bar (once there is something to measure), a label under each end. Always the card's last row. */
export function CardMeter({ ratio, color, left, right, leftTestId, rightNode }: {
  ratio: number; color: string; left: ReactNode; right?: ReactNode | undefined; leftTestId?: string | undefined; rightNode?: ReactNode | undefined;
}) {
  return (
    <div style={{ marginTop: 'auto' }} data-testid="task-meter">
      {ratio > 0 && <div style={{ height: 5, borderRadius: 3, background: 'var(--paper-3)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${Math.min(1, ratio) * 100}%`, background: color, borderRadius: 3, transition: 'width 0.3s' }} />
      </div>}
      <div style={{ display: 'flex', alignItems: 'baseline', marginTop: 6, fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 12, fontVariantNumeric: 'tabular-nums', gap: 8 }}>
        <span data-testid={leftTestId} style={{ color: ratio > 0 ? 'var(--ink)' : 'var(--ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{left}</span>
        <span style={{ marginLeft: 'auto', color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{rightNode ?? right}</span>
      </div>
    </div>
  );
}

/** "Tue 18:00", "Today 09:30" — the day a task is planned for. */
export function fmtWhen(iso: string | undefined, nowMs = Date.now()): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const today = new Date(nowMs);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const tomorrow = new Date(nowMs); tomorrow.setDate(tomorrow.getDate() + 1);
  if (sameDay(d, today)) return `Today ${hm}`;
  if (sameDay(d, tomorrow)) return `Tomorrow ${hm}`;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${d.getDate()} · ${hm}`;
}

/** A plan on a day at any time: "Today, any time" / "Fri 13, any time". */
export function fmtDayAnyTime(ymd: string, nowMs = Date.now()): string {
  const d = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  const today = new Date(nowMs);
  const tomorrow = new Date(nowMs); tomorrow.setDate(tomorrow.getDate() + 1);
  const day = d.toDateString() === today.toDateString() ? 'Today'
    : d.toDateString() === tomorrow.toDateString() ? 'Tomorrow'
      : `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${d.getDate()}`;
  return `${day}, any time`;
}

/** "1h 20m" / "45m". */
export function fmtDur(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${String(r).padStart(2, '0')}m` : `${h}h`;
}
