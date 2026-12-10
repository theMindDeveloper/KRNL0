// Analytics chapters (Decision 74). Five chapters, each answering one question
// with one picture that fills the window: Overview (your days), Rhythm (when),
// Time (where it went), Plans (planned against spent), Habits. Every chart
// keeps a card id from before, so a board's hidden charts still apply.

import type { AnalyticsCardId, AnalyticsView, ChapterId } from './types';

export interface AnalyticsChapter {
  id: ChapterId;
  label: string;
}

export const CHAPTERS: readonly AnalyticsChapter[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'rhythm', label: 'Rhythm' },
  { id: 'time', label: 'Time' },
  { id: 'plans', label: 'Plans' },
  { id: 'habits', label: 'Habits' },
];

/** The charts of each chapter, in the order the settings list them. */
export const CHAPTER_CARDS: Record<ChapterId, readonly AnalyticsCardId[]> = {
  overview: ['overview.activity', 'overview.totals'],
  rhythm: ['overview.dowHour', 'calendar.heatmap', 'insights.histogramFocus'],
  time: ['time.list', 'time.daily', 'time.log'],
  plans: ['estimates.perTask', 'estimates.mix', 'estimates.daily'],
  habits: ['sources.list', 'sources.streaks'],
};

/** Easy mode never links time to tasks, so the chapters built on that go. */
export const EASY_HIDDEN_CHAPTERS: ReadonlySet<ChapterId> = new Set<ChapterId>(['time', 'plans']);
export const chaptersFor = (easy: boolean): readonly AnalyticsChapter[] =>
  easy ? CHAPTERS.filter((c) => !EASY_HIDDEN_CHAPTERS.has(c.id)) : CHAPTERS;

/** The chapter an older view name (saved boards, `analytics set --view`) opens. */
export const VIEW_CHAPTER: Record<AnalyticsView, ChapterId> = {
  overview: 'overview',
  calendar: 'rhythm',
  patterns: 'rhythm',
  insights: 'overview',
  estimates: 'plans',
  time: 'time',
  sources: 'habits',
};

export function isChapterCard(id: string): boolean {
  return Object.values(CHAPTER_CARDS).some((ids) => (ids as readonly string[]).includes(id));
}

export function chapterOfCard(id: string): ChapterId | null {
  for (const [ch, ids] of Object.entries(CHAPTER_CARDS) as Array<[ChapterId, readonly AnalyticsCardId[]]>) if ((ids as readonly string[]).includes(id)) return ch;
  return null;
}

/** Every chart card shown somewhere, for the settings and `analytics cards`. */
export const ALL_CHAPTER_CARDS: readonly AnalyticsCardId[] = CHAPTERS.flatMap((c) => CHAPTER_CARDS[c.id]);
