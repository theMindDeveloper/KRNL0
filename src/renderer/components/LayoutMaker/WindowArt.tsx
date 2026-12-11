// A window drawn small (the layout maker's board and presets): its name, its
// dot and a hint of what it shows, in the theme's own colours. Pure drawing.

import type { LayoutWindow } from '../../../shared/splitLayout';

/** A window's name as its header says it. */
export const WINDOW_TITLE: Readonly<Record<LayoutWindow, string>> = {
  pomo: 'Timer', todo: 'Todos', habit: 'Habits', calendar: 'Calendar', clock: 'Clock', analytics: 'Analytics', term: 'Terminal', canvas: 'Canvas',
};

/** Each window's dot, from the theme (window-frame.md: every window has one). */
export const WINDOW_DOT: Readonly<Record<LayoutWindow, string>> = {
  pomo: 'var(--k-dot-2, var(--rust))',
  todo: 'var(--k-dot-3, var(--acid))',
  habit: 'var(--k-dot-5, var(--rust))',
  calendar: 'var(--k-dot-4, var(--purple))',
  clock: 'var(--k-dot-1, var(--cyan))',
  analytics: 'var(--acid)',
  term: 'var(--cyan)',
  canvas: 'var(--ink-3)',
};

/** What the window shows, as a few strokes (fits any size; hidden when the card is tiny). */
function Hint({ w }: { w: LayoutWindow }) {
  const c = WINDOW_DOT[w];
  switch (w) {
    case 'pomo':
      return <div className="lm-art lm-art--time">25:00</div>;
    case 'clock':
      return (
        <svg className="lm-art" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="16" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.6" />
          <path d="M20 20 L20 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M20 20 L28 24" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M8 13 A14 14 0 0 1 22 6" fill="none" stroke={c} strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'calendar':
      return (
        <div className="lm-art lm-art--cal" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} style={i === 4 ? { background: `color-mix(in srgb, ${c} 16%, transparent)` } : undefined}>
              {i === 1 && <i style={{ top: '22%', height: '18%', background: `color-mix(in srgb, ${c} 55%, transparent)` }} />}
              {i === 4 && <i style={{ top: '48%', height: '26%', background: c }} />}
              {i === 5 && <i style={{ top: '30%', height: '14%', background: `color-mix(in srgb, var(--k-dot-5, var(--rust)) 55%, transparent)` }} />}
            </span>
          ))}
        </div>
      );
    case 'todo':
      return (
        <div className="lm-art lm-art--rows" aria-hidden="true">
          {[0.82, 0.64, 0.74, 0.5].map((wd, i) => <span key={i}><b style={{ background: i === 0 ? c : undefined }} /><em style={{ width: `${wd * 100}%` }} /></span>)}
        </div>
      );
    case 'habit':
      return (
        <div className="lm-art lm-art--dots" aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => <span key={i} style={[1, 2, 4, 5, 6, 9, 10].includes(i) ? { background: c } : undefined} />)}
        </div>
      );
    case 'analytics':
      return (
        <div className="lm-art lm-art--bars" aria-hidden="true">
          {[0.4, 0.7, 0.5, 0.9, 0.6].map((h, i) => <span key={i} style={{ height: `${h * 100}%`, background: i === 3 ? c : undefined }} />)}
        </div>
      );
    case 'term':
      return <div className="lm-art lm-art--term"><span style={{ color: c }}>›</span> krnl today</div>;
    case 'canvas':
    default:
      return <div className="lm-art lm-art--canvas" aria-hidden="true" />;
  }
}

export function WindowArt({ w, compact = false }: { w: LayoutWindow; compact?: boolean }) {
  return (
    <>
      <div className="lm-card__head">
        <span className="lm-card__dot" style={{ background: WINDOW_DOT[w] }} />
        <span className="lm-card__name">{WINDOW_TITLE[w]}</span>
      </div>
      {!compact && <div className="lm-card__body"><Hint w={w} /></div>}
    </>
  );
}
