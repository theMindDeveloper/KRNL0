// The Analytics kit (Decision 74): formatters, icons, the stat cards, the facts
// row, the tooltip and the small switches every chapter shares.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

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
  pct: (<><path d="M18.5 5.5l-13 13" /><circle cx="7" cy="7" r="2.2" /><circle cx="17" cy="17" r="2.2" /></>),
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
  /** The card's fill: a theme colour (`var(--an-card-focus)`) or a tag's or habit's own. */
  fill: string;
  icon: IconName;
  title?: string | undefined;
}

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
    mo.observe(document.documentElement, { attributes: true });
    return () => mo.disconnect();
  }, []);
  useLayoutEffect(() => {
    ref.current?.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      el.style.setProperty('--on', inkFor(getComputedStyle(el).backgroundColor));
    });
  });
  void themeTick;
}

export function StatCards({ cards, compact, twoRows }: { cards: readonly StatCard[]; compact: boolean; twoRows: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // The fill is a theme colour: when the theme changes, pick the text colour again.
  useInkOn(ref, '.an-card');
  return (
    <div ref={ref} className="an-cards" data-cols={twoRows ? 2 : 4} data-testid="analytics-cards">
      {cards.map((c) => (
        <div key={c.id} className="an-card" data-testid={`analytics-card-${c.id}`} title={c.title} style={{ ['--c' as string]: c.fill } as React.CSSProperties}>
          <span className="an-card__l"><span className="an-card__ic"><Icon name={c.icon} /></span><span>{c.label}</span></span>
          <span className="an-card__v">{c.value}</span>
          {!compact && <span className="an-card__c">{c.change ? <><Arrow dir={c.change.dir} />{c.change.text}</> : c.note ?? ' '}</span>}
        </div>
      ))}
    </div>
  );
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

// ── The tooltip ─────────────────────────────────────────────────────────────
export interface TipState { x: number; y: number; content: ReactNode }
/** A tooltip inside a chart box: placed beside the pointer, kept inside the box. */
export function Tip({ tip, box }: { tip: TipState | null; box: { width: number; height: number } }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!tip || !ref.current) { setPos(null); return; }
    const w = ref.current.offsetWidth, h = ref.current.offsetHeight;
    let left = tip.x + 14; if (left + w > box.width) left = tip.x - 14 - w;
    setPos({ left: Math.max(0, left), top: Math.max(0, Math.min(box.height - h, tip.y - h / 2)) });
  }, [tip, box.width, box.height]);
  if (!tip) return null;
  return <div ref={ref} className="an-tip" role="status" style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0 }}>{tip.content}</div>;
}

/** Pointer to chart coordinates. Divides by the drawn size, so it holds at any canvas zoom. */
export function localPoint(e: React.PointerEvent | React.MouseEvent, el: Element, w: number, h: number): [number, number] {
  const r = el.getBoundingClientRect();
  return [((e.clientX - r.left) * w) / Math.max(1, r.width), ((e.clientY - r.top) * h) / Math.max(1, r.height)];
}
