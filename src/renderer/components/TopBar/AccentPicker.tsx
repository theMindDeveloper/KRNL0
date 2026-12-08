// Settings → General → Appearance: the accent colour (owner, 2026-11-24).
// Owner, 2026-12-08: "a color picker when you click on the color, so you have
// all the colors as options" — draft A on the canvas "KRNL0 0.20 UI drafts":
// the row shows the colour; a click opens an app-styled picker (never the
// system one) with a colour field, a hue bar, the eight presets, a hex field,
// Reset and a small preview. A colour too dark for the dark text on buttons is
// lightened just enough, and the picker says so.

import { useCallback, useEffect, useRef, useState } from 'react';
import { ACCENT_DEFAULT, ACCENT_PRESETS, accentProblem, loadAccent, onAccentChange, parseAccent, saveAccent } from '../../themes/accent';
import { Popover } from '../ui/Popover';

// ── Colour maths (HSV ⇄ #rrggbb) ───────────────────────────────────────────

export interface Hsv { h: number; s: number; v: number }

export function hexToHsv(hex: string): Hsv {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const to = (n: number): string => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/**
 * The colour as picked, or the nearest lighter one that dark text can be read
 * on (raise the brightness, then take out colour), and whether it was moved.
 */
export function readableAccent(hex: string): { hex: string; moved: boolean } {
  if (!accentProblem(hex)) return { hex, moved: false };
  const c = hexToHsv(hex);
  for (let v = c.v; v <= 1.0001; v += 0.01) {
    const h = hsvToHex({ ...c, v: Math.min(1, v) });
    if (!accentProblem(h)) return { hex: h, moved: true };
  }
  for (let s = c.s; s >= 0; s -= 0.02) {
    const h = hsvToHex({ h: c.h, s: Math.max(0, s), v: 1 });
    if (!accentProblem(h)) return { hex: h, moved: true };
  }
  return { hex: ACCENT_DEFAULT, moved: true };
}

// ── The picker ─────────────────────────────────────────────────────────────

const FIELD_W = 248;
const FIELD_H = 148;

export function AccentPicker(): JSX.Element {
  const [accent, setAccent] = useState<string>(() => loadAccent() ?? ACCENT_DEFAULT);
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  useEffect(() => onAccentChange(() => setAccent(loadAccent() ?? ACCENT_DEFAULT)), []);

  return (
    <div data-testid="settings-accent" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="st-row__title">Accent colour</div>
        <div className="st-row__hint">Buttons, today, the time now and what is selected. On this device only.</div>
      </div>
      <button
        ref={anchor}
        type="button"
        className="ap-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Accent colour ${accent.toUpperCase()}: change`}
        data-testid="settings-accent-open"
        onClick={() => setOpen((o) => !o)}
        style={{ boxShadow: `inset 0 0 0 1px ${accent}` }}
      >
        <span className="ap-chip" style={{ background: accent }} />
        {accent.toUpperCase()}
      </button>
      <Popover anchor={anchor.current} open={open} onClose={() => setOpen(false)} minWidth={FIELD_W + 28}>
        <PickerPanel accent={accent} onPick={(hex) => { saveAccent(hex); setAccent(loadAccent() ?? ACCENT_DEFAULT); }} />
      </Popover>
    </div>
  );
}

function PickerPanel({ accent, onPick }: { accent: string; onPick: (hex: string | null) => void }): JSX.Element {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(accent));
  const [text, setText] = useState(accent.toUpperCase());
  const [moved, setMoved] = useState(false);
  const shown = hsvToHex(hsv);
  // Follow a change made elsewhere (a preset, Reset, the CLI).
  useEffect(() => { setHsv(hexToHsv(accent)); setText(accent.toUpperCase()); }, [accent]);

  /** Use a colour: lightened if dark text could not be read on it. */
  const commit = useCallback((hex: string) => {
    const r = readableAccent(hex);
    setMoved(r.moved);
    onPick(r.hex === ACCENT_DEFAULT ? null : r.hex);
  }, [onPick]);

  const drag = (el: HTMLDivElement, e: React.PointerEvent, at: (x: number, y: number, rect: DOMRect) => Hsv): void => {
    el.setPointerCapture(e.pointerId);
    const rect = el.getBoundingClientRect();
    let last = at(e.clientX, e.clientY, rect);
    setHsv(last);
    const move = (ev: PointerEvent): void => { last = at(ev.clientX, ev.clientY, rect); setHsv(last); setText(hsvToHex(last).toUpperCase()); };
    const up = (): void => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); commit(hsvToHex(last)); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const clamp = (n: number): number => Math.max(0, Math.min(1, n));

  return (
    <div className="ap-panel" role="dialog" aria-label="Pick an accent colour" data-testid="settings-accent-picker">
      <div
        className="ap-field"
        role="slider"
        tabIndex={0}
        aria-label="Colour and brightness"
        aria-valuetext={shown.toUpperCase()}
        style={{ width: FIELD_W, height: FIELD_H, background: `linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, ${hsvToHex({ h: hsv.h, s: 1, v: 1 })})` }}
        onPointerDown={(e) => drag(e.currentTarget, e, (x, y, r) => ({ h: hsv.h, s: clamp((x - r.left) / r.width), v: clamp(1 - (y - r.top) / r.height) }))}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.02;
          const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
          if (!d) return;
          e.preventDefault();
          const next = { h: hsv.h, s: clamp(hsv.s + d[0]!), v: clamp(hsv.v + d[1]!) };
          setHsv(next); commit(hsvToHex(next));
        }}
      >
        <span className="ap-knob" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: shown }} />
      </div>
      <div
        className="ap-hue"
        role="slider"
        tabIndex={0}
        aria-label="Hue"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        onPointerDown={(e) => drag(e.currentTarget, e, (x, _y, r) => ({ ...hsv, h: clamp((x - r.left) / r.width) * 359.9 }))}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0;
          if (!d) return;
          e.preventDefault();
          const next = { ...hsv, h: (hsv.h + d + 360) % 360 };
          setHsv(next); commit(hsvToHex(next));
        }}
      >
        <span className="ap-hue__knob" style={{ left: `${(hsv.h / 360) * 100}%`, background: hsvToHex({ h: hsv.h, s: 1, v: 1 }) }} />
      </div>
      <div className="ap-presets" role="radiogroup" aria-label="Preset colours">
        {ACCENT_PRESETS.map((p) => {
          const on = accent === p.hex;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={p.name}
              title={p.name}
              data-testid={`settings-accent-${p.id}`}
              className="ap-preset"
              onClick={() => commit(p.hex)}
              style={{ background: p.hex, boxShadow: on ? `0 0 0 2px var(--paper-2), 0 0 0 4px ${p.hex}` : undefined }}
            />
          );
        })}
      </div>
      <div className="ap-row">
        <label className="ap-hex">
          <span className="ap-chip" style={{ background: parseAccent(text) ?? shown }} />
          <input
            data-testid="settings-accent-hex"
            aria-label="Any colour (#rrggbb)"
            value={text}
            spellCheck={false}
            data-own-escape
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const h = parseAccent(text); if (h) commit(h); } }}
            onBlur={() => { const h = parseAccent(text); if (h && h !== accent) commit(h); }}
          />
        </label>
        <button type="button" className="cs-btn cs-btn--s" data-testid="settings-accent-reset" disabled={accent === ACCENT_DEFAULT} onClick={() => { setMoved(false); onPick(null); }}>
          Reset
        </button>
      </div>
      {moved && <div className="ap-note" role="status" data-testid="settings-accent-moved">Made a little lighter, so dark text on it stays readable.</div>}
      <div className="ap-preview" aria-hidden>
        <span className="ap-preview__label">Looks like</span>
        <span className="ap-preview__btn" style={{ background: accent }}>Start</span>
        <span className="ap-preview__dot" style={{ background: accent }}>8</span>
        <span className="ap-preview__line" style={{ background: accent }} />
      </div>
    </div>
  );
}
