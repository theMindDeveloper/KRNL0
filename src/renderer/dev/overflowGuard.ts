// UI rule guard (dev builds only): a control's words stay inside it.
//
// The CSS rule in tokens.css keeps short labels on one line. This guard
// catches whatever slips through anyway: every few seconds, while the app is
// idle, it looks at the visible buttons, tabs, menu items and chips, and
// warns once in the console for any whose text wraps when it shouldn't, spills
// past its edge, or is cut off without an ellipsis:
//
//   [ui-rule] text spills out of "New chat" (orb-chat-new)
//
// It also warns for any part of a window that is cut by the edge of the box
// that clips it, and for chart labels that touch (findCuts, below).
//
// Never runs in a packaged build (index.tsx and the web app's main.tsx import
// it behind import.meta.env.DEV). In the page: window.__krnlCuts() lists them now.

export interface Spill {
  label: string;
  testId: string;
  problem: 'wraps' | 'spills' | 'cut off';
}

const CONTROLS = 'button, [role="button"], [role="tab"], [role="menuitem"], [role="option"], .task-tag';

/**
 * The parts that let a control wrap: the same list as the :has() in the
 * tokens.css rule (named classes only, never [class*=…]: Decision 65).
 */
export const WRAP_PARTS = 'div, p, .hint, .desc, .col-desc, .st-row__hint, .st-choice__hint, .dock-key-hint, .enter-hint, .todo-empty-hint, .week-empty-hint, .sync-offline-hint, .calendar-linked-hint';

/** A control that holds a title and a description may wrap (the CSS rule's exceptions). */
function mayWrap(el: Element): boolean {
  return el.hasAttribute('data-wrap') || !!el.querySelector(WRAP_PARTS);
}

/** Text spilling out of, wrapping inside, or cut off in a visible control. */
export function findSpills(root: ParentNode = document): Spill[] {
  const out: Spill[] = [];
  for (const el of root.querySelectorAll<HTMLElement>(CONTROLS)) {
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
    const label = (el.innerText ?? el.textContent ?? '').trim().replace(/\s+/g, ' ');
    if (!label) continue;
    let wraps = false;
    let spills = false;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      // SVG labels (a clock's numerals) follow the chart rule instead.
      if (n.parentElement?.closest('svg')) continue;
      // Text in a box that clips it (an ellipsis) can't spill: the browser
      // still reports the full, unclipped width of the words.
      let clipped = false;
      for (let a = n.parentElement; a && a !== el; a = a.parentElement) {
        if (getComputedStyle(a).overflow !== 'visible') { clipped = true; break; }
      }
      if (clipped) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0.5);
      if (new Set(rects.map((r) => Math.round(r.top / 3))).size > 1) wraps = true;
      if (rects.some((r) => r.right > box.right + 1.5 || r.left < box.left - 1.5 || r.bottom > box.bottom + 2 || r.top < box.top - 2)) spills = true;
    }
    const cut = el.scrollWidth > el.clientWidth + 1 && st.textOverflow !== 'ellipsis' && st.overflow !== 'visible';
    const problem: Spill['problem'] | null = spills ? 'spills' : cut ? 'cut off' : wraps && !mayWrap(el) ? 'wraps' : null;
    if (problem) out.push({ label: label.slice(0, 60), testId: el.getAttribute('data-testid') ?? '', problem });
  }
  return out;
}

// ── Nothing is cut at an edge (frame rule, docs/04-visual-system/window-frame.md) ──
// A window scrolls and rounds its corners, so whatever reaches past the
// nearest box that clips it (overflow other than visible) is cut: a card's
// ring, a chart's highlight, a label. A box that scrolls on an axis may hold
// more than it shows on that axis; that is scrolling, not a cut.

export interface Cut { what: string; testId: string; problem: 'cut by an edge' | 'labels touch' }

/** More than this beyond a hidden edge is a list scrolled by script, not a cut. */
const SCROLLED = 40;
/** Where the windows and the phone shell are; the guard looks only inside them. */
export const CUT_ROOTS = '.mother-frame, .m-shell, .kw-card';

