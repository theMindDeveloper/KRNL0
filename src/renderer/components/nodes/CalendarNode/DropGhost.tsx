// Decision 61 — the ONE look of anything carried onto the Calendar, whatever
// it is (a plan from Todo, a task card by its grip or on the canvas, a block
// moved on the Calendar, a repeating event, a habit, an edge pulled to resize):
//
//  • On the Calendar: the ghost. The thing itself, drawn solid at the slot it
//    would land on (its name, its times), gliding from slot to slot. While a
//    thing on the Calendar is moved or resized, its original steps back (0.35).
//    The owner picked the repeating-event drag as the model (2026-11-21).
//  • At the pointer: never a browser drag picture. Something carried from
//    outside the Calendar is a small box in its colour; a canvas card shrinks
//    into that box while it is over the Calendar.
//
// Both move without React: the ghost is one element per Calendar grid, moved
// by transform in an animation frame; the box is one element on the page.
// Re-drawing the whole week on every slot change is what made drags stutter.

import { kindIconSvg } from '../../ui/kindIcons';
import { useEffect, useRef, type CSSProperties } from 'react';
import { COLUMNS, type CalendarAxis } from './calendarAxis';

// ── The ghost on the Calendar ────────────────────────────────────────────────

export interface GhostSpec {
  /** The day column (YYYY-MM-DD) it is drawn in. */
  day: string;
  startMin: number;
  endMin: number;
  name: string;
  times: string;
  /** A CSS colour (the plan's or the event's). */
  tone: string;
  /** What is carried: kept on the element as its test id. */
  testId: string;
  /** Which edge the time line marks: the start (moving, the top edge) or the end (a bottom edge pulled). */
  edge?: 'top' | 'bottom';
  /** Only the time line (the thing moves itself, e.g. a habit's boxes). */
  ruleOnly?: boolean;
  /** An edge pulled: the block stretches itself; only the time line shows. */
  boxless?: boolean;
  /** The kind mark the block draws at its top right (kept while carried). */
  mark?: 'list' | 'repeat' | 'event';
  /** Decision 61 — what is carried, so the Clock can show it moving too: a task's id, or a repeating/one-time event's habit id. */
  refId?: string;
  refKind?: 'task' | 'event';
  /**
   * The block itself is lifted and follows the pointer (a block moved on the
   * Calendar): this is only the landing mark, an outline where it will land.
   */
  landing?: boolean;
}

let ghost: GhostSpec | null = null;
const ghostSubs = new Set<() => void>();

const sameGhost = (a: GhostSpec | null, b: GhostSpec | null): boolean =>
  a === b || (!!a && !!b && a.day === b.day && a.startMin === b.startMin && a.endMin === b.endMin && a.name === b.name && a.times === b.times && a.tone === b.tone && a.testId === b.testId && a.edge === b.edge && a.ruleOnly === b.ruleOnly && a.refId === b.refId && a.mark === b.mark && a.landing === b.landing);

/** Shows the ghost (or hides it with null). Cheap to call on every move: nothing happens unless it changed. */
export function setCalendarGhost(next: GhostSpec | null): void {
  if (sameGhost(ghost, next)) return;
  ghost = next;
  for (const f of ghostSubs) f();
}

export function calendarGhost(): GhostSpec | null {
  return ghost;
}

/** For other views (the Clock) that show what is being carried: called when the ghost changes. */
export function subscribeCalendarGhost(f: () => void): () => void {
  ghostSubs.add(f);
  return () => { ghostSubs.delete(f); };
}

const frame = (f: () => void): number =>
  typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : (setTimeout(f, 16) as unknown as number);
const cancelFrame = (id: number): void => {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
  else clearTimeout(id);
};

// Decision 63 (performance, owner 2026-12-13: "still very, very laggy") —
// replacing an element's text (textContent, innerHTML) or changing a
// data-testid makes Chromium re-check the page's :has() rules over the whole
// board: about 50 ms of style work for each one on a full board, measured in
// the app. The ghost did several of these on every step of a drag. Its text
// is written into the text node it already has (a character change, 0.3 ms),
// and everything else only when it really changes.

/** Writes `s` into the element's own text node (made once): no node is replaced. */
export function writeText(el: HTMLElement | null | undefined, s: string): void {
  if (!el) return;
  const t = el.firstChild;
  if (t && t === el.lastChild && t.nodeType === 3) {
    if ((t as Text).data !== s) (t as Text).data = s;
    return;
  }
  el.textContent = s;
}

