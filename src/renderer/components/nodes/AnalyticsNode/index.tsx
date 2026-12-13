/**
 * AnalyticsNode — the Analytics window (Decision 78).
 *
 * Five chapters, each one question with one picture: Overview (your days as
 * columns of light), Rhythm (the week as a board of lights, the year, the
 * spread), Time (a river from tags into tasks, the log), Plans (planned
 * against spent) and Habits (strings of beads). Each opens with four solid,
 * vibrant stat cards. The frame is the standard one (window-frame.md,
 * Decision 59): the header with the range and the settings, then the row
 * with the chapters and the range's Done and Focus.
 *
 * Read-only — no connectors, no node edges.
 */

import { WindowName } from '../WindowName';
import { WindowIcon } from '../../ui/WindowIcon';
import { SettingsIcon } from '../../ui/SettingsIcons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { movePill, useLeaving, useSectionDir, useTabPill } from '../sectionMotion';
import { useQuickNode } from '../quickState';
import type { NodeProps } from '../types';
import { useBoardStore } from '../../../store/boardStore';
import { summarizeAnalytics } from '../../../analytics/summary';
import { computeEstimates } from '../../../analytics/estimates';
import { computeTagBreakdown } from '../../../analytics/tags';
import { addDays, lastNDays, todayLocal, useAnalytics } from '../../../analytics';
import { dayLines } from '../../../analytics/days';
import { useElementSize } from '../../../analytics/useElementSize';
import { useLocalDay } from '../../../hooks/useLocalDay';
import { useEasyMode } from '../../../store/uiMode';
import { HABIT_COLORS } from '../HabitNode/types';
import type { AnalyticsCardId, AnalyticsConfig, AnalyticsState, ChapterId } from './types';
import { defaultAnalyticsState } from './types';
import { VIEW_CHAPTER, chapterOfCard, chaptersFor, isChapterCard, EASY_HIDDEN_CHAPTERS } from './guide';
import { AnalyticsSettings } from './AnalyticsSettings';
import { useWindowSettings } from '../windowSettings';
import { AnalyticsChapter, type ChapterCtx } from './Chapters';
import type { HabitInfo } from './charts';
import { dMonth, hm } from './kit';
import { PhoneChoiceChip, PhoneTopEnd, usePhoneTop } from '../../ui/PhoneTop';
import './analytics.css';

const RANGE_PRESETS = [7, 30, 90, 365] as const;

/** Habit hues in the order a board without its own colours gets them. */
const HABIT_ROTATION = ['acid', 'cyan', 'purple', 'amber', 'rose', 'teal', 'lilac', 'moss', 'sand', 'plum'] as const;
/** A habit's colour as a mark on the window: readable on light and dark alike (--an-mark, analytics.css). */
const named = (name: string): string => (name === 'ink' ? 'var(--an-ink-2)' : name === 'acid' ? 'var(--an-focus)' : `color-mix(in srgb, var(--${name}) var(--an-mark), var(--ink-2))`);

const rootStyle: React.CSSProperties = {
  width: '100%', height: '100%', background: 'transparent', border: 'none',
  borderRadius: 'calc(var(--k-mother-radius, 8px) - 1px)', boxShadow: 'none',
  display: 'flex', flexDirection: 'column', boxSizing: 'border-box', overflow: 'hidden',
  color: 'var(--k-an-ink-1, var(--ink))',
};
// The same flat header as every window: no gradient, no shadow (window-frame.md).
const titlebarStyle: React.CSSProperties = { background: 'transparent', boxShadow: 'none' };
const toolbarStyle: React.CSSProperties = {
  height: 'auto', minHeight: 36, gap: '6px 8px', padding: '4px 12px 5px',
  borderBottom: '1px solid var(--k-an-line-2, var(--paper-3))', color: 'var(--k-an-ink-2, var(--ink-2))',
};
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** The longest run of consecutive days in a set of YYYY-MM-DD dates. */
function longestRun(dates: readonly string[]): number {
  const s = [...new Set(dates)].sort();
  let best = 0, run = 0, prev = '';
  for (const d of s) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}

