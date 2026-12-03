// Entry of dist-web/engine/views.mjs (Decision 69): what the KRNL0 server
// loads from the web bundle to build Views API views with the app's own rules.
// Pure: no DOM, no Node, no I/O. The server checks VIEWS_API before using it.

export { VIEWS_API, VIEW_NAMES, LIST_CAP, isViewName, buildView, isoAt } from './build';
export type { View, ViewName, TodayView, WeekView, TimerView, BoardRef, BuildOptions } from './build';
export { boardFromDoc } from './board';