/** Gives an element its own (empty) text node, before any drag, so writeText only changes characters. */
function holdText(el: HTMLElement | null | undefined): void {
  if (el && !el.firstChild) el.appendChild(document.createTextNode(''));
}

type MarkKind = 'list' | 'repeat' | 'event';
const MARK_KINDS: readonly MarkKind[] = ['list', 'repeat', 'event'];

/**
 * The kind mark: all three marks are in the element from the start (put in
 * before any drag) and the one shown is picked by `display`, so showing a
 * mark never adds an element (an added <svg> re-checked the page's style).
 */
function showMark(el: HTMLElement | null | undefined, kind: MarkKind | undefined): void {
  if (!el) return;
  if (el.childElementCount !== MARK_KINDS.length) {
    el.innerHTML = MARK_KINDS.map((k) => `<span data-mark="${k}" style="display:none">${MARK_SVG[k]}</span>`).join('');
  }
  for (const c of Array.from(el.children) as HTMLElement[]) {
    const d = c.dataset['mark'] === kind ? '' : 'none';
    if (c.style.display !== d) c.style.display = d;
  }
}

/** Sets an attribute only when it differs. */
function writeAttr(el: Element, name: string, value: string): void {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** "14:00–15:30" (the times line of a ghost). */
export const ghostTimes = (startMin: number, endMin: number): string => `${hm(startMin)}–${hm(endMin)}`;

/**
 * The ghost of one Calendar grid. Lives in the element that holds the day
 * columns (`[data-cal-day]`), sits over the plan area of the ghost's day.
 * With it, a line across the hours to the ghost's edge and the exact time in
 * the hour column (the start, or the end while a bottom edge is pulled).
 */
export function CalendarGhostLayer({ axis = COLUMNS, rowHeight, rowCount, planLeft, planTail }: {
  /** Which way the hours lie. */
  axis?: CalendarAxis;
  rowHeight: number;
  /** Hours drawn (the day columns' height / this = one hour, as CSS drew it). */
  rowCount: number;
  /** Where the plan area starts in a day (px from its first side: the left of a column, the top of a row). */
  planLeft: (day: string) => number;
  /** How far before the day's other side it ends (rows: the habits' strip). */
  planTail?: (day: string) => number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLDivElement>(null);
  const timesRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLSpanElement>(null);
  const ruleRef = useRef<HTMLDivElement>(null);
  const chipRef = useRef<HTMLSpanElement>(null);
  const geo = useRef({ axis, rowHeight, rowCount, planLeft, planTail });
  geo.current = { axis, rowHeight, rowCount, planLeft, planTail };
  const applyRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    // Text nodes and marks in place before any drag (see writeText, showMark).
    holdText(nameRef.current);
    holdText(timesRef.current);
    holdText(chipRef.current);
    showMark(markRef.current, undefined);
    let raf = 0;
    let shown = false;
    // Decision 63 (performance) — the day columns' places, read once per
    // carry (reading them at every step forced a layout each time).
    const cols = new Map<string, { x: number; y: number; w: number; h: number } | null>();
    let parentW = -1;
    let parentH = -1;
    const colOf = (el: HTMLElement, day: string) => {
      if (!cols.has(day)) {
        const c = el.parentElement?.querySelector<HTMLElement>(`[data-cal-day="${day}"]`);
        cols.set(day, c ? { x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight } : null);
      }
      return cols.get(day) ?? null;
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { cols.clear(); parentW = -1; parentH = -1; }) : null;
    let observed = false;
    const apply = () => {
      raf = 0;
      const el = ref.current;
      const rule = ruleRef.current;
      if (!el) return;
      if (ro && el.parentElement && !observed) { ro.observe(el.parentElement); observed = true; }
      const g = ghost;
      // The phone's week scrolls its days sideways under a fixed hour column:
      // the line and its time start at that column, wherever the days are
      // (read before anything is written, so it costs no layout).
      const pweek = g ? el.closest<HTMLElement>('[data-phone-week="true"]') : null;
      const sx = pweek ? pweek.scrollLeft : 0;
      // Rows: the scale of hours stays at the top while the days scroll; what the line needs of the page is read here too.
      const rowsBox = g && geo.current.axis.rows ? el.closest<HTMLElement>('[data-cal-dir]') : null;
      const sy = rowsBox ? rowsBox.scrollTop : 0;
      if (rowsBox && g?.ruleOnly && parentH < 0) parentH = el.parentElement?.clientHeight ?? 0;
      const col = g ? colOf(el, g.day) : null;
      if (!g || !col) {
        cols.clear();
        parentW = -1;
        parentH = -1;
        if (shown) {
          // Hidden and out of the way: a hidden box far down still made the hours scroll.
          for (const x of [el, rule]) {
            if (!x) continue;
            x.style.transition = 'none';
            x.style.visibility = 'hidden';
            x.style.transform = 'translate3d(0, 0, 0)';
            x.classList.remove('is-shown');
          }
          el.style.height = '0px';
          el.style.width = '0px';
          el.removeAttribute('data-testid');
          shown = false;
        }
        return;
      }
      const { axis: ax, rowHeight: jsRh, rowCount: rows, planLeft: pl, planTail: pt } = geo.current;
      const dayBox = { left: col.x, top: col.y, width: col.w, height: col.h };
      // One hour as the browser drew it (the days follow the window by CSS).
      const rh = ax.timeSize(dayBox) > 0 && rows > 0 ? ax.timeSize(dayBox) / rows : jsRh;
      const lead = Math.max(0, pl(g.day));
      // On its start line, like the block it stands for (the gap is at its end).
      const along = ax.timeStart(dayBox) + (g.startMin / 60) * rh;
      const across = ax.laneStart(dayBox) + lead + 2;
      const { width: w, height: h } = ax.box(
        Math.max(18, ((Math.min(1440, g.endMin) - g.startMin) / 60) * rh - 3),
        Math.max(12, ax.laneSize(dayBox) - lead - (pt?.(g.day) ?? 0) - 4),
      );
      const x = ax.rows ? along : across;
      const y = ax.rows ? across : along;
      // Rows: a short block has no room for its name; it stands beside it, as on the block.
      const beside = ax.rows && w < SLIM_GHOST_PX;
      if ((el.dataset['beside'] === '1') !== beside) { if (beside) el.dataset['beside'] = '1'; else delete el.dataset['beside']; }
      // The first frame of a drag lands in place; after that it glides.
      if (!shown) { el.style.transition = 'none'; if (rule) rule.style.transition = 'none'; }
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      el.style.setProperty('--ghost-tone', g.tone);
      // The landing mark (the block itself follows the pointer): an outline, no text.
      const landing = !!g.landing;
      if ((el.dataset['landing'] === '1') !== landing) {
        if (landing) el.dataset['landing'] = '1'; else delete el.dataset['landing'];
        el.style.borderStyle = landing ? 'dashed' : 'solid';
        el.style.background = landing ? LANDING_BG : String(GHOST_STYLE.background);
        el.style.boxShadow = landing ? 'none' : String(GHOST_STYLE.boxShadow);
        for (const c of [nameRef.current, timesRef.current, markRef.current]) if (c) c.style.visibility = landing ? 'hidden' : '';
      }
      if (shown) el.style.visibility = g.ruleOnly || g.boxless ? 'hidden' : 'visible';
      // Only when they change (a data-testid change re-checked the whole page's style).
      writeAttr(el, 'data-testid', g.testId);
      writeAttr(el, 'data-day', g.day);
      writeAttr(el, 'data-start-min', String(g.startMin));
      writeAttr(el, 'data-end-min', String(g.endMin));
      // The same look as the block: the name wraps over the lines it has room for.
      if (markRef.current) {
        showMark(markRef.current, g.mark);
        markRef.current.style.display = g.mark && w >= 60 ? '' : 'none';
      }
      if (nameRef.current) {
        writeText(nameRef.current, g.name);
        nameRef.current.style.setProperty('-webkit-line-clamp', String(Math.max(1, Math.floor((h - 6 - (h >= 34 ? 13 : 0)) / 15))));
      }
      if (timesRef.current) {
        writeText(timesRef.current, g.times);
        timesRef.current.style.display = h >= 34 || !g.name ? '' : 'none';
      }
      if (rule) {
        const atEnd = g.edge === 'bottom';
        rule.classList.toggle('cal-drop-rule--rows', ax.rows);
        if (ax.rows) {
          // Down from the scale of hours to the block; a habit's crosses every day.
          rule.style.width = '0px';
          rule.style.height = `${(g.ruleOnly ? Math.max(0, parentH) : y + h) - sy}px`;
          rule.style.zIndex = '9';
          rule.style.transform = `translate3d(${atEnd ? x + w + 3 : x}px, ${sy}px, 0)`;
        } else {
        const ly = atEnd ? y + h : y;
        // A habit moves on every day it is on: its line crosses the whole
        // week, under the habit boxes (they ride on it).
        const parent = el.parentElement;
        if (g.ruleOnly && parent && parentW < 0) parentW = parent.clientWidth;
        rule.style.width = g.ruleOnly && parent ? `${parentW - sx + RULE_LEFT}px` : `${x + w - sx + RULE_LEFT}px`;
        rule.style.zIndex = g.ruleOnly ? '2' : '9';
        rule.style.transform = `translate3d(${sx - RULE_LEFT}px, ${ly}px, 0)`;
        }
        rule.style.setProperty('--ghost-tone', g.tone);
        writeText(chipRef.current, hm(atEnd ? g.endMin : g.startMin));
      }
      if (!shown) {
        void el.offsetWidth;
        el.style.transition = '';
        el.style.visibility = g.ruleOnly || g.boxless ? 'hidden' : 'visible';
        el.classList.add('is-shown');
        if (rule) { rule.style.transition = ''; rule.style.visibility = 'visible'; rule.classList.add('is-shown'); }
        shown = true;
      }
    };
    applyRef.current = apply;
    // Drawn at once: the drag engine changes the ghost inside its own frame,
    // so waiting for the next one put the ghost a frame behind the pointer.
    const onChange = () => { if (raf) { cancelFrame(raf); raf = 0; } apply(); };
    ghostSubs.add(onChange);
    apply();
    return () => {
      ghostSubs.delete(onChange);
      if (raf) cancelFrame(raf);
      ro?.disconnect();
    };
  }, []);
  // A zoom while carrying: the ghost keeps its minutes (measured again).
  useEffect(() => { applyRef.current(); }, [rowHeight]);

  return (
    <>
      <div ref={ruleRef} className="cal-drop-rule" aria-hidden data-testid="calendar-drop-rule" style={RULE_STYLE}>
        <span ref={chipRef} className="cal-drop-rule-time" />
      </div>
      <div ref={ref} className="cal-drop-ghost" aria-hidden style={GHOST_STYLE}>
        <span ref={markRef} className="cal-drop-ghost-mark" />
        <div ref={nameRef} className="cal-drop-ghost-name" />
        <div ref={timesRef} className="cal-drop-ghost-times" />
      </div>
    </>
  );
}

