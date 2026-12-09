// Settings › General › Appearance › Font (owner, 2026-12-08): the app's words
// in any font installed on this computer. A button shows the font in its own
// letters; it opens a searchable list of the computer's fonts (each drawn in
// itself), with Default first. If the system does not share its fonts, a name
// can be typed. Applied by themes/appFont.ts; `krnl theme font` does the same.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Popover } from '../ui/Popover';
import { loadAppFont, localFontFamilies, onAppFontChange, saveAppFont } from '../../themes/appFont';

const SHOWN = 120; // rows drawn at once (each in its own font)

export function FontPicker(): JSX.Element {
  const [font, setFont] = useState<string | null>(() => loadAppFont());
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  useEffect(() => onAppFontChange(() => setFont(loadAppFont())), []);
  return (
    <div data-testid="settings-font" style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 14 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="st-row__title">Font</div>
        <div className="st-row__hint">The words in windows and menus, from the fonts on this computer. Times and numbers keep their own. On this device only.</div>
      </div>
      <button
        ref={anchor}
        type="button"
        className="ap-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Font: ${font ?? 'default'}, change`}
        data-testid="settings-font-open"
        onClick={() => setOpen((o) => !o)}
        style={{ fontFamily: 'var(--font-read)', paddingLeft: 10, maxWidth: 240 }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{font ?? 'Default'}</span>
        <Sample family={font} />
      </button>
      <Popover anchor={anchor.current} open={open} onClose={() => setOpen(false)} minWidth={280}>
        <FontList current={font} onPick={(f) => { saveAppFont(f); setOpen(false); }} />
      </Popover>
    </div>
  );
}

function FontList({ current, onPick }: { current: string | null; onPick: (family: string | null) => void }): JSX.Element {
  const [all, setAll] = useState<string[] | null | 'loading'>('loading');
  const [q, setQ] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void localFontFamilies().then((f) => { if (live) setAll(f); });
    return () => { live = false; };
  }, []);
  const shown = useMemo(() => {
    if (!Array.isArray(all)) return [];
    const needle = q.trim().toLowerCase();
    return (needle ? all.filter((f) => f.toLowerCase().includes(needle)) : all).slice(0, SHOWN);
  }, [all, q]);
  const typed = q.trim();
  const useTyped = (): void => {
    if (!typed) return;
    const err = saveAppFont(typed);
    if (err) { setProblem(err); return; }
    onPick(typed);
  };
  // The name in the app's own font (a symbol font would turn it into
  // pictures), the font itself in a small sample at the right (owner,
  // 2026-12-09: rows squeezed into each other and some names were unreadable).
  const row = (label: string, family: string | null, testId: string): JSX.Element => (
    <button
      key={testId}
      type="button"
      data-testid={testId}
      aria-pressed={current === family}
      className="fp-row"
      onClick={() => onPick(family)}
    >
      <span className="fp-row__name">{label}</span>
      <Sample family={family} />
    </button>
  );
  return (
    <div role="dialog" aria-label="Choose a font" className="fp-panel">
      <input
        autoFocus
        className="fp-search"
        placeholder={all === null ? 'Type a font name' : 'Search fonts'}
        aria-label={all === null ? 'Font name' : 'Search fonts'}
        data-testid="settings-font-search"
        value={q}
        onChange={(e) => { setQ(e.target.value); setProblem(null); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (shown[0] && all !== null) onPick(shown[0]); else useTyped(); } }}
      />
      <div className="fp-list">
        {row('Default', null, 'settings-font-default')}
        {all === 'loading' && <div className="fp-note">Reading your fonts…</div>}
        {all === null && (
          <div className="fp-note">
            This computer did not share its font list. Type the name of an installed font and press Enter.
          </div>
        )}
        {Array.isArray(all) && shown.map((f) => row(f, f, `settings-font-${f}`))}
        {Array.isArray(all) && shown.length === 0 && typed && (
          <div className="fp-note">No font called “{typed}”. Press Enter to use it anyway.</div>
        )}
        {problem && <div className="fp-note" role="alert">{problem}</div>}
      </div>
    </div>
  );
}

/** "Aa" in the font, clipped to one line: shows what it looks like whatever its metrics. */
function Sample({ family }: { family: string | null }): JSX.Element {
  return <span aria-hidden className="fp-sample" style={{ fontFamily: family ? `"${family}", var(--font-read)` : 'var(--font-read)' }}>Aa</span>;
}
