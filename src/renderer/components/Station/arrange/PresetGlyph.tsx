// The line drawing of a ready-made layout (Decision 79): the same picture in
// the Arrange bar and in the layout menu's quick buttons. The Calendar is
// tinted so the two presets read apart at a glance.

import type { Item } from '../../../../shared/splitLayout';
import { rectsOf } from './boardGeometry';

export function PresetGlyph({ tree, width = 28 }: { tree: Item | null; width?: number }) {
  const r = rectsOf(tree, { x: 0.5, y: 0.5, w: 27, h: 17 }, 1.6);
  return (
    <svg width={width} height={(width * 18) / 28} viewBox="0 0 28 18" aria-hidden="true" style={{ flexShrink: 0, display: 'block' }}>
      {[...r.entries()].map(([w, b]) => (
        <rect key={w} x={b.x} y={b.y} width={Math.max(0.5, b.w)} height={Math.max(0.5, b.h)} rx="1.6"
          fill={w === 'calendar' ? 'currentColor' : 'none'} fillOpacity={w === 'calendar' ? 0.3 : 0} stroke="currentColor" strokeWidth="1.2" />
      ))}
    </svg>
  );
}