/** The kind marks the blocks draw at their top right (the ghost keeps them). Static markup. */
// The same marks as the blocks and cards (ui/kindIcons.tsx).
const MARK_SVG: Record<'list' | 'repeat' | 'event', string> = {
  list: kindIconSvg('task'),
  repeat: kindIconSvg('repeat'),
  event: kindIconSvg('event'),
};

/** Rows: a ghost narrower than this has its name beside it. */
const SLIM_GHOST_PX = 40;

/** How far into the hour column (left of the days) the time line starts. */
const RULE_LEFT = 46;

const GHOST_STYLE: CSSProperties = {
  position: 'absolute', left: 0, top: 0, width: 0, height: 0, zIndex: 8, pointerEvents: 'none', boxSizing: 'border-box',
  visibility: 'hidden', borderRadius: 6, padding: '3px 7px', overflow: 'hidden',
  border: '1.5px solid var(--ghost-tone, var(--acid))',
  background: 'color-mix(in srgb, var(--ghost-tone, var(--acid)) 22%, var(--paper))',
  boxShadow: '0 8px 22px -8px rgba(0,0,0,0.55)',
  fontFamily: 'var(--font-read, var(--font-sans))', fontSize: 12.5, fontWeight: 600, color: 'var(--ink)', lineHeight: '15px',
};

