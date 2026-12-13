// The line drawing of a ready-made layout (Decision 79): the same picture in
// the Arrange bar and in the layout menu's quick buttons. The Calendar is
// tinted so the two presets read apart at a glance.

import type { Item } from '../../../../shared/splitLayout';
import { rectsOf } from './boardGeometry';

export function PresetGlyph({ tree, width = 28 }: { tree: Item | null; width?: number }) {
  const r = rectsOf(tree, { x: 0.5, y: 0.5, w: 27, h: 17 }, 1.6);
  return (
    // A 1px margin round the drawing, so the outer strokes are never cut by
    // the SVG's own edge; whole-pixel height so the lines stay crisp.
    <svg width={width} height={Math.round((width * 20) / 30)} viewBox="-1 -1 30 20" aria-hidden="true"
      style={{ flexShrink: 0, display: 'block', overflow: 'visible' }}>
      {[...r.entries()].map(([w, b]) => (
        <rect key={w} x={b.x} y={b.y} width={Math.max(0.5, b.w)} height={Math.max(0.5, b.h)} rx="1.6"
          fill={w === 'calendar' ? 'currentColor' : 'none'} fillOpacity={w === 'calendar' ? 0.3 : 0} stroke="currentColor" strokeWidth="1.2" />
      ))}
    </svg>
  );
}
