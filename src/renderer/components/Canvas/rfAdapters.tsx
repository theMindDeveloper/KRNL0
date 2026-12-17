/**
 * rfAdapters.tsx — thin bridge between boardStore Node/Edge types and
 * React Flow's node/edge shapes.
 *
 * Rules (Decision #13 §B):
 *  - boardStore is the single source of truth.
 *  - Adapter HOC reads data props forwarded by RF; never writes to RF state.
 *  - Handles render inside the adapter wrapper so node bodies stay untouched.
 */

import React from 'react';
import { RESIZABLE_MOTHERS, motherSizeOf } from '../../../shared/motherLayout';
import { Handle, Position } from '@xyflow/react';
import type {
  Node as RFNode,
  Edge as RFEdge,
  NodeProps as RFNodeProps,
} from '@xyflow/react';
import type { Node } from '../../../shared/types/node';
import type { Edge } from '../../../shared/types/edge';
import type { NodeProps } from '../nodes/types';
import { isLooseText } from '../nodes/TextNode/types';
import type { ComponentType, CSSProperties } from 'react';

// ── RFNodeData — the shape stored in RF's node.data ───────────────────────────
// Extends Record<string,unknown> as required by RF's Node<Data> constraint.
export interface RFNodeData extends Record<string, unknown> {
  node: Node;
  onCommand: (command: string, args?: Record<string, unknown>) => void;
  onSelect: () => void;
  // Slot props are forwarded to mother nodes for the slot-badge label.
  slotIndex?: number | undefined;
  slotTotal?: number | undefined;
}

// Convenience alias for the full RF node type with our data.
export type KrnlRFNode = RFNode<RFNodeData>;

// ── toRfNode ──────────────────────────────────────────────────────────────────

// Pre-seeded width/height so RF doesn't fire warning #015 ("trying to drag a
// node that is not initialized") when a freshly-added node is dragged before
// the ResizeObserver has fired its first measurement. These are approximate
// — RF replaces them with measured values once the ResizeObserver delivers.
//
// Wave C (LifeOS UI refresh) — mother kinds bumped to 500×500 so mothers
// read as primary canvas anchors against the 220×120 child task cards.
// Sync point: MOTHER_WIDTH / MOTHER_HEIGHT in
// src/renderer/components/nodes/MotherFrame/index.tsx + seed positions in
// src/main/persistence/board.ts. A mismatch makes the RF selection ring
// sit off the visible card edge — see ADR 0006.
const INITIAL_DIMS_BY_KIND: Record<string, { width: number; height: number }> = {
  'todo.task':   { width: 220, height: 120 },
  'todo':        { width: 540, height: 540 },
  'pomo':        { width: 540, height: 540 },
  'ai':          { width: 540, height: 540 },
  'habit':       { width: 540, height: 540 },
  'terminal':    { width: 540, height: 540 },
  'calendar':    { width: 540, height: 540 },
  'clock':       { width: 540, height: 540 },
  'habit.lane':  { width: 220, height: 120 }, // Decision 42: the task card's size (CardParts)
  'text':        { width: 260, height: 120 },
  'image':       { width: 240, height: 180 },
  'frame':       { width: 360, height: 240 },
  'analytics':   { width: 540, height: 690 }, // the same size as Health, beside the Calendar (motherLayout.ts)
  'health':      { width: 540, height: 690 }, // Decision 76: taller, so every view fits (F20); as tall as Analytics
  'media':       { width: 480, height: 300 },
};