const RULE_STYLE: CSSProperties = {
  position: 'absolute', left: 0, top: 0, width: 0, height: 0, zIndex: 9, pointerEvents: 'none', visibility: 'hidden',
};

// ── The package at the pointer ───────────────────────────────────────────────

/**
 * When the package shows:
 *  - 'always': carried from outside the Calendar (a Todo row, a task card's grip, a Month block);
 *  - 'offCalendar': moved on the Calendar (over the hours the ghost is enough);
 *  - 'onCalendar': a canvas card (the card itself is the picture until it is over the Calendar).
 */
export type CarryShow = 'always' | 'offCalendar' | 'onCalendar';

/** The package sits just below and right of the pointer, so the arrow's tip and the ghost's name stay in view. */
const BOX_OFFSET = { x: 8, y: 8 };
let box: HTMLDivElement | null = null;
let carry: { show: CarryShow } | null = null;
let boxRaf = 0;
let boxAt: { x: number; y: number; over: boolean } | null = null;

// A small parcel in the plan's colour (three faces, a tape across the lid and
// down the side). Packed as it is carried onto the Calendar, unpacked where it
// is let go. Static markup of our own (no outside content).
const PACKAGE_SVG = `<svg class="krnl-pkg" viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
  <g class="krnl-pkg-body">
    <path class="pkg-left" d="M4 11 L16 17 L16 29.5 L4 23.5 Z"/>
    <path class="pkg-right" d="M16 17 L28 11 L28 23.5 L16 29.5 Z"/>
    <path class="pkg-tape" d="M21 14.5 L23 13.5 L23 26 L21 27 Z"/>
    <path class="pkg-edge" d="M4 11 L16 17 L28 11 M16 17 L16 29.5 M4 11 L4 23.5 L16 29.5 L28 23.5 L28 11"/>
  </g>
  <g class="krnl-pkg-lid">
    <path class="pkg-top" d="M4 11 L16 5 L28 11 L16 17 Z"/>
    <path class="pkg-tape" d="M9 8.5 L11 7.5 L23 13.5 L21 14.5 Z"/>
    <path class="pkg-edge" d="M4 11 L16 5 L28 11 L16 17 Z"/>
  </g>
</svg>`;

