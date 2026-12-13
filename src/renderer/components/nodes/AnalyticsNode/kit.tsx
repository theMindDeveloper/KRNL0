// The Analytics kit (Decision 78): formatters, icons, the stat cards, the facts
// row, the tooltip and the small switches every chapter shares.

import { StatValue, statLabel } from '../StatValue';
import { slotFills } from '../cardPalette';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ReadLine } from '../readout';
import { useElementSize } from '../../../analytics/useElementSize';

const nf = new Intl.NumberFormat('en');
export const fmtN = (n: number): string => nf.format(Math.round(n));
export function hm(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m}m`;
  const r = m % 60;
  return `${nf.format(Math.floor(m / 60))}h${r ? ` ${String(r).padStart(2, '0')}m` : ''}`;
}
export const hh = (h: number): string => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;
export const clock = (t: number): string => { const h = Math.floor(t); const m = Math.round((t - h) * 60); return `${String(m === 60 ? h + 1 : h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WDL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dow = (ymd: string): number => (new Date(`${ymd}T12:00:00`).getDay() + 6) % 7;
/** "Tue 8 Dec" */
export const dShort = (ymd: string): string => `${WD[dow(ymd)]} ${Number(ymd.slice(8, 10))} ${MON[Number(ymd.slice(5, 7)) - 1]}`;
/** "8 Dec" */
export const dMonth = (ymd: string): string => `${Number(ymd.slice(8, 10))} ${MON[Number(ymd.slice(5, 7)) - 1]}`;
/** "8 Dec – 14 Dec"; when the two ends fall in different years, each end says its year
 *  ("15 Dec 2025 – 13 Dec 2026"), so a year-long span never reads backwards. */
export const dSpan = (a: string, b: string): string =>
  a.slice(0, 4) === b.slice(0, 4) ? `${dMonth(a)} – ${dMonth(b)}` : `${dMonth(a)} ${a.slice(0, 4)} – ${dMonth(b)} ${b.slice(0, 4)}`;
/** "Tuesday 8 December" */
export const dLong = (ymd: string): string => `${WDL[dow(ymd)]} ${Number(ymd.slice(8, 10))} ${MONL[Number(ymd.slice(5, 7)) - 1]}`;

// ── Icons: 24 px line glyphs, the app's stroke ─────────────────────────────
const PATHS: Record<string, ReactNode> = {
  focus: (<><circle cx="12" cy="13" r="7.5" /><path d="M12 9.5V13l2.4 1.6M9.5 3h5" /></>),
  tasks: (<path d="M5 12.5l4.5 4.5L19 7" />),
  habits: (<path d="M12 21c-4 0-7-2.8-7-6.8 0-3.3 2.4-5.2 3.6-8.2.4 2 1.6 3.2 2.9 3.6C11 6.5 12.8 4.2 15 3c-.4 3 1.4 4.8 2.6 6.6.9 1.4 1.4 2.8 1.4 4.6 0 4-3 6.8-7 6.8z" />),
  sessions: (<><path d="M4 8l8-4 8 4-8 4z" /><path d="M4 12.5l8 4 8-4" /><path d="M4 17l8 4 8-4" /></>),
  day: (<><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 10h16M9 3v4M15 3v4" /></>),
  hour: (<><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>),
  wave: (<path d="M3 13h3.5l2.5-6 4 11 2.5-5H21" />),
  off: (<><circle cx="12" cy="12" r="8" /><path d="M6.5 17.5l11-11" /></>),
  tag: (<><path d="M3.5 12.5V4h8.5l8.5 8.5-8 8z" /><circle cx="8" cy="8.5" r="1.4" /></>),
  list: (<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />),
  star: (<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8-4.3-4.1 5.9-.8z" />),
  target: (<><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r=".8" /></>),
  plan: (<><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 9h6M9 13h6M9 17h3" /></>),
  over: (<><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17.2v.3" /></>),
  pct: (<><path d="M4.5 17a8 8 0 1 1 15 0" /><path d="M12 13l3.5-4" /><circle cx="12" cy="13.5" r="1.2" /></>),
};
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 12 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;
}
export function Chevron({ left }: { left?: boolean }) {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d={left ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></svg>;
}
function Arrow({ dir }: { dir: 'up' | 'down' | 'flat' }) {
  return <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: `rotate(${dir === 'up' ? 0 : dir === 'down' ? 180 : 90}deg)` }}><path d="M12 19V5M6 11l6-6 6 6" /></svg>;
}

// ── Change against the period before ────────────────────────────────────────
export interface Change { text: string; dir: 'up' | 'down' | 'flat' }
/** "4h 18m less", "6 fewer", "same as before"; null when there was nothing before. */
export function changeOf(now: number, before: number, fmt: ((n: number) => string) | null, countable: boolean): Change | null {
  if (before <= 0 && now <= 0) return null;
  const d = Math.round(now - before);
  if (d === 0) return { text: 'same as before', dir: 'flat' };
  return { text: `${fmt ? fmt(Math.abs(d)) : fmtN(Math.abs(d))} ${d > 0 ? 'more' : countable ? 'fewer' : 'less'}`, dir: d > 0 ? 'up' : 'down' };
}

// ── Stat cards ──────────────────────────────────────────────────────────────
export interface StatCard {
  id: string;
  label: string;
  value: ReactNode;
  /** A change gets an arrow; a plain note gets none. */
  change?: Change | null | undefined;
  note?: string | undefined;
  /** The card's fill, a KRNL0 palette colour (`var(--an-card-focus)`), never a tag's or habit's own:
   *  a row never shows a colour twice (cardPalette.ts distinctFills). */
  fill: string;
  icon: IconName;
  title?: string | undefined;
  /** What the card opens to: the window in the card's colour, with more. */
  detail?: CardDetail | undefined;
}

export interface CardDetail { title: string; sub: string; body: ReactNode }

/** How far an open card reaches past the row of cards, in px (analytics.css .an-sheet has the same). */
export const SHEET_BLEED = 3;

/** Near-black or near-white, whichever reads on a fill (WCAG relative luminance). */
function inkFor(css: string): string {
  const m = css.match(/[\d.]+/g);
  if (!m || m.length < 3) return '#141414';
  const [r, g, b] = m.slice(0, 3).map(Number).map((v) => (css.startsWith('color(') ? v : v / 255)).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#141414' : '#fafafa';
}

/** Sets `--on` (black or white text) on every `selector` inside `ref` from
 *  its solid fill, and again when the theme changes. */
export function useInkOn(ref: React.RefObject<HTMLElement>, selector: string): void {
  const [themeTick, setThemeTick] = useState(0);
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const mo = new MutationObserver(() => setThemeTick((t) => t + 1));
    // only what can change a theme colour: other attributes on <html> (a drag, a sash) must not re-render the cards.
    // Not `class`: no theme sets one, and the canvas sets one while a button is held over it (CanvasFlow,
    // krnl-pointer-held), which re-rendered every card at the start and end of each pan and drag.
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style', 'data-dock', 'data-ui-mode'] });
    return () => mo.disconnect();
  }, []);
  useLayoutEffect(() => {
    ref.current?.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      el.style.setProperty('--on', inkFor(getComputedStyle(el).backgroundColor));
    });
  });
  void themeTick;
}