export function toRfNode(
  node: Node,
  ctx: {
    onCommand: (command: string, args?: Record<string, unknown>) => void;
    onSelect: () => void;
    slotIndex?: number | undefined;
    slotTotal?: number | undefined;
  }
): KrnlRFNode {
  // Decision 22.2 Fix 5 — add a CSS class keyed on node.kind so the todo-family
  // selection ring can be scoped in reactflow-theme.css without inline style overrides.
  // node.kind may contain "." (e.g. "todo.task") — replace with "--" for a valid class name.
  // "krnl-mother" class lets CSS scope rules to mother nodes specifically.
  const kindClass = node.isMother
    ? `krnl-kind-${node.kind.replace('.', '--')} krnl-mother`
    : `krnl-kind-${node.kind.replace('.', '--')}`;
  const initialDims = INITIAL_DIMS_BY_KIND[node.kind];
  // Prefer state.width/height when the node stores its own size (text, image)
  // so the RF wrapper — and therefore the NodeResizer ring + left/right
  // Handles — stays glued to the visible card edges across resizes. Falls
  // back to the kind's initial-dims row to suppress RF warning #015 on the
  // first paint before any resize has occurred.
  const stateAny = node.state as { width?: number; height?: number };
  // 2026-05-18: Analytics is no longer user-resizable — always lock to its
  // initial 540×540 box regardless of any state.width/height left over from
  // older boards. Internal scroll handles overflow.
  const lockSize = node.kind === 'analytics' || node.kind === 'health';
  // Decision 60 — a window with its own size (the Calendar, resized on the canvas).
  const canvasSize = node.isMother && (RESIZABLE_MOTHERS.has(node.kind) || (node.config as { canvasSize?: unknown } | undefined)?.canvasSize) ? motherSizeOf(node) : undefined;
  const w = canvasSize ? canvasSize.width : lockSize ? initialDims?.width : stateAny.width ?? initialDims?.width;
  const h = canvasSize ? canvasSize.height : lockSize ? initialDims?.height : stateAny.height ?? initialDims?.height;
  const sizeFields =
    w !== undefined && h !== undefined
      ? { width: w, height: h, measured: { width: w, height: h } }
      : {};
  // Frame containers sit behind everything else so child nodes dropped inside
  // are never visually hidden by the frame body. Negative zIndex on the RF
  // wrapper keeps the frame below all other node wrappers regardless of array
  // order, selection state, or RF's elevateNodesOnSelect behavior.
  // Layers: frames at the very back, images / media behind everything else,
  // notes (text, stickies, shapes) on top. RF lifts selected nodes by +1000.
  // Frames stack by size: a smaller frame sits in front of a bigger one, so a
  // frame inside a frame is the one under the pointer. Pinned in CSS
  // (--frame-z, reactflow-theme.css) so selecting a big frame never lifts it
  // over the frames and windows inside it.
  const frameZ = node.kind === 'frame'
    ? -2 - Math.min(9000, Math.round(Math.sqrt(Math.max(0, (w ?? 360) * (h ?? 240))) / 8))
    : undefined;
  const zIndex = frameZ !== undefined ? frameZ
    : node.kind === 'image' || node.kind === 'media' ? -1
    : node.kind === 'text' ? 500
    : undefined;
  return {
    id: node.id,
    type: node.kind,
    position: node.position,
    draggable: !node.isMother,
    // Mothers are fixed windows: selecting one only flashed a selection ring
    // whenever you clicked a control inside it (then the next store sync
    // cleared it). Children stay selectable.
    selectable: !node.isMother,
    // React Flow sets pointer-events:none on a node that is neither selectable
    // nor draggable, so clicks went straight through a mother to the canvas
    // behind it (controls dead, the canvas wheel opening on right-click).
    // Mothers take input themselves.
    ...(node.isMother ? { style: { pointerEvents: 'all' as const } } : {}),
    ...(frameZ !== undefined ? { style: { ['--frame-z' as string]: String(frameZ) } as CSSProperties } : {}),
    className: kindClass,
    ...(zIndex !== undefined ? { zIndex } : {}),
    ...sizeFields,
    data: {
      node,
      onCommand: ctx.onCommand,
      onSelect: ctx.onSelect,
      slotIndex: ctx.slotIndex,
      slotTotal: ctx.slotTotal,
    },
  };
}

// ── toRfEdge ──────────────────────────────────────────────────────────────────

/** Where a wire between two task cards stands in its chain. */
export type WireFlow = 'walked' | 'next' | 'ahead';