// The package is in the page long before the first drag (nothing is added
// to the page while a drag starts).
boxEl();

function boxEl(): HTMLDivElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!box || !box.isConnected) {
    box = document.createElement('div');
    box.className = 'krnl-carry-box';
    box.setAttribute('aria-hidden', 'true');
    box.setAttribute('data-testid', 'carry-box');
    box.innerHTML = PACKAGE_SVG;
    document.body.appendChild(box);
  }
  return box;
}

function paintBox(): void {
  boxRaf = 0;
  const el = boxEl();
  if (!el || !carry || !boxAt) return;
  const visible = carry.show === 'always' || (carry.show === 'offCalendar' ? !boxAt.over : boxAt.over);
  // `translate` (not `transform`): the pack and unpack motion works around the parcel itself.
  el.style.setProperty('translate', `${Math.round(boxAt.x + BOX_OFFSET.x)}px ${Math.round(boxAt.y + BOX_OFFSET.y)}px`);
  // Showing again packs it again (the lid comes down).
  el.classList.toggle('is-shown', visible);
}

/** Moves the package (and says whether the pointer is over the Calendar). */
export function moveCarry(x: number, y: number, overCalendar: boolean): void {
  if (!carry) return;
  boxAt = { x, y, over: overCalendar };
  // Drawn at once (the engine calls this inside its frame; a frame later trailed the pointer).
  if (boxRaf) { cancelFrame(boxRaf); boxRaf = 0; }
  paintBox();
}

// ── The block lifted at the pointer ──────────────────────────────────────────
// Owner, 2026-12-13: moving a block from day to day felt laggy, because what
// the eye followed was the snapped ghost, which jumps a step (5–30 minutes,
// a whole day column) at a time. The block itself now follows the pointer
// 1:1, every frame, at the spot it was grabbed by; the ghost stays as the
// landing mark. One element on the page (outside every window, like the
// package), moved by transform only; nothing in React changes while it moves.

/** Where (screen px) the ghost of the carried block is drawn when it is picked up, and the canvas zoom. */
export interface LiftBox { left: number; top: number; width: number; height: number; zoom: number }

let liftEl: HTMLDivElement | null = null;
let liftAt: { left: number; top: number; x0: number; y0: number; zoom: number } | null = null;
let liftTimes = '';

function liftNode(): HTMLDivElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!liftEl || !liftEl.isConnected) {
    liftEl = document.createElement('div');
    liftEl.className = 'krnl-carry-lift';
    liftEl.setAttribute('aria-hidden', 'true');
    liftEl.setAttribute('data-testid', 'carry-lift');
    Object.assign(liftEl.style, LIFT_STYLE);
    liftEl.innerHTML = '<span class="cal-drop-ghost-mark"></span><div class="cal-drop-ghost-name"></div><div class="cal-drop-ghost-times"></div>';
    // Its text nodes and marks are there before the first drag (see writeText).
    const [m, n, t] = Array.from(liftEl.children) as HTMLElement[];
    showMark(m, undefined);
    holdText(n);
    holdText(t);
    document.body.appendChild(liftEl);
  }
  return liftEl;
}

