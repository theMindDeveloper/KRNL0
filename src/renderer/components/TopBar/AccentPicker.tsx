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

/** Smallest brightness at which dark text reads on (h, s); > 1 when none does. */
export function minReadableV(h: number, s: number): number {
  if (accentProblem(hsvToHex({ h, s, v: 1 }))) return 2;
  let lo = 0, hi = 1;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (accentProblem(hsvToHex({ h, s, v: m }))) lo = m; else hi = m; }
  return hi;
}

/** Most colour (at full brightness) dark text still reads on, for hue h. */
function maxReadableS(h: number): number {
  let lo = 0, hi = 1;
  if (!accentProblem(hsvToHex({ h, s: 1, v: 1 }))) return 1;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (accentProblem(hsvToHex({ h, s: m, v: 1 }))) hi = m; else lo = m; }
  return lo;
}

/**
 * The nearest readable point to (h, s, v), keeping the hue: raise the
 * brightness, and where even full brightness is too dark, take out colour.
 * Used live while dragging, so the knob stops at the edge of the shaded
 * too-dark area instead of jumping after you let go (owner, 2026-12-08:
 * "this menu is very bugged, changing colour snapping").
 */
export function readableHsv(c: Hsv): { hsv: Hsv; moved: boolean } {
  if (!accentProblem(hsvToHex(c))) return { hsv: c, moved: false };
  const vm = minReadableV(c.h, c.s);
  if (vm <= 1) return { hsv: { h: c.h, s: c.s, v: vm }, moved: true };
  return { hsv: { h: c.h, s: Math.min(c.s, maxReadableS(c.h)), v: 1 }, moved: true };
}

/** The too-dark area of the field for hue h, as a polygon in a 100 × 100 box. */
export function darkZone(h: number): { area: string; edge: string } {
  const pts: string[] = [];
  for (let i = 0; i <= 32; i++) {
    const s = i / 32;
    const y = (1 - Math.min(1, minReadableV(h, s))) * 100;
    pts.push(`${(s * 100).toFixed(2)},${y.toFixed(2)}`);
  }
  return { area: `0,100 ${pts.join(' ')} 100,100`, edge: pts.join(' ') };
}

function PickerPanel({ accent, onPick }: { accent: string; onPick: (hex: string | null) => void }): JSX.Element {
  // The picker's own place while it is open: never re-read from the saved
  // colour after its own pick (that made the knob jump, and a grey lost its hue).
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(accent));
  const [text, setText] = useState(accent.toUpperCase());
  const [moved, setMoved] = useState(false);
  const own = useRef<string | null>(null);
  const shown = hsvToHex(hsv);
  // A change made elsewhere (Reset, the terminal, another window): follow it.
  useEffect(() => {
    if (own.current === accent) return;
    setHsv((cur) => { const n = hexToHsv(accent); return n.s === 0 ? { ...n, h: cur.h } : n; });
    setText(accent.toUpperCase());
    setMoved(false);
  }, [accent]);

  const place = useCallback((c: Hsv): Hsv => {
    const r = readableHsv(c);
    setHsv(r.hsv);
    setMoved(r.moved);
    setText(hsvToHex(r.hsv).toUpperCase());
    return r.hsv;
  }, []);
  /** Use the colour shown (already readable). */
  const commit = useCallback((c: Hsv) => {
    const hex = hsvToHex(c);
    own.current = hex === ACCENT_DEFAULT ? ACCENT_DEFAULT : hex;
    onPick(hex === ACCENT_DEFAULT ? null : hex);
  }, [onPick]);

  const drag = (el: HTMLDivElement, e: React.PointerEvent, at: (x: number, y: number, rect: DOMRect) => Hsv): void => {
    el.setPointerCapture(e.pointerId);
    const rect = el.getBoundingClientRect();
    let last = place(at(e.clientX, e.clientY, rect));
    const move = (ev: PointerEvent): void => { last = place(at(ev.clientX, ev.clientY, rect)); };
    const up = (): void => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); commit(last); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const clamp = (n: number): number => Math.max(0, Math.min(1, n));
  const zone = darkZone(hsv.h);

  return (
    <div className="ap-panel" role="dialog" aria-label="Pick an accent colour" data-testid="settings-accent-picker">
      <div
        className="ap-field"
        role="slider"
        tabIndex={0}
        aria-label="Colour and brightness"
        aria-valuetext={shown.toUpperCase()}
        data-testid="settings-accent-field"
        style={{ width: FIELD_W, height: FIELD_H, background: `linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, ${hsvToHex({ h: hsv.h, s: 1, v: 1 })})` }}
        onPointerDown={(e) => { const h = hsv.h; drag(e.currentTarget, e, (x, y, r) => ({ h, s: clamp((x - r.left) / r.width), v: clamp(1 - (y - r.top) / r.height) })); }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.02;
          const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
          if (!d) return;
          e.preventDefault();
          commit(place({ h: hsv.h, s: clamp(hsv.s + d[0]!), v: clamp(hsv.v + d[1]!) }));
        }}
      >
        {/* Too dark for the dark text drawn on the accent: shaded, and the knob stops at its edge. */}
        <svg className="ap-dark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polygon points={zone.area} />
          <polyline points={zone.edge} />
        </svg>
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
        data-testid="settings-accent-hue"
        onPointerDown={(e) => { const { s: s0, v: v0 } = hsv; drag(e.currentTarget, e, (x, _y, r) => ({ h: clamp((x - r.left) / r.width) * 359.9, s: s0, v: v0 })); }}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0;
          if (!d) return;
          e.preventDefault();
          commit(place({ ...hsv, h: (hsv.h + d + 360) % 360 }));
        }}
      >
        <span className="ap-hue__knob" style={{ left: `${(hsv.h / 360) * 100}%`, background: hsvToHex({ h: hsv.h, s: 1, v: 1 }) }} />
      </div>
      <div className="ap-presets" role="radiogroup" aria-label="Preset colours">
        {ACCENT_PRESETS.map((p) => {
          const on = shown === p.hex;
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
              onClick={() => commit(place(hexToHsv(p.hex)))}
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
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const h = parseAccent(text); if (h) commit(place(hexToHsv(h))); } }}
            onBlur={() => { const h = parseAccent(text); if (h && h !== shown) commit(place(hexToHsv(h))); }}
          />
        </label>
        <button type="button" className="cs-btn cs-btn--s" data-testid="settings-accent-reset" disabled={accent === ACCENT_DEFAULT && shown === ACCENT_DEFAULT} onClick={() => { own.current = null; setMoved(false); onPick(null); }}>
          Reset
        </button>
      </div>
      {moved && <div className="ap-note" role="status" data-testid="settings-accent-moved">Darker shades are shaded off: dark text on them would be hard to read.</div>}
      <div className="ap-preview" aria-hidden>
        <span className="ap-preview__label">Looks like</span>
        <span className="ap-preview__btn" style={{ background: shown }}>Start</span>
        <span className="ap-preview__dot" style={{ background: shown }}>8</span>
        <span className="ap-preview__line" style={{ background: shown }} />
      </div>
    </div>
  );
}
