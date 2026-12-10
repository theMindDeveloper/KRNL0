// The Fitbit Air, turning (health-biometrics F27). Frames are Cycles renders
// of the Blender model (.design/health/blender/fitbit_air.py): 36 of the whole
// band, 24 of the close-up for the device strip. One clock turns every copy on
// the screen together; a drag turns them by hand; reduced motion keeps them still.

import { useEffect, useRef } from 'react';

const HERO = import.meta.glob('../../../assets/health/air/obsidian-[0-9][0-9].webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const MACRO = import.meta.glob('../../../assets/health/air/obsidian-macro-*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const sorted = (m: Record<string, string>): string[] => Object.keys(m).sort().map((k) => m[k]!);
const FRAMES = { hero: sorted(HERO), macro: sorted(MACRO) };

// one shared clock
let spin = 0;
let dragging: number | null = null;
let last = 0;
let raf = 0;
const subs = new Set<() => void>();
const reduce = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function tick(now: number): void {
  const dt = last ? (now - last) / 1000 : 0;
  last = now;
  if (dragging === null && !reduce()) spin = (spin + dt * 24) % 360;
  subs.forEach((f) => f());
  raf = subs.size ? requestAnimationFrame(tick) : 0;
}
function subscribe(f: () => void): () => void {
  subs.add(f);
  if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
  return () => { subs.delete(f); };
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
      if (i !== shown && img.current) { img.current.src = frames[i]!; shown = i; }
    });
  }, [kind]);
  return (
    <div
      className={`hw-air nodrag nopan${className ? ` ${className}` : ''}`}
      onPointerDown={(e) => { e.stopPropagation(); dragging = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (dragging === null) return; spin = (spin - (e.clientX - dragging) * 0.9 + 360) % 360; dragging = e.clientX; }}
      onPointerUp={() => { dragging = null; }}
      onPointerCancel={() => { dragging = null; }}
    >
      <img ref={img} src={FRAMES[kind][0]} alt="Fitbit Air in its Performance Loop band; drag to turn it" draggable={false} />
    </div>
  );
}
