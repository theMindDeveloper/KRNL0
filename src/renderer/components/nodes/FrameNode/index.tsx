/**
 * FrameNode — an outlined container that softly groups nodes whose center
 * lands inside its bounds. The frame is a regular RF child node (non-mother)
 * with L/R link handles, NodeResizer (corners + edges), and a label strip.
 *
 * Soft-group behavior is implemented in CanvasFlow's drag pipeline:
 *   - dragging a frame translates every node in `state.childIds` by the same
 *     delta on the same render tick (no store cascade during the gesture).
 *   - dragging a non-frame node and releasing it computes which frame (if any)
 *     contains its center and rewrites `state.childIds` accordingly.
 *
 * Visual (owner, 2026-12-03): just a 1 px outline in var(--frame-edge), no
 * fill, shadow or highlight (it was a glassy box). A colour is the user's own
 * pick (owner, 2026-12-17).
 */

import { useEffect, useRef, useState } from 'react';
import { NodeResizeControl } from '@xyflow/react';
import type { NodeProps } from '../types';
import { useCornerProximity } from '../../../hooks/useCornerProximity';
import { useShiftHeld } from '../../../hooks/useShiftHeld';
import { FRAME_RENAME_EVENT } from './renameEvent';
import {
  type FrameState,
  type FrameConfig,
  type FrameTint,
  defaultFrameConfig,
  isFrameTint,
} from './types';

// Without a colour a frame fades into the background: a theme-aware hairline.
// With one (right-click, owner 2026-12-17) its outline, its name and a faint
// wash inside take that colour, so two frames can be told apart zoomed out.
function tintOf(tint: FrameTint | undefined): { edge: string; bg: string; tag: string; name: string } {
  if (!tint || tint === 'neutral' || !isFrameTint(tint)) return { edge: 'var(--frame-edge)', bg: 'var(--frame-bg)', tag: 'var(--ink-3)', name: 'var(--ink-3)' };
  const c = `var(--pick-${tint})`;
  return {
    edge: `color-mix(in srgb, ${c} 78%, transparent)`,
    bg: `color-mix(in srgb, ${c} 7%, transparent)`,
    tag: c,
    name: `color-mix(in srgb, ${c} 62%, var(--ink))`,
  };
}

export function FrameNode({
  node,
  selected,
  onCommand,
}: NodeProps<FrameState, FrameConfig>) {
  const state = node.state as FrameState;
  const config = (node.config as FrameConfig) ?? defaultFrameConfig();
  const tint = tintOf(config.tint);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(state.label ?? '');
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Escape unmounts the input, and its blur would commit the typed draft.
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!editing) setDraft(state.label ?? '');
  }, [state.label, editing]);

  useEffect(() => {
    if (editing) cancelledRef.current = false;
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  useEffect(() => {
    const onRename = (e: Event): void => { if ((e as CustomEvent<{ nodeId: string }>).detail?.nodeId === node.id) setEditing(true); };
    window.addEventListener(FRAME_RENAME_EVENT, onRename);
    return () => window.removeEventListener(FRAME_RENAME_EVENT, onRename);
  }, [node.id]);

  const commit = () => {
    if (cancelledRef.current) return;
    if (draft !== state.label) onCommand('frame.setLabel', { label: draft });
    setEditing(false);
  };

  const onResizeEnd = (
    _e: unknown,
    p: { width: number; height: number },
  ): void => {
    onCommand('frame.setSize', { width: p.width, height: p.height });
  };

  const childCount = state.childIds?.length ?? 0;

  // Proximity reveal for the corner resize handle — invisible until the
  // cursor is within ~48px of the bottom-right corner. Matches TextNode /
  // ImageNode so the whole "container" family of nodes uses the same
  // quiet resize affordance.
  const corner = useCornerProximity({ threshold: 48 });
  const showHandle = corner.near || selected === true;
  // Kept mounted for a whole resize, even when the pointer leaves the corner.
  const [resizing, setResizing] = useState(false);
  const shiftHeld = useShiftHeld(showHandle || resizing);

  return (
    <div
      ref={corner.rootRef}
      className="krnl-frame-node"
      data-testid="frame-node-root"
      onMouseMove={corner.onMouseMove}
      onMouseLeave={corner.onMouseLeave}
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        boxSizing: 'border-box',
        borderRadius: 12,
        background: tint.bg,
        border: `1px solid ${tint.edge}`,
        boxShadow: 'var(--frame-shadow)',
        overflow: 'visible',
        transition: 'border-color 120ms ease',
      }}
    >
      {/* canvas-smoothness F11: mounted only while the corner is near or the card selected — React Flow
          re-scales every mounted handle on each zoom step, and an idle one is a GPU layer of its own. */}
      {(showHandle || resizing) && (
        <NodeResizeControl
          position="bottom-right"
          minWidth={160}
          minHeight={120}
          maxWidth={4000}
          maxHeight={4000}
          // Shift keeps the proportions while resizing (a square stays square).
          keepAspectRatio={shiftHeld}
          onResizeStart={() => setResizing(true)}
          onResizeEnd={(e, params) => { setResizing(false); onResizeEnd(e, params); }}
          style={{
            background: 'transparent',
            border: 'none',
            width: 18,
            height: 18,
            right: 2,
            bottom: 2,
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            style={{
              position: 'absolute',
              right: 2,
              bottom: 2,
              cursor: 'nwse-resize',
              color: 'var(--ink-4)',
              pointerEvents: 'none',
              ['--m-fade' as string]: showHandle ? 1 : 0,
              opacity: 'var(--m-fade)',
              transition: '--m-fade 140ms ease',
            }}
            aria-hidden
          >
            <path d="M13 5L5 13M13 9L9 13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </NodeResizeControl>
      )}

      {/* Label strip — top-left tag. Click to edit. */}
      <div
        style={{
          position: 'absolute',
          // inset from the corner's curve; the tonal dock's corner is 30px (themes-2026.css)
          top: 'var(--frame-head-y, 8px)',
          left: 'var(--frame-head-x, 14px)',
          right: 'var(--frame-head-x, 14px)',
          lineHeight: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          color: tint.name,
          userSelect: 'none',
          pointerEvents: 'auto',
        }}
      >
        <span
          aria-hidden
          style={{
            width: 5,
            height: 5,
            borderRadius: '50%',
            background: tint.tag,
            opacity: config.tint && config.tint !== 'neutral' ? 1 : 0.7,
          }}
        />
        {editing ? (
          <input
            ref={inputRef}
            className="nodrag"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit();
              } else if (e.key === 'Escape') {
                cancelledRef.current = true;
                setDraft(state.label ?? '');
                setEditing(false);
              }
            }}
            placeholder="frame"
            style={{
              flex: 1,
              minWidth: 0,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--ink)',
              fontFamily: 'inherit',
              fontSize: 11,
              letterSpacing: 'inherit',
              textTransform: 'inherit',
              padding: 0,
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            title="rename frame"
            style={{
              flex: 1,
              textAlign: 'left',
              background: 'transparent',
              border: 'none',
              padding: 0,
              color: 'inherit',
              fontFamily: 'inherit',
              fontSize: 'inherit',
              letterSpacing: 'inherit',
              textTransform: 'inherit',
              cursor: 'text',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {state.label || 'frame'}
          </button>
        )}
        <span
          aria-hidden
          style={{ color: 'var(--ink-4)', fontVariantNumeric: 'tabular-nums' }}
        >
          {childCount.toString().padStart(2, '0')}
        </span>
      </div>
    </div>
  );
}

export default FrameNode;