export function StatCards({ cards, compact, twoRows, onOpen }: { cards: readonly StatCard[]; compact: boolean; twoRows: boolean; onOpen?: (card: StatCard, el: HTMLElement) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // The fill is a theme colour: when the theme changes, pick the text colour again.
  useInkOn(ref, '.an-card');
  const fills = slotFills(cards.length);
  return (
    <div ref={ref} className="an-cards kw-stats" data-cols={twoRows ? 2 : 4} data-testid="analytics-cards">
      {cards.map((c, i) => {
        const inner = (
          <>
            {/* the note first in the page (it is placed absolutely): .kw-stat__c ~ .kw-stat__v keeps the number clear of it without :has() */}
            {!compact && (c.change || c.note) && <span className="kw-stat__c">{c.change ? <><Arrow dir={c.change.dir} />{c.change.text}</> : c.note}</span>}
            <span className="kw-stat__ic" aria-hidden="true"><Icon name={c.icon} size={24} /></span><span className="kw-stat__l">{statLabel(c.label)}</span>
            <StatValue>{c.value}</StatValue>
          </>
        );
        const style = { ['--c' as string]: fills[i] } as React.CSSProperties;
        return c.detail && onOpen
          ? <button key={c.id} type="button" className="an-card kw-stat nodrag" data-testid={`analytics-card-${c.id}`} title={c.title} style={style} aria-haspopup="dialog" onMouseDown={stop} onClick={(e) => { e.stopPropagation(); onOpen(c, e.currentTarget); }}>{inner}</button>
          : <div key={c.id} className="an-card kw-stat" data-testid={`analytics-card-${c.id}`} title={c.title} style={style}>{inner}</div>;
      })}
    </div>
  );
}

// ── A card, opened: the window in the card's colour ─────────────────────────
// It grows from the card itself (a clip that opens from the card's box to the
// whole picture area), its parts arrive one after another, and it closes back
// into the card. Same movement as the Health window's cards. The sheet is
// solid all the way (only its clip moves); a plain layer behind it fades in
// so the window does not show in its rounded corners.
/** How long the clip takes to open or close (analytics.css `.an-sheet`). */
/** A card opens in 220 ms and closes in 150 ms (owner: "much snappier"). */
export const SHEET_MS = 220;
const SHEET_CLOSE_MS = 170;
/** The card's box inside the sheet's box, as clip-path inset() lengths (canvas zoom divided out). */
function insetOf(sheet: HTMLElement, card: HTMLElement): string {
  const s = sheet.getBoundingClientRect(), c = card.getBoundingClientRect(), k = s.width / (sheet.offsetWidth || 1) || 1;
  return `${(c.top - s.top) / k}px ${(s.right - c.right) / k}px ${(s.bottom - c.bottom) / k}px ${(c.left - s.left) / k}px`;
}
export function CardSheet({ card, from, onClose }: { card: StatCard; from: HTMLElement; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  // `data-open` is set on the elements, never through React state: the growth starts in
  // the frame of the click, with no second render and no timer before it (owner,
  // 2026-12-13: "you click, and there is like 1 second"; statCardOpen.test.tsx).
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    closing.current = false;
    // Reading the sheet's style or box makes the browser work out its clip
    // (fully open, as --from is not set yet); setting --from after that would
    // play a transition from open to the card. So the start is set with the
    // transition off and flushed, and then it opens: the open plays from the card's box.
    el.style.transition = 'none';
    el.removeAttribute('data-open'); el.removeAttribute('data-settled');
    el.style.setProperty('--on', inkFor(getComputedStyle(el).backgroundColor));
    // A little larger than the row of cards under it: two edges in the same place leave a
    // coloured hairline on a zoomed canvas (owner, 2026-12-13: the neighbours peeked out).
    const row = from.closest('.kw-stats')?.getBoundingClientRect();
    if (row && row.width > 0) {
      el.style.right = '0px';
      const s = el.getBoundingClientRect(), k = s.width / (el.offsetWidth || 1) || 1;
      const right = `${Math.min(0, (s.right - row.right) / k) - SHEET_BLEED}px`;
      el.style.right = right;
      if (backRef.current) backRef.current.style.right = right;
    }
    el.style.setProperty('--from', insetOf(el, from));
    void el.offsetWidth;
    el.style.transition = '';
    el.setAttribute('data-open', '');
    backRef.current?.setAttribute('data-open', '');
    // At rest the sheet has no clip (its rounded corners are plain): a clipped picture inside the
    // zoomed canvas can be drawn on a layer of its own and go soft after a zoom.
    const s = window.setTimeout(() => { if (el.hasAttribute('data-open')) el.setAttribute('data-settled', ''); }, SHEET_MS + 40);
    el.querySelector<HTMLButtonElement>('.an-sheet__close')?.focus({ preventScroll: true });
    return () => window.clearTimeout(s);
  }, [from]);
  const closeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  /** `keyboard`: closed with Esc or the keyboard, so the focus goes back to
   *  the card. A click or a tap leaves no focus ring behind. */
  const close = (keyboard: boolean): void => {
    if (closing.current) return; closing.current = true;
    // It closes into the card where the card is now (the chapter may have scrolled).
    if (ref.current && from.isConnected) ref.current.style.setProperty('--from', insetOf(ref.current, from));
    // The clip comes back (full size, so nothing shows) before it closes into the card.
    if (ref.current?.hasAttribute('data-settled')) { ref.current.style.transition = 'none'; ref.current.removeAttribute('data-settled'); void ref.current.offsetWidth; ref.current.style.transition = ''; }
    ref.current?.removeAttribute('data-open');
    backRef.current?.removeAttribute('data-open');
    // With reduced motion nothing moves, so it goes at once (no sheet held in the card's box).
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
    closeTimer.current = window.setTimeout(() => {
      // Only the sheet's own focus is let go: whatever was clicked meanwhile keeps its focus.
      const active = document.activeElement;
      if (!keyboard && active instanceof HTMLElement && ref.current?.contains(active)) active.blur();
      onClose();
      if (keyboard && from.isConnected) from.focus({ preventScroll: true });
    }, still ? 0 : SHEET_CLOSE_MS);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); close(true); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const d = card.detail!;
  return (
    <>
    <div ref={backRef} className="an-sheet-back" aria-hidden="true" />
    <section ref={ref} className="an-sheet nodrag" role="dialog" aria-label={d.title} data-testid={`analytics-sheet-${card.id}`} style={{ ['--c' as string]: from.style.getPropertyValue('--c') || card.fill } as React.CSSProperties} onMouseDown={stop} onClick={stop}>
      <div className="an-sheet__h">
        <span className="an-sheet__ic"><Icon name={card.icon} size={18} /></span>
        <h3>{d.title}<small>{d.sub}</small></h3>
        <button type="button" className="an-sheet__close" aria-label="Close" onClick={(e) => close(e.detail === 0)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      </div>
      <div className="an-sheet__b">{d.body}</div>
    </section>
    </>
  );
}

/** The opened card's big figure and its one sentence. */
export function XLead({ value, children }: { value: ReactNode; children?: ReactNode }) {
  return <div className="an-sheet__lead"><div className="an-sheet__big">{value}</div>{children && <p className="an-sheet__say">{children}</p>}</div>;
}
/** A titled block inside an opened card. `grow`: it takes the height left over. */
export function XBlock({ title, children, grow }: { title: string; children: ReactNode; grow?: boolean }) {
  return <div className={`an-sheet__blk${grow ? ' an-sheet__blk--grow' : ''}`}><h4>{title}</h4>{children}</div>;
}
/** Two blocks side by side when the window is wide, one above the other when narrow. */
export function XPair({ children }: { children: ReactNode }) {
  return <div className="an-sheet__pair">{children}</div>;
}
/** Columns in the card's ink: one per day (or per bin), an optional level line.
 *  Inside a growing block they take its height (between 90 and 300 px). */
export function XColumns({ values, labels, level, levelLabel, tip, ticks }: { values: readonly number[]; labels: readonly [string, string]; level?: number | undefined; levelLabel?: string | undefined; tip: (i: number) => string; ticks?: readonly string[] | undefined }) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  const height = Math.max(70, Math.min(520, size.height - 16));
  const W = size.width, n = Math.max(1, values.length), mx = Math.max(1, level ?? 0, ...values), pitch = W / n, bw = Math.max(2, Math.min(n <= 12 ? 40 : 18, pitch * (n <= 12 ? 0.5 : 0.62)));
  const y = (v: number): number => height - (v / mx) * (height - 4);
  return (
    <>
    {level !== undefined && level > 0 && levelLabel && <div className="an-sheet__key"><i />{levelLabel}</div>}
    <div ref={ref} className="an-sheet__cols">
      {W > 0 && size.height > 0 && (
        <svg width={W} height={height + 16} viewBox={`0 0 ${W} ${height + 16}`} role="img" aria-label={`${labels[0]} to ${labels[1]}`}>
          {values.map((v, i) => <rect key={i} x={i * pitch + (pitch - bw) / 2} y={y(v)} width={bw} height={Math.max(v > 0 ? 2 : 0, height - y(v))} rx={Math.min(3, bw / 2)} fill="currentColor" fillOpacity={v > 0 ? 0.82 : 0}><title>{tip(i)}</title></rect>)}
          {values.map((v, i) => v === 0 ? <rect key={`z${i}`} x={i * pitch + (pitch - bw) / 2} y={height - 2} width={bw} height={2} rx={1} fill="currentColor" fillOpacity={0.22} /> : null)}
          {level !== undefined && level > 0 && <line x1={0} x2={W} y1={y(level)} y2={y(level)} stroke="currentColor" strokeOpacity={0.6} strokeDasharray="3 3" />}
          {ticks
            ? ticks.map((t, i) => (t ? <text key={`k${i}`} x={i * pitch + pitch / 2} y={height + 13} fontSize={11} textAnchor="middle" fill="currentColor" fillOpacity={0.7}>{t}</text> : null))
            : <><text x={0} y={height + 13} fontSize={11} fill="currentColor" fillOpacity={0.7}>{labels[0]}</text><text x={W} y={height + 13} fontSize={11} textAnchor="end" fill="currentColor" fillOpacity={0.7}>{labels[1]}</text></>}
        </svg>
      )}
    </div>
    </>
  );
}
/** Rows of name, bar and value, in the card's ink. */
export function XRows({ rows }: { rows: ReadonlyArray<{ label: string; value: string; frac: number; dot?: string | undefined }> }) {
  return (
    <div className="an-sheet__rows">
      {rows.map((r) => (
        <div key={r.label} className="an-sheet__row">
          <span className="an-sheet__rl">{r.dot && <i style={{ background: r.dot }} />}<span>{r.label}</span></span>
          <span className="an-sheet__rv">{r.value}</span>
          <span className="an-sheet__bar"><i style={{ width: `${Math.max(0, Math.min(1, r.frac)) * 100}%` }} /></span>
        </div>
      ))}
    </div>
  );
}
/** Small figures side by side, in the card's ink. */
export function XFigures({ items }: { items: ReadonlyArray<{ label: string; value: ReactNode }> }) {
  return <div className="an-sheet__figs">{items.map((f) => <div key={f.label}><span>{f.label}</span><b>{f.value}</b></div>)}</div>;
}

