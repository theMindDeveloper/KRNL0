/**
 * EmbeddedCanvasCell — hosts the full <ReactFlow> canvas inside a station panel.
 *
 * ADR 0008 § 2.5 / § 9.3 (strategy A — remount on toggle).
 *
 * The same CanvasFlow component used in canvas mode mounts here.
 * <ReactFlowProvider> stays at App root; both CanvasFlow and EmbeddedCanvasCell
 * are descendants of the same provider.
 *
 * defaultViewport is read from boardStore.viewport so that a mode toggle
 * (which remounts <ReactFlow> once) resumes at the user's last pan/zoom position
 * rather than the library default. This satisfies ADR § 9.3 / § 12 gating
 * prerequisite — viewport survives remount.
 */

import { CanvasFlow } from '../Canvas/CanvasFlow';
import { beginCanvasHold } from '../nodes/MotherFrame/motherDrag';
import { beginKeyboardMove } from './keyboardMove';

export function EmbeddedCanvasCell({ movable = false }: { movable?: boolean } = {}) {
  return (
    <div
      data-testid="embedded-canvas-cell"
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <CanvasFlow />
      {/* Owner, 2026-12-08 — the canvas changes places like every window: the same grip (Decision 58). */}
      {movable && <div
        role="button"
        tabIndex={0}
        aria-label="Move the canvas: drag it, or press Enter and use Tab and the arrow keys"
        className="station-drag-handle"
        data-testid="canvas-drag-handle"
        onPointerDown={beginCanvasHold}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && beginKeyboardMove(e.currentTarget)) { e.preventDefault(); e.stopPropagation(); }
        }}
      >
        <svg aria-hidden width="18" height="10" viewBox="0 0 18 10" fill="currentColor" style={{ display: 'block', pointerEvents: 'none' }}>
          <circle cx="3" cy="3" r="1" /><circle cx="9" cy="3" r="1" /><circle cx="15" cy="3" r="1" />
          <circle cx="3" cy="7" r="1" /><circle cx="9" cy="7" r="1" /><circle cx="15" cy="7" r="1" />
        </svg>
      </div>}
    </div>
  );
}
