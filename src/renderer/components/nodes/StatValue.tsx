// A stat card's value, set like a timer readout (window-frame.css .kw-stat__v): the digits large
// and condensed, the units and words between them ("h", "min", "of", "–") small beside them.
// It always fits its card: when it is wider than its room it steps its size down (to 13 px at
// least), so a value is never cut to "As …" (owner, 2026-12-12).
import { useLayoutEffect, useRef, type ReactNode } from 'react';
// the readout's face in every look: Roboto Flex with its width axis (the narrow, heavy digits)
import '@fontsource-variable/roboto-flex/wdth.css';

function parts(children: ReactNode): ReactNode {
  if (typeof children !== 'string' || !/\d/.test(children)) return children;
  const bits = children.split(/(\d+(?:[.,]\d+)?)/).filter((p) => p !== '');
  // a range's dash or a ratio's slash stays full size between its numbers ("12–15"); only units
  // and words ("h", "min", "of") are small
  return bits.map((p, i) => (/\d/.test(p) ? <span key={i}>{p}</span>
    : /^\s*[–—\-/:]\s*$/.test(p) ? <span key={i} className="kw-stat__sep">{p.trim()}</span>
    : <small key={i}>{p.trim() || p}</small>));
}

function fit(el: HTMLElement): void {
  el.style.fontSize = '';
  const cs = getComputedStyle(el);
  const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const room = el.clientWidth - pad;
  const need = el.scrollWidth - pad;
  if (room <= 0 || need <= room + 0.5) return;
  const now = parseFloat(cs.fontSize) || 24;
  el.style.fontSize = `${Math.max(13, Math.floor(now * (room / need) * 10) / 10)}px`;
}

export function StatValue({ children }: { children: ReactNode }): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { if (ref.current) fit(ref.current); });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => fit(el));
    ro.observe(el.parentElement ?? el);
    return () => ro.disconnect();
  }, []);
  return <span ref={ref} className="kw-stat__v">{parts(children)}</span>;
}

/** A card label, with a break point (a soft hyphen) in the middle of each long word: in a narrow
 *  card "Consistency" breaks as "Consis-" / "tency" instead of running into the icon; where it
 *  fits, it stays whole and no hyphen shows. */
export function statLabel(label: string): string {
  return label.replace(/[A-Za-z]{9,}/g, (w) => {
    const v = w.slice(3, -3).search(/[aeiouy][^aeiouy]/i);
    const at = v >= 0 ? v + 5 : Math.ceil(w.length / 2);
    return `${w.slice(0, at)}\u00AD${w.slice(at)}`;
  });
}
