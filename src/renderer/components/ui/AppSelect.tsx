// AppSelect — app-styled replacement for <select>. The native option list is
// drawn by the OS (white, blue highlight) and can't follow the theme.

import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Popover } from './Popover';
import { ctlRadius } from './surface';
import './appSelect.css';

export interface AppSelectOption {
  value: string;
  label: string;
}

interface Props {
  value: string;
  options: readonly AppSelectOption[];
  onChange: (value: string) => void;
  testId?: string;
  ariaLabel?: string;
  style?: CSSProperties;
}

export function AppSelect({ value, options, onChange, testId, ariaLabel, style }: Props) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  const pick = (v: string) => { setOpen(false); if (v !== value) onChange(v); };

  return (
    <>
      <button
        ref={btn}
        type="button"
        data-testid={testId}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="nodrag"
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', textAlign: 'left',
          background: 'var(--paper-2)', color: 'var(--ink)', border: '1px solid transparent', borderRadius: ctlRadius(6),
          fontFamily: 'var(--font-mono)', fontSize: 11, padding: '2px 6px', textTransform: 'none',
          ...style,
        }}
      >
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {current?.label ?? ''}
        </span>
        <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.4" style={{ flexShrink: 0, opacity: 0.6, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 120ms' }}>
          <path d="M1.5 3l2.5 2.5L6.5 3" />
        </svg>
      </button>
      <Popover anchor={btn.current} open={open} onClose={() => setOpen(false)} minWidth={160}>
        <OptionList value={value} options={options} pick={pick} testId={testId} ariaLabel={ariaLabel} />
      </Popover>
    </>
  );
}

/** From this many on, a field to find one stands over the list. */
const FIND_FROM = 9;

/**
 * The open list. Every row keeps its height whatever the number of them: a
 * long list scrolls (it used to squeeze sixteen tasks into the height of
 * eight), and typing a few letters leaves the ones you mean.
 */
function OptionList({ value, options, pick, testId, ariaLabel }: { value: string; options: readonly AppSelectOption[]; pick: (v: string) => void; testId: string | undefined; ariaLabel: string | undefined }) {
  const list = useRef<HTMLDivElement>(null);
  const [find, setFind] = useState('');
  const [at, setAt] = useState(() => Math.max(0, options.findIndex((o) => o.value === value)));
  const q = find.trim().toLowerCase();
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  const withFind = options.length >= FIND_FROM;
  // The chosen one is in sight when it opens, and the one the arrow keys are on.
  useLayoutEffect(() => {
    const el = list.current;
    const row = el?.children[at] as HTMLElement | undefined;
    if (!el || !row) return;
    if (row.offsetTop < el.scrollTop) el.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = row.offsetTop + row.offsetHeight - el.clientHeight;
  }, [at, q]);
  return (
    <div className="asl">
      {withFind && (
        <input
          className="asl-find" data-testid={testId ? `${testId}-find` : undefined} value={find} placeholder="Find" aria-label={ariaLabel ? `Find: ${ariaLabel}` : 'Find'} spellCheck={false}
          // A finger does not get the keyboard over the list it just opened.
          autoFocus={typeof window.matchMedia !== 'function' || !window.matchMedia('(pointer: coarse)').matches}
          onChange={(e) => { setFind(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') return;
            e.stopPropagation();
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))); }
            if (e.key === 'Enter' && shown[at]) { e.preventDefault(); pick(shown[at]!.value); }
          }}
        />
      )}
      <div ref={list} className="asl-list" role="listbox" aria-label={ariaLabel}>
        {shown.map((o, i) => (
          <button
            key={o.value}
            type="button"
            role="option"
            aria-selected={o.value === value}
            data-at={(withFind && i === at) || undefined}
            data-testid={testId ? `${testId}-option-${o.value || 'none'}` : undefined}
            title={o.label}
            onClick={() => pick(o.value)}
          >
            <span>{o.label}</span>
            {o.value === value && <svg width="12" height="12" viewBox="0 0 10 10" fill="none" stroke="var(--acid-ink, var(--acid))" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 5.2l2 2 4-4.4" /></svg>}
          </button>
        ))}
        {shown.length === 0 && <p>Nothing called that.</p>}
      </div>
    </div>
  );
}