/** Lifts the block (at `box`, picked up at x0/y0). Returns whether it is shown. */
export function startLift(box: LiftBox, x0: number, y0: number, tone: string, name: string, mark?: 'list' | 'repeat' | 'event'): boolean {
  const el = liftNode();
  if (!el || !(box.width > 0) || !(box.height > 0)) return false;
  const z = box.zoom > 0 ? box.zoom : 1;
  const w = box.width / z;
  const h = box.height / z;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  el.style.setProperty('--ghost-tone', tone);
  const [m, n, t] = Array.from(el.children) as HTMLElement[];
  if (m) { showMark(m, mark); m.style.display = mark && w >= 60 ? '' : 'none'; }
  if (n) { writeText(n, name); n.style.setProperty('-webkit-line-clamp', String(Math.max(1, Math.floor((h - 6 - (h >= 34 ? 13 : 0)) / 15)))); }
  if (t) t.style.display = h >= 34 || !name ? '' : 'none';
  liftAt = { left: box.left, top: box.top, x0, y0, zoom: z };
  liftTimes = '';
  el.style.visibility = 'hidden';
  return true;
}

/** Moves the lifted block with the pointer (and shows the times it would land at). */
export function moveLift(x: number, y: number, times: string): void {
  const el = liftEl;
  const at = liftAt;
  if (!el || !at) return;
  el.style.transform = `translate3d(${at.left + x - at.x0}px, ${at.top + y - at.y0}px, 0) scale(${at.zoom})`;
  if (times !== liftTimes) {
    liftTimes = times;
    // Into its text node (a new text node re-checked the whole page's style).
    writeText(el.children[2] as HTMLElement | undefined, times);
  }
  el.style.visibility = 'visible';
}

/** Off the hours (the package shows instead): the lifted block is not drawn. */
export function hideLift(): void {
  if (liftEl && liftAt) liftEl.style.visibility = 'hidden';
}

/** Let go or given up: the lifted block is gone (the ghost stands where it landed). */
export function endLift(): void {
  liftAt = null;
  if (liftEl) liftEl.style.visibility = 'hidden';
}

const LANDING_BG = 'color-mix(in srgb, var(--ghost-tone, var(--acid)) 10%, transparent)';

const LIFT_STYLE: Partial<CSSStyleDeclaration> = {
  position: 'fixed', left: '0px', top: '0px', zIndex: '2147482999', pointerEvents: 'none', boxSizing: 'border-box',
  visibility: 'hidden', transformOrigin: '0 0', borderRadius: '6px', padding: '3px 7px', overflow: 'hidden',
  border: '1.5px solid var(--ghost-tone, var(--acid))',
  background: 'color-mix(in srgb, var(--ghost-tone, var(--acid)) 22%, var(--paper))',
  boxShadow: '0 14px 28px -10px rgba(0,0,0,0.6)',
  fontFamily: 'var(--font-read, var(--font-sans))', fontSize: '12.5px', fontWeight: '600', color: 'var(--ink)', lineHeight: '15px',
};

// In the page before the first drag, like the package (adding an element to
// the page while a drag starts re-checked the whole page's style).
liftNode();

/**
 * Starts carrying (Decision 63: only the drag engine calls this). The
 * package follows the pointer; `show` says where it is drawn.
 */
export function startCarry(tone: string, show: CarryShow): void {
  endCarry();
  const el = boxEl();
  if (!el) return;
  el.classList.remove('is-unpacking');
  el.style.setProperty('--carry-tone', tone);
  carry = { show };
}

/** Ends the carry; `unpack`: it was let go on the Calendar, so the package opens there. */
export function endCarry(opts: { unpack?: boolean } = {}): void {
  if (!carry) return;
  if (boxRaf) { cancelFrame(boxRaf); paintBox(); }
  const shown = !!box?.classList.contains('is-shown');
  carry = null;
  boxAt = null;
  if (!box) return;
  box.classList.remove('is-shown');
  // Let go on the Calendar: it fades into the slot (a class, no layout read:
  // reading the layout here held up the drop).
  if (opts.unpack && shown) box.classList.add('is-unpacking');
}