export function Facts({ items, testId }: { items: ReadonlyArray<{ label: string; value: ReactNode; title?: string }>; testId?: string }) {
  return (
    <div className="an-facts" data-testid={testId} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((f) => (
        <div key={f.label} className="an-fact" title={f.title}><span className="an-fact__l">{f.label}</span><span className="an-fact__v">{f.value}</span></div>
      ))}
    </div>
  );
}

// ── Switches ────────────────────────────────────────────────────────────────
const stop = (e: React.SyntheticEvent) => e.stopPropagation();
export function Seg<T extends string>({ value, options, onPick, label, testId }: { value: T; options: ReadonlyArray<readonly [T, string]>; onPick: (v: T) => void; label: string; testId?: string }) {
  return (
    <div className="an-seg nodrag" role="group" aria-label={label} data-testid={testId}>
      {options.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={value === k} data-testid={testId ? `${testId}-${k}` : undefined} onMouseDown={stop} onClick={(e) => { stop(e); onPick(k); }}>{l}</button>
      ))}
    </div>
  );
}

export function Period({ label, earlier, later, onEarlier, onLater, unit }: { label: string; earlier: boolean; later: boolean; onEarlier: () => void; onLater: () => void; unit: string }) {
  return (
    <span className="an-period nodrag" data-testid="analytics-period">
      <button type="button" aria-label={`Earlier ${unit}`} disabled={!earlier} onMouseDown={stop} onClick={(e) => { stop(e); onEarlier(); }}><Chevron left /></button>
      <span>{label}</span>
      <button type="button" aria-label={`Later ${unit}`} disabled={!later} onMouseDown={stop} onClick={(e) => { stop(e); onLater(); }}><Chevron /></button>
    </span>
  );
}

// ── The readout (the Health window's small tooltip) ─────────────────────────
// Pointing at a picture never opens a box that follows the pointer: the
// chapter's title row says, on one line, what is under it, and goes back to
// the title when the pointer leaves. The picture marks the spot itself.
/** Tells the chapter's title row what is under the pointer (null: nothing). */
export type { Read, ReadLine } from '../readout';
/** A `data-read` text ("Tue 8 Dec: 2h 10m") as a readout: the name in ink, then the value. */
export function readOf(text: string): ReadLine {
  const i = text.indexOf(': ');
  return i < 0 ? { head: text } : { head: text.slice(0, i), parts: [{ text: text.slice(i + 2), kind: 'more' }] };
}

/** Pointer to chart coordinates. Divides by the drawn size, so it holds at any canvas zoom. */
export function localPoint(e: React.PointerEvent | React.MouseEvent, el: Element, w: number, h: number): [number, number] {
  const r = el.getBoundingClientRect();
  return [((e.clientX - r.left) * w) / Math.max(1, r.width), ((e.clientY - r.top) * h) / Math.max(1, r.height)];
}
