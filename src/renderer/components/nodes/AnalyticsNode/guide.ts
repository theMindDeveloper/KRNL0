// Analytics pages (Decision 72 — the Poster layout). Each page is one whole
// screen: its finding as one big figure (the lead), one big chart (the main
// card) and up to three small charts (the tiles). Pages snap whole
// (PagedView); the page icons in the header jump between them.

import type { AnalyticsCardId } from './types';

export type PageId = 'summary' | 'activity' | 'year' | 'hours' | 'estimates' | 'tags' | 'log' | 'insights' | 'spread' | 'habits';

export interface AnalyticsPage {
  id: PageId;
  label: string;
}

export const PAGES: readonly AnalyticsPage[] = [
  { id: 'summary',   label: 'Summary' },
  { id: 'activity',  label: 'Activity' },
  { id: 'year',      label: 'Year' },
  { id: 'hours',     label: 'Hours' },
  { id: 'estimates', label: 'Planned vs spent' },
  { id: 'tags',      label: 'Time by tag' },
  { id: 'log',       label: 'Time per task' },
  { id: 'insights',  label: 'Insights' },
  { id: 'spread',    label: 'Day to day' },
  { id: 'habits',    label: 'Habits' },
];

/** Where a card sits on its page: beside the big figure, as the big chart, or as a small tile. */
export type CardRole = 'lead' | 'main' | 'tile';

interface Slot { page: PageId; role: CardRole }

// Reading order within a page is the order here (lead, main, tiles).
const LAYOUT: Partial<Record<AnalyticsCardId, Slot>> = {
  'overview.activity':           { page: 'activity',  role: 'main' },
  'patterns.cumulative':         { page: 'activity',  role: 'tile' },
  'insights.stacked':            { page: 'activity',  role: 'tile' },
  'calendar.heatmap':            { page: 'year',      role: 'main' },
  'patterns.month':              { page: 'year',      role: 'tile' },
  'overview.dowHour':            { page: 'hours',     role: 'main' },
  'overview.dow':                { page: 'hours',     role: 'tile' },
  'overview.hour':               { page: 'hours',     role: 'tile' },
  'estimates.kpis':              { page: 'estimates', role: 'lead' },
  'estimates.perTask':           { page: 'estimates', role: 'main' },
  'estimates.daily':             { page: 'estimates', role: 'tile' },
  'estimates.mix':               { page: 'estimates', role: 'tile' },
  'time.donut':                  { page: 'tags',      role: 'lead' },
  'time.list':                   { page: 'tags',      role: 'main' },
  'time.daily':                  { page: 'tags',      role: 'tile' },
  'time.log':                    { page: 'log',       role: 'main' },
  'insights.radar':              { page: 'insights',  role: 'main' },
  'insights.scatterTasksFocus':  { page: 'insights',  role: 'tile' },
  'insights.donutSources':       { page: 'insights',  role: 'tile' },
  'insights.donutSessionsByDay': { page: 'insights',  role: 'tile' },
  'insights.histogramFocus':     { page: 'spread',    role: 'main' },
  'insights.histogramTasks':     { page: 'spread',    role: 'tile' },
  'sources.list':                { page: 'habits',    role: 'main' },
  'sources.streaks':             { page: 'habits',    role: 'tile' },
};

/** Easy mode hides the pages built on links (per-task plan vs actual, time by tag, time per task). */
// 'log' (Time per task): Easy never links recorded time to a task, so the page
// would show one "untagged" row (and tags, which Easy hides).
export const EASY_HIDDEN_PAGES: ReadonlySet<PageId> = new Set<PageId>(['estimates', 'tags', 'log']);
export const pagesFor = (easy: boolean): readonly AnalyticsPage[] =>
  easy ? PAGES.filter((p) => !EASY_HIDDEN_PAGES.has(p.id)) : PAGES;

export function isPagedCard(id: string): boolean {
  return id in LAYOUT;
}

export function pageOfCard(id: string): PageId | null {
  return LAYOUT[id as AnalyticsCardId]?.page ?? null;
}

export function roleOfCard(id: string): CardRole | null {
  return LAYOUT[id as AnalyticsCardId]?.role ?? null;
}

/** Selector for a page (the page icons' jump target). */
export function pageSelector(page: PageId): string {
  return `[data-page-id="${page}"]`;
}

/** Cards shown on a page, in reading order: lead, main, then the tiles (the Summary page has none). */
export function cardsOfPage(page: PageId): AnalyticsCardId[] {
  const rank: Record<CardRole, number> = { lead: 0, main: 1, tile: 2 };
  return (Object.entries(LAYOUT) as Array<[AnalyticsCardId, Slot]>)
    .map(([id, slot], i) => ({ id, slot, i }))
    .filter(({ slot }) => slot.page === page)
    .sort((a, b) => rank[a.slot.role] - rank[b.slot.role] || a.i - b.i)
    .map(({ id }) => id);
}