export function toRfEdge(
  edge: Edge,
  srcKind: string,
  tgtKind: string,
  flow?: WireFlow,
): RFEdge {
  // A wire to or from a note or a shape ends in an arrow (owner, 2026-12-11:
  // "to see what is happening"): in a diagram the direction is the point.
  // Between task cards the wire shows the way through the chain instead
  // (owner, 2026-12-11): walked (both done), next (done → open, a light runs
  // to the open card) or ahead (neither done yet).
  const arrow = srcKind === 'text' || tgtKind === 'text';
  const label = typeof edge.args?.['label'] === 'string' ? (edge.args['label'] as string) : '';
  return {
    id: edge.id,
    source: edge.from.nodeId,
    target: edge.to.nodeId,
    type: 'default',
    animated: false,
    data: { edge, arrow, label, ...(flow ? { flow } : {}) },
  };
}

// ── createNodeAdapter ─────────────────────────────────────────────────────────

// Decision 63 — connections are only drawn, so their dots are quiet: the
// 12 px box (and its wider grab area, tokens.css) stays, the visible dot is a
// small circle drawn inside it (reactflow-theme.css) that shows on hover.
const handleStyle: React.CSSProperties = {
  width: 12,
  height: 12,
  background: 'transparent',
  border: 'none',
  // RF positions Handles at the absolute left/right edge of the node. Without
  // an explicit z-index, nodes whose body has `position: relative` content
  // (e.g. ImageNode's image-frame) create a new stacking context and bury
  // default-z handles. Lift to z-index 10 to keep connector dots in front.
  zIndex: 10,
};

const noDotStyle: React.CSSProperties = { ...handleStyle, visibility: 'hidden', pointerEvents: 'none' };

/**
 * HOC that adapts a KRNL NodeProps component to a React Flow node component.
 * Adds source/target Handles on left/right so node bodies are not touched.
 * Memoised for RF's identity comparison.
 */
export function createNodeAdapter<S = unknown, C = unknown>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Inner: ComponentType<NodeProps<S, C>>
): ComponentType<RFNodeProps<KrnlRFNode>> {
  function NodeAdapter(props: RFNodeProps<KrnlRFNode>) {
    const { data, selected } = props;
    const { node, onCommand, onSelect, slotIndex, slotTotal } = data;
    // Task cards connect (owner, 2026-11-20): a wire means "this task comes
    // after that one". Notes, stickies and shapes connect too (owner,
    // 2026-12-11), for brainstorming diagrams. Images, frames, media, habit
    // and event cards and every window have no connector dots.
    // Event cards keep theirs unseen: a line to one (an exam after its registration,
    // `krnl arrange plan`) is drawn only between dots, and without them it was saved but invisible.
    const showHandles = node.kind === 'todo.task' || node.kind === 'text' || node.kind === 'habit.lane';
    // Plain text and sticky notes have none (owner, 2026-12-17). Their dots stay mounted but
    // unseen and unusable: React Flow measures dots only when a card's size
    // changes, so a note turned into a shape has its dots in place at once.
    const noDots = isLooseText(node) || node.kind === 'habit.lane';
    const dotStyle = noDots ? noDotStyle : handleStyle;
    return (
      <>
        {showHandles && (
          <Handle
            type="target"
            position={Position.Left}
            style={dotStyle}
            isConnectable={!noDots}
          />
        )}
        <Inner
          node={node as Node<S, C>}
          selected={selected === true}
          onCommand={onCommand}
          onSelect={onSelect}
          {...(slotIndex !== undefined ? { slotIndex: slotIndex as number } : {})}
          {...(slotTotal !== undefined ? { slotTotal: slotTotal as number } : {})}
        />
        {showHandles && (
          <Handle
            type="source"
            position={Position.Right}
            style={dotStyle}
            isConnectable={!noDots}
          />
        )}
      </>
    );
  }

  NodeAdapter.displayName = `NodeAdapter(${Inner.displayName ?? Inner.name ?? 'Unknown'})`;
  // Decision 63 (performance) — React Flow hands a dragged node new position
  // props on every pointer move; the card draws only from its data and its
  // selection, so a move does not redraw it (it was re-rendered, dates and
  // all, at every step of a drag).
  return React.memo(NodeAdapter, (a, b) => a.data === b.data && a.selected === b.selected) as ComponentType<RFNodeProps<KrnlRFNode>>;
}