export function AnalyticsNode({ node, onCommand }: NodeProps<AnalyticsState, AnalyticsConfig>) {
  // every choice here (chapter, range, settings, views) shows at once; the board catches up after (quickState.ts)
  const [quick, cmd] = useQuickNode(node as never, onCommand as never);
  const state: AnalyticsState = { ...defaultAnalyticsState(), ...((quick as Partial<AnalyticsState> | undefined) ?? {}) };
  const analytics = useAnalytics();
  const board = useBoardStore((s) => s.board);
  const easy = useEasyMode();
  const [rootRef, rootSize] = useElementSize<HTMLDivElement>();

  // Re-derive the ranges at local midnight; a window left open overnight otherwise keeps the old day.
  const today = useLocalDay();
  const rangeDays = state.rangeDays;
  const offset = Math.max(0, state.offset ?? 0);
  const range = useMemo(() => {
    const end = addDays(todayLocal(), -offset * rangeDays);
    return { start: addDays(end, -(rangeDays - 1)), end };
  }, [rangeDays, offset, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const prevRange = useMemo(() => ({ start: addDays(range.start, -rangeDays), end: addDays(range.start, -1) }), [range.start, rangeDays]);
  const yearRange = useMemo(() => lastNDays(365), [today]); // eslint-disable-line react-hooks/exhaustive-deps

  const chapters = chaptersFor(easy);
  let chapter: ChapterId = state.chapter ?? VIEW_CHAPTER[state.view] ?? 'overview';
  if (easy && EASY_HIDDEN_CHAPTERS.has(chapter)) chapter = 'overview';

  // An opened day belongs to the chapter, range and period it was opened in.
  const [openDay, setOpenDay] = useState<number | null>(null);
  useEffect(() => { setOpenDay(null); }, [chapter, rangeDays, offset]);

  const run = useCallback((command: string, args: Record<string, unknown>) => cmd(command, args), [onCommand]);
  const hiddenCards = state.hiddenCards ?? [];
  const isHidden = useCallback((id: AnalyticsCardId) => hiddenCards.includes(id) || !isChapterCard(id) || (easy && EASY_HIDDEN_CHAPTERS.has(chapterOfCard(id) ?? 'overview')), [hiddenCards, easy]);

  const now = Date.now();
  const events = analytics.events();
  const lines = useMemo(() => dayLines(board, events, range, now), [board, events, range]); // eslint-disable-line react-hooks/exhaustive-deps
  const prevLines = useMemo(() => (state.compare ? dayLines(board, events, prevRange, now) : []), [board, events, prevRange, state.compare]); // eslint-disable-line react-hooks/exhaustive-deps
  const est = useMemo(() => (board && chapter === 'plans' ? computeEstimates(board, range, now) : null), [board, range, chapter]); // eslint-disable-line react-hooks/exhaustive-deps
  // Time draws it; Overview's opened Focus card lists where the focus went.
  const tags = useMemo(() => (board && (chapter === 'time' || chapter === 'overview') ? computeTagBreakdown(board, range, now) : null), [board, range, chapter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each habit keeps its own colour; a board whose habits all share one colour gets a hue per habit.
  const habits = useMemo<HabitInfo[]>(() => {
    const out: Array<{ id: string; name: string; color: string | undefined }> = [];
    for (const n of board?.nodes ?? []) {
      if (n.kind !== 'habit') continue;
      const hs = (n.state as { habits?: Array<{ id: string; name?: string; archived?: boolean; kind?: string; color?: string }> } | undefined)?.habits ?? [];
      for (const h of hs) if (!h.archived && h.kind !== 'routine') out.push({ id: h.id, name: h.name ?? 'Habit', color: typeof h.color === 'string' && (HABIT_COLORS as readonly string[]).includes(h.color) ? h.color : undefined });
    }
    const allSame = new Set(out.map((h) => h.color ?? 'acid')).size <= 1;
    return out.map((h, i) => ({ id: h.id, name: h.name, color: allSame || !h.color ? named(HABIT_ROTATION[i % HABIT_ROTATION.length]!) : named(h.color) }));
  }, [board]);

  const streaks = analytics.streaks();
  const habitStreak = useCallback((id: string) => {
    const s = streaks.perHabit.find((p) => p.habitId === id);
    const dates = events.filter((e) => e.type === 'habit.checkin' && e.metadata?.['habitId'] === id).map((e) => e.date);
    const current = s?.streak ?? 0;
    return { current, best: Math.max(current, longestRun(dates)), unit: s?.unit === 'week' ? 'week' as const : 'day' as const };
  }, [streaks, events]);

  const tot = analytics.totals(range);
  const ctx: ChapterCtx = {
    chapter, rangeDays, offset, range, latest: offset === 0,
    lines, prevLines,
    byDay: analytics.byDay(range), yearByDay: analytics.byDay(yearRange),
    tot, prevTot: analytics.totals(prevRange),
    summary: summarizeAnalytics(analytics, range, prevRange, rangeDays),
    streaks, est, tags, habits, habitStreak,
    compare: state.compare ?? false, emphasis: state.emphasis ?? null,
    rhythmView: state.rhythmView ?? 'week', timeView: state.timeView ?? 'river', plansView: state.plansView ?? 'tasks',
    openDay, setOpenDay, isHidden, run,
    short: rootSize.height > 0 && rootSize.height < 380,
    narrow: rootSize.width > 0 && rootSize.width < 470,
    cardsTwo: rootSize.width > 0 && rootSize.width < 470,
  };
  // the sheet is the window's own: opening it writes nothing to the board (windowSettings.ts)
  const [settingsOpen, setSettingsOpen] = useWindowSettings(state.settingsOpen, () => cmd('analytics.setSettingsOpen', { open: false }));
  // phone-web F3c — on a phone: "Insights" and its period in the title row, the
  // range as one chip, the gear for these settings or the app's; the chapters
  // stay as row 2.
  const phoneTop = usePhoneTop();
  // switching chapters: the tab's pill slides, the chapter settles in from that side (sectionMotion.ts)
  const tabsRef = useTabPill();
  const secDir = useSectionDir(chapters.map((c) => c.id), chapter);
  // the settings sheet stays a moment as it closes, to slide away (sectionMotion.ts)
  const [settingsShown, settingsLeaving] = useLeaving(settingsOpen, 100);

  // The charts are drawn again only when something they show changes: opening the
  // settings over them must not redraw them in the same frames.
  const page = useMemo(() => <AnalyticsChapter ctx={ctx} />, // eslint-disable-line react-hooks/exhaustive-deps
    [analytics, board, chapter, rangeDays, offset, today, easy, state.compare, state.emphasis, state.rhythmView, state.timeView, state.plansView, openDay, state.hiddenCards, rootSize.width, rootSize.height]);

  return (
    <div ref={rootRef} data-testid="analytics-node-root" className="an-root" style={rootStyle} data-sec-dir={secDir}>
      {/* Decision 59 — the header every window has: the dot, the name, the range at the right, settings last. */}
      <div className={`krnl-node-header an-head-row kw-head${phoneTop ? '' : ' kw-head--views'}`} style={titlebarStyle}>
        <WindowIcon kind="analytics" />
        <WindowName phoneTitle="Insights" phoneSub={`${dMonth(range.start)} to ${dMonth(range.end)}`}>Analytics</WindowName>
        <span className="kw-sp" />
        {phoneTop && (
          <PhoneTopEnd
            before={<PhoneChoiceChip label={`${rangeDays} days`} ariaLabel={`Range: the last ${rangeDays} days`} testId="analytics-range-chip"
              items={RANGE_PRESETS.map((days) => ({ label: `The last ${days} days`, on: rangeDays === days, onSelect: () => cmd('analytics.setRangeDays', { days }) }))} />}
            options={{ label: 'Insights options', open: () => setSettingsOpen(true) }}
          />
        )}
        {/* in the settings the range fades out in its place (the header never moves) */}
        {!phoneTop && <span className="kw-views kw-away nodrag" role="group" aria-label="Range" data-testid="analytics-range-switch" data-away={settingsOpen || undefined} aria-hidden={settingsOpen || undefined}>
          {RANGE_PRESETS.map((days) => (
            <button key={days} type="button" data-testid={`analytics-range-${days}`} aria-pressed={rangeDays === days} title={`The last ${days} days`}
              onClick={(e) => { stop(e); cmd('analytics.setRangeDays', { days }); }} onMouseDown={stop}>{days}d</button>
          ))}
        </span>}
        {!phoneTop && <button type="button" data-testid="analytics-gear" aria-label={settingsOpen ? 'Close settings' : 'Open settings'} className="kw-btn kw-gear" data-on={settingsOpen || undefined} aria-expanded={settingsOpen} title={settingsOpen ? 'Done' : 'Charts and Compare'}
          onClick={(e) => { stop(e); setSettingsOpen(!settingsOpen); }} onMouseDown={stop}>
          {settingsOpen ? <SettingsIcon name="check" size={12} /> : <SettingsIcon name="settings" size={12} />}
        </button>}
      </div>

      {/* Decision 78 — the second row: the chapters, then the range's Done and Focus. */}
      {/* the settings sheet comes over the chapters and the chapter below: nothing under it moves */}
      <div className="kw-under">
      <div className="kw-range an-toolbar kw-toolbar" style={toolbarStyle}>
        <div ref={tabsRef} className="an-tabs kw-tabs nodrag" role="tablist" aria-label="Chapters" data-testid="analytics-chapters">
          {chapters.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={c.id === chapter} data-testid={`analytics-chapter-${c.id}`} onMouseDown={stop}
              onClick={(e) => { stop(e); movePill(e.currentTarget); cmd('analytics.setChapter', { chapter: c.id }); }}>{c.label}</button>
          ))}
        </div>
        <span className="an-tot kw-tot"><span className="an-tot__done">Done <b>{tot.tasksDone}</b></span><span>Focus <b>{hm(tot.focusMin)}</b></span></span>
      </div>

      <div className="kw-pad" style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex' }} onKeyDown={(e) => { if (e.key === 'Escape' && openDay !== null) { stop(e); setOpenDay(null); } }}>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, position: 'relative' }} data-testid="analytics-pages">
          {page}
        </div>
      </div>
      {settingsShown && (
          <AnalyticsSettings
            leaving={settingsLeaving}
            done={!!phoneTop}
            hiddenCards={hiddenCards}
            easy={easy}
            compare={state.compare ?? false}
            rangeDays={rangeDays}
            onCompare={(on) => cmd('analytics.setCompare', { on })}
            onToggleHidden={(id) => cmd('analytics.toggleCardHidden', { cardId: id })}
            onReset={() => cmd('analytics.resetCardLayout', {})}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

export default AnalyticsNode;