function clipperOf(el: Element, stop: Element): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const st = getComputedStyle(p);
    if (st.overflowX !== 'visible' || st.overflowY !== 'visible') return p;
    if (p === stop) return null;
  }
  return null;
}
const nameOf = (el: Element): string => ((el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40) || el.tagName.toLowerCase());

/** Parts of a window that reach past the box that clips them, and chart labels that touch. */
export function findCuts(root: ParentNode = document): Cut[] {
  const out: Cut[] = [];
  for (const top of root.querySelectorAll(CUT_ROOTS)) {
    for (const el of top.querySelectorAll<Element>('*')) {
      if (el.closest('[data-cut-ok]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || Number(st.opacity) === 0 || st.position === 'fixed') continue;
      const clip = clipperOf(el, top);
      // The canvas pans: a window half off the screen is not cut.
      if (!clip || clip.matches('.react-flow, .react-flow__renderer, .react-flow__pane')) continue;
      const c = clip.getBoundingClientRect(), cs = getComputedStyle(clip);
      // A box that scrolls on an axis holds the rest out of sight on purpose:
      // overflow auto or scroll with more than it shows, or a list scrolled by
      // script (hidden, holding more than SCROLLED px beyond its edge, or moved).
      // A few pixels past a hidden edge is a cut.
      const scrolls = (o: string, more: number, at: number): boolean => more > 1 && (o === 'auto' || o === 'scroll' || more > SCROLLED || at > 0);
      const scrollsX = scrolls(cs.overflowX, clip.scrollWidth - clip.clientWidth, clip.scrollLeft);
      const scrollsY = scrolls(cs.overflowY, clip.scrollHeight - clip.clientHeight, clip.scrollTop);
      const pastX = !scrollsX && (r.left < c.left - 1.5 || r.right > c.right + 1.5);
      const pastY = !scrollsY && (r.top < c.top - 1.5 || r.bottom > c.bottom + 1.5);
      // Only a part that is partly in sight is cut; one wholly outside is hidden on purpose.
      const inSight = r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom;
      if ((pastX || pastY) && inSight) out.push({ what: nameOf(el), testId: el.getAttribute('data-testid') ?? '', problem: 'cut by an edge' });
    }
    const labels = [...top.querySelectorAll('svg text')].map((t) => ({ t, r: t.getBoundingClientRect() })).filter((o) => o.r.width > 0);
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i]!.r, b = labels[j]!.r;
        if (a.left < b.right + 2 && b.left < a.right + 2 && a.top < b.bottom - 1 && b.top < a.bottom - 1) {
          out.push({ what: `${nameOf(labels[i]!.t)} and ${nameOf(labels[j]!.t)}`, testId: '', problem: 'labels touch' });
        }
      }
    }
  }
  return out;
}

const warned = new Set<string>();

export function startOverflowGuard(everyMs = 4000): () => void {
  const check = () => {
    for (const c of findCuts()) {
      const key = `cut|${c.testId}|${c.what}|${c.problem}`;
      if (warned.has(key)) continue;
      warned.add(key);
      console.warn(`[ui-rule] ${c.problem === 'labels touch' ? `labels touch: ${c.what}` : `"${c.what}"${c.testId ? ` (${c.testId})` : ''} is cut by an edge`} — see docs/04-visual-system/window-frame.md, "Nothing is cut at an edge"`);
    }
    for (const s of findSpills()) {
      const key = `${s.testId}|${s.label}|${s.problem}`;
      if (warned.has(key)) continue;
      warned.add(key);
      console.warn(`[ui-rule] text ${s.problem === 'wraps' ? 'wraps inside' : s.problem === 'spills' ? 'spills out of' : 'is cut off in'} "${s.label}"${s.testId ? ` (${s.testId})` : ''} — see docs/04-visual-system/design-tokens.md, "text never touches an edge"`);
    }
  };
  (window as unknown as { __krnlCuts?: () => Cut[] }).__krnlCuts = () => findCuts();
  const idle = (fn: () => void): void => { if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout: 1000 }); else fn(); };
  const id = window.setInterval(() => idle(check), everyMs);
  return () => window.clearInterval(id);
}
