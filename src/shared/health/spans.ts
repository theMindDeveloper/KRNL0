// Time-log spans as the health analytics need them. Pure.

import type { FoldedSpan } from '../timelog';
import type { WorkSpan } from './types';

export function workSpansOf(spans: readonly FoldedSpan[]): WorkSpan[] {
  const out: WorkSpan[] = [];
  for (const s of spans) {
    const start = Date.parse(s.startedAt);
    const end = Date.parse(s.endedAt);
    if (!Number.isFinite(start) || !(end > start)) continue;
    out.push({ id: s.spanId, taskId: s.taskId, label: s.taskText, tag: s.tag, kind: s.kind, start, end });
  }
  return out.sort((a, b) => a.start - b.start);
}
