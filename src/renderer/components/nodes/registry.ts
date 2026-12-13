import { memo, lazy, Suspense, createElement, type ComponentType } from 'react';
import { PomoNode } from './PomoNode';
import { TodoNode } from './TodoNode';
import { HabitNode } from './HabitNode';
import { HabitLaneNode } from './HabitLaneNode';
import { TerminalNode } from './TerminalNode';
import { TaskNode } from './TaskNode';
import { TextNode } from './TextNode';
import { ImageNode } from './ImageNode';
import { CalendarNode } from './CalendarNode';
import { ClockNode } from './ClockNode';
import { FrameNode } from './FrameNode';
import { AnalyticsMother } from './AnalyticsNode/AnalyticsMother';
import { HealthMother } from './HealthNode';
import { UnknownNode } from './UnknownNode';
import type { NodeProps } from './types';
import { createNodeAdapter } from '../Canvas/rfAdapters';
import type { NodeProps as RFNodeProps } from '@xyflow/react';
import type { KrnlRFNode } from '../Canvas/rfAdapters';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyNodeComponent = ComponentType<NodeProps<any, any>>;

// MediaNode pulls in the player / PDF stack — load it only when a media node
// is actually on screen.
const LazyMediaNode = lazy(() => import('./MediaNode').then((m) => ({ default: m.MediaNode as AnyNodeComponent })));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MediaNode: AnyNodeComponent = (props: NodeProps<any, any>) =>
  createElement(Suspense, { fallback: null }, createElement(LazyMediaNode, props));

// ── Legacy registry (tests + resolveNodeComponent) ───────────────────────────
// Wrap each node in React.memo at the registry boundary.
const NODE_REGISTRY_RAW: Record<string, AnyNodeComponent> = {
  pomo: PomoNode as AnyNodeComponent,
  todo: TodoNode as AnyNodeComponent,
  habit: HabitNode as AnyNodeComponent,
  'habit.lane': HabitLaneNode as AnyNodeComponent,
  term: TerminalNode as AnyNodeComponent,
  'todo.task': TaskNode as AnyNodeComponent,
  text: TextNode as AnyNodeComponent,
  image: ImageNode as AnyNodeComponent,
  calendar: CalendarNode as AnyNodeComponent,
  clock: ClockNode as AnyNodeComponent,
  frame: FrameNode as AnyNodeComponent,
  analytics: AnalyticsMother as AnyNodeComponent,
  health: HealthMother as AnyNodeComponent,
  media: MediaNode as AnyNodeComponent,
};
export const NODE_REGISTRY: Record<string, AnyNodeComponent> = Object.fromEntries(
  Object.entries(NODE_REGISTRY_RAW).map(([k, C]) => [k, memo(C)])
);

export function resolveNodeComponent(kind: string): AnyNodeComponent {
  return NODE_REGISTRY[kind] ?? UnknownNode;
}

// ── React Flow node types (CanvasFlow) ───────────────────────────────────────
// Each entry is createNodeAdapter(InnerNode) — the HOC adds RF Handles and
// forwards data.node / data.onCommand / data.onSelect into NodeProps.
// All 9 node kinds registered per Decision #13 §B.
export const NODE_TYPES: Record<string, ComponentType<RFNodeProps<KrnlRFNode>>> = {
  pomo:           createNodeAdapter(PomoNode as AnyNodeComponent),
  todo:           createNodeAdapter(TodoNode as AnyNodeComponent),
  habit:          createNodeAdapter(HabitNode as AnyNodeComponent),
  'habit.lane':   createNodeAdapter(HabitLaneNode as AnyNodeComponent),
  term:           createNodeAdapter(TerminalNode as AnyNodeComponent),
  'todo.task':    createNodeAdapter(TaskNode as AnyNodeComponent),
  'pomo.session': createNodeAdapter(TaskNode as AnyNodeComponent),
  'habit.day':    createNodeAdapter(TaskNode as AnyNodeComponent),
  text:           createNodeAdapter(TextNode as AnyNodeComponent),
  image:          createNodeAdapter(ImageNode as AnyNodeComponent),
  calendar:       createNodeAdapter(CalendarNode as AnyNodeComponent),
  clock:          createNodeAdapter(ClockNode as AnyNodeComponent),
  frame:          createNodeAdapter(FrameNode as AnyNodeComponent),
  analytics:      createNodeAdapter(AnalyticsMother as AnyNodeComponent),
  health:         createNodeAdapter(HealthMother as AnyNodeComponent),
  media:          createNodeAdapter(MediaNode as AnyNodeComponent),
  // A window kind this KRNL0 does not know (made by a newer KRNL0, server-updates F9):
  // a quiet card instead of React Flow's blank default box. Its data is kept as it is.
  unknown:        createNodeAdapter(UnknownNode),
};
