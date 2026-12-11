// The Fitbit Air, turning (health-biometrics F27). Frames are Cycles renders
// of the Blender model (.design/health/blender/fitbit_air.py): 36 of the whole
// band, 24 of the close-up. One clock turns every copy on the screen together:
// once on opening, then only by a drag; reduced motion keeps them still.

import { useEffect, useRef } from 'react';

const HERO = import.meta.glob('../../../assets/health/air/obsidian-[0-9][0-9].webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const MACRO = import.meta.glob('../../../assets/health/air/obsidian-macro-*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const sorted = (m: Record<string, string>): string[] => Object.keys(m).sort().map((k) => m[k]!);
const FRAMES = { hero: sorted(HERO), macro: sorted(MACRO) };

// One shared clock. The watch turns once when the window opens (owner,
// 2026-12-11: a short turn, then it stops), and after that only by hand.
let spin = 0;
/** The zoom the opening ends on: the watch comes a little closer as it settles. */
let zoom = 1;
const ZOOM_END = 1.14;
let dragging: number | null = null;
let introAt: number | null = null;
let introDone = false;
let raf = 0;
const subs = new Set<() => void>();
const INTRO_MS = 2200;
const reduce = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeOut = (t: number): number => 1 - (1 - t) ** 3;
function draw(): void { subs.forEach((f) => f()); }
function tick(now: number): void {
  raf = 0;
  if (introAt === null) introAt = now;
  const t = Math.min(1, (now - introAt) / INTRO_MS);
  if (dragging === null) spin = (360 * easeOut(t)) % 360;
  const z = Math.max(0, (t - 0.55) / 0.45);
  zoom = 1 + (ZOOM_END - 1) * (z * z * (3 - 2 * z));
  draw();
  if (t < 1 && subs.size) raf = requestAnimationFrame(tick);
  else introDone = true;
}
function subscribe(f: () => void): () => void {
  subs.add(f);
  if (reduce()) { zoom = ZOOM_END; introDone = true; }
  if (!introDone && !raf) raf = requestAnimationFrame(tick);
  else f();
  return () => { subs.delete(f); };
}
/** Let the next opening of the window turn the watch once again. */
export function replayAirIntro(): void {
  introDone = false; introAt = null; spin = 0; zoom = reduce() ? ZOOM_END : 1;
  if (reduce()) { introDone = true; draw(); return; }
  if (!raf && subs.size && !reduce()) raf = requestAnimationFrame(tick);
}
// preload once
let preloaded = false;
function preload(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const src of [...FRAMES.hero, ...FRAMES.macro]) { const im = new Image(); im.decoding = 'async'; im.src = src; }
}

export function AirTurntable({ kind, className }: { kind: 'hero' | 'macro'; className?: string }): JSX.Element {
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    preload();
    const frames = FRAMES[kind];
    if (!frames.length) return undefined;
    let shown = -1;
    return subscribe(() => {
      const i = ((Math.round((spin / 360) * frames.length) % frames.length) + frames.length) % frames.length;
      if (!img.current) return;
      if (i !== shown) { img.current.src = frames[i]!; shown = i; }
      img.current.style.transform = `scale(${zoom.toFixed(4)})`;
    });
  }, [kind]);
  return (
    <div
      className={`hw-air nodrag nopan${className ? ` ${className}` : ''}`}
      onPointerDown={(e) => { e.stopPropagation(); dragging = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (dragging === null) return; spin = (spin - (e.clientX - dragging) * 0.9 + 360) % 360; dragging = e.clientX; draw(); }}
      onPointerUp={() => { dragging = null; }}
      onPointerCancel={() => { dragging = null; }}
    >
      <img ref={img} src={FRAMES[kind][0]} alt="Fitbit Air in its Performance Loop band; drag to turn it" draggable={false} />
    </div>
  );
}
