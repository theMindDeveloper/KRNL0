/**
 * AnalyticsNode — the Analytics window.
 *
 * Decision 72 (owner pick A, "Poster", with more colour, 2026-12-09): every
 * page is one whole screen with its finding as one big figure, one big chart
 * and up to three small charts in tiles (Pages.tsx). Each measure has its own
 * hue from the theme (analytics.css). The frame is unchanged: the standard
 * header with the range switch and settings, then the page icons with Done
 * and Focus (window-frame.md, Decision 59). Pages snap whole (PagedView).
 *
 * Read-only — no connectors, no node edges.
 */

import { WindowName } from '../WindowName';
import { SettingsIcon } from '../../ui/SettingsIcons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NodeProps } from '../types';
import { useBoardStore } from '../../../store/boardStore';
import { PagedView } from '../../ui/PagedView';
import { summarizeAnalytics } from '../../../analytics/summary';
import { EASY_HIDDEN_PAGES, isPagedCard, pageOfCard, pageSelector, pagesFor, type PageId } from './guide';
import { useEasyMode } from '../../../store/uiMode';
import { PageNav } from './PageNav';
import { AnalyticsSettings } from './AnalyticsSettings';
import { computeEstimates } from '../../../analytics/estimates';
import { computeTagBreakdown } from '../../../analytics/tags';
import { addDays, lastNDays, todayLocal, useAnalytics } from '../../../analytics';
import type { AnalyticsCardId, AnalyticsConfig, AnalyticsMetric, AnalyticsState, AnalyticsView } from './types';
import { defaultAnalyticsState } from './types';
import { useLocalDay } from '../../../hooks/useLocalDay';
import { HABIT_COLORS } from '../HabitNode/types';
import { AnalyticsPages, type PageCtx } from './Pages';
import { hm } from './PosterCharts';
import './analytics.css';

// The page each (older) view name opens: `krnl analytics show --view …` and
// the saved view land on their page instead of always on Summary.
const VIEW_PAGE: Record<AnalyticsView, PageId> = {
  overview: 'summary',
  calendar: 'year',
  patterns: 'hours',
  insights: 'insights',
  estimates: 'estimates',
  time: 'tags',
  sources: 'habits',
};

const RANGE_PRESETS = [7, 30, 90, 365] as const;

/** Habit hues in the order a board without its own colours gets them. */
const HABIT_ROTATION = ['acid', 'cyan', 'purple', 'amber', 'rose', 'teal', 'lilac', 'moss', 'sand', 'plum'] as const;

/** A named theme colour made readable on light and dark alike. */
const readable = (name: string): string => (name === 'acid' ? 'var(--an-focus)' : `color-mix(in srgb, var(--${name}) 74%, var(--ink-2))`);

// ── chrome ────────────────────────────────────────────────────────────────────

const rootStyle: React.CSSProperties = {
  width: '100%',
  height: '100%',
  // Flat, like every other window: its own top-to-bottom gradient read as a shadow under the header.
  background: 'transparent',
  // The window frame around it draws the border and the corner (a second
  // border with its own, larger radius left a bright crescent in each corner).
  border: 'none',
  borderRadius: 'calc(var(--k-mother-radius, 8px) - 1px)',
  boxShadow: 'none',
  display: 'flex',
  flexDirection: 'column',
  boxSizing: 'border-box',
  overflow: 'hidden',
  color: 'var(--k-an-ink-1, var(--ink))',
};

// window-frame.md — size, spacing and type come from .kw-head; only the
// Analytics colours are set here.
// The same flat header as every window: no gradient, no shadow (window-frame.md).
const titlebarStyle: React.CSSProperties = {
  background: 'transparent',
  boxShadow: 'none',
};

const dotStyle: React.CSSProperties = { background: 'var(--acid)' };

// window-frame.md — the header's context is plain words (no pills).
const summaryChipStyle: React.CSSProperties = {
  fontFamily: 'var(--font-read)',
  fontSize: 12.5,
  letterSpacing: 0,
  textTransform: 'none',
  whiteSpace: 'nowrap',
  flexShrink: 0,
};

const toolbarStyle: React.CSSProperties = {
  // The frame's time row in the Analytics' own colours: the page icons, then Done and Focus.
  height: 'auto',
  minHeight: 32,
  flexWrap: 'wrap',
  gap: '6px 8px',
  padding: '5px 12px',
  borderBottom: '1px solid var(--k-an-line-2, var(--paper-3))',
  color: 'var(--k-an-ink-2, var(--ink-2))',
};

// ── main ─────────────────────────────────────────────────────────────────────

export function AnalyticsNode({
  node,
  onCommand,
}: NodeProps<AnalyticsState, AnalyticsConfig>) {
  const state: AnalyticsState = { ...defaultAnalyticsState(), ...(node.state ?? {}) };
  const view = state.view;
  const analytics = useAnalytics();
  const board = useBoardStore((s) => s.board);

  // Re-derive the ranges at local midnight; otherwise a window left open
  // overnight keeps charting a range that ends yesterday.
  const today = useLocalDay();
  const range = useMemo(() => lastNDays(state.rangeDays), [state.rangeDays, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const prevRange = useMemo(
    () => ({ start: addDays(range.start, -state.rangeDays), end: addDays(range.start, -1) }),
    [range.start, state.rangeDays],
  );
  const year = state.year ?? new Date(todayLocal() + 'T00:00:00').getFullYear();
  // The year page always shows the last 365 days, whatever the range.
  const yearRange = useMemo(() => lastNDays(365), [today]); // eslint-disable-line react-hooks/exhaustive-deps

  const [currentPage, setCurrentPage] = useState<PageId>('summary');
  const [jumpTo, setJumpTo] = useState<string | null>(null);

  // Decision 59 — the pages snap whole (PagedView: one scroll, one page); a page icon reveals its page.
  const onPageChange = useCallback((item: HTMLElement | null) => {
    setCurrentPage((item?.getAttribute('data-page-id') as PageId | null) ?? 'summary');
    setJumpTo(null);
  }, []);

  // Easy mode drops the link-based pages (plan vs actual, time by tag, time per task).
  const easy = useEasyMode();
  const pages = pagesFor(easy);

  // Open the saved / CLI-set view's page. Deferred a frame so the pager has
  // measured its pages (and its first page report has passed).
  // A page icon pressed before that frame wins: the saved page never pulls
  // the window back from a page the user just picked.
  const pickedRef = useRef(false);
  useEffect(() => {
    const page = view ? VIEW_PAGE[view] : undefined;
    // A page Easy mode hides: stay where we are.
    if (!page || !pagesFor(easy).some((p) => p.id === page)) return;
    pickedRef.current = false;
    const id = requestAnimationFrame(() => { if (!pickedRef.current) setJumpTo(pageSelector(page)); });
    return () => cancelAnimationFrame(id);
  }, [view, easy]);
  const pickPage = useCallback((id: PageId) => { pickedRef.current = true; setJumpTo(pageSelector(id)); }, []);

  const tot = analytics.totals(range);
  const hiddenCards = state.hiddenCards ?? [];
  const pinnedCards = state.pinnedCards ?? [];
  const settingsOpen = state.settingsOpen ?? false;

  const isHidden = useCallback(
    (id: AnalyticsCardId) => {
      if (hiddenCards.includes(id) || !isPagedCard(id)) return true;
      const page = pageOfCard(id);
      return easy && page !== null && EASY_HIDDEN_PAGES.has(page);
    },
    [hiddenCards, easy],
  );
  const isPinned = useCallback((id: AnalyticsCardId) => pinnedCards.includes(id), [pinnedCards]);
  const toggleHidden = useCallback(
    (id: AnalyticsCardId) => onCommand('analytics.toggleCardHidden', { cardId: id }),
    [onCommand],
  );
  const setMetric = useCallback((m: AnalyticsMetric) => onCommand('analytics.setMetric', { metric: m }), [onCommand]);

  const est = useMemo(() => (board ? computeEstimates(board, range, Date.now()) : null), [board, range]);
  const tags = useMemo(() => (board ? computeTagBreakdown(board, range, Date.now()) : null), [board, range]);

  // Each habit keeps its own colour; a board where every habit has the same
  // one (the default) gets a hue per habit instead, so the rows tell apart.
  const habitHue = useMemo(() => {
    const own = new Map<string, string>();
    for (const n of board?.nodes ?? []) {
      if (n.kind !== 'habit') continue;
      const habits = (n.state as { habits?: Array<{ id: string; color?: string }> } | undefined)?.habits ?? [];
      for (const h of habits) own.set(h.id, typeof h.color === 'string' && (HABIT_COLORS as readonly string[]).includes(h.color) ? h.color : 'acid');
    }
    const ids = [...own.keys()];
    const allSame = new Set(own.values()).size <= 1;
    return (id: string): string => {
      const i = ids.indexOf(id);
      if (allSame || i < 0) return readable(HABIT_ROTATION[(i < 0 ? 0 : i) % HABIT_ROTATION.length]!);
      const c = own.get(id)!;
      return c === 'ink' ? 'var(--an-ink-2)' : readable(c);
    };
  }, [board]);

  const habitList = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [];
    for (const n of board?.nodes ?? []) {
      if (n.kind !== 'habit') continue;
      const habits = (n.state as { habits?: Array<{ id: string; name?: string; archived?: boolean; kind?: string }> } | undefined)?.habits ?? [];
      for (const h of habits) if (!h.archived && h.kind !== 'routine') out.push({ id: h.id, label: h.name ?? 'Habit' });
    }
    return out;
  }, [board]);

  const ctx: PageCtx = {
    rangeDays: state.rangeDays,
    range,
    metric: state.metric,
    year,
    byDay: analytics.byDay(range),
    prevByDay: analytics.byDay(prevRange),
    yearByDay: analytics.byDay(yearRange),
    dow: analytics.byDayOfWeek(range),
    hour: analytics.byHourOfDay(range),
    months: analytics.byMonth(year),
    tot,
    prevTot: analytics.totals(prevRange),
    streaks: analytics.streaks(),
    events: analytics.events(),
    summary: summarizeAnalytics(analytics, range, prevRange, state.rangeDays),
    est,
    tags,
    habitHue,
    habits: habitList,
    isHidden,
    isPinned,
    setMetric,
  };

  return (
    <div data-testid="analytics-node-root" className="an-root" style={rootStyle}>
      {/* Decision 59 — the header every window has (window-frame.md): the dot,
          the name, the view switch at the right (here the range), one icon. */}
      <div className="krnl-node-header an-head kw-head" style={titlebarStyle}>
        <span className="kw-dot" style={dotStyle} aria-hidden />
        <WindowName>Analytics</WindowName>
        <span className="kw-sp" />
        <span className="kw-views nodrag" role="group" aria-label="Range" data-testid="analytics-range-switch">
          {RANGE_PRESETS.map((days) => (
            <button
              key={days}
              type="button"
              data-testid={`analytics-range-${days}`}
              aria-pressed={state.rangeDays === days}
              title={`The last ${days} days`}
              onClick={(e) => { e.stopPropagation(); onCommand('analytics.setRangeDays', { days }); }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {days}d
            </button>
          ))}
        </span>
        <button
          type="button"
          data-testid="analytics-gear"
          aria-label={settingsOpen ? 'Close settings' : 'Open settings'}
          onClick={(e) => { e.stopPropagation(); onCommand('analytics.setSettingsOpen', { open: !settingsOpen }); }}
          onMouseDown={(e) => e.stopPropagation()}
          className="kw-btn"
          aria-expanded={settingsOpen}
          title={settingsOpen ? 'Done' : 'Show or hide charts'}
        >
          {settingsOpen ? <SettingsIcon name="check" size={12} /> : <SettingsIcon name="settings" size={12} />}
        </button>
      </div>

      {/* window-frame.md — the time row: which page (an icon each, the current one named), then the range's two numbers. */}
      <div className="kw-range an-toolbar" style={toolbarStyle}>
        <PageNav current={currentPage} pages={pages} onPick={pickPage} />
        <span className="an-chip an-chip--done" style={{ ...summaryChipStyle, marginLeft: 'auto' }}>
          <span style={{ color: 'var(--k-an-ink-3, var(--ink-3))', marginRight: 4 }}>Done</span>
          <span style={{ color: 'var(--k-an-ink, var(--ink))' }}>{tot.tasksDone}</span>
        </span>
        <span className="an-chip an-chip--focus" style={summaryChipStyle}>
          <span style={{ color: 'var(--k-an-ink-3, var(--ink-3))', marginRight: 4 }}>Focus</span>
          <span style={{ color: 'var(--k-an-ink, var(--ink))' }}>{hm(tot.focusMin)}</span>
        </span>
      </div>

      <div style={{ flex: 1, overflow: 'hidden', padding: '14px 16px 16px', display: 'flex', minHeight: 0, position: 'relative' }}>
        {/* Decision 59 — whole pages that snap (PagedView). */}
        <PagedView
          testId="analytics-pages"
          itemSelector="[data-page-item]"
          fillItems
          revealSelector={jumpTo}
          onPageChange={onPageChange}
          showPager={false}
          style={{ flex: 1, minWidth: 0 }}
          contentStyle={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          <AnalyticsPages pages={pages} ctx={ctx} />
        </PagedView>

        {settingsOpen && (
          <AnalyticsSettings
            hiddenCards={hiddenCards}
            onToggleHidden={toggleHidden}
            onReset={() => onCommand('analytics.resetCardLayout', {})}
            onClose={() => onCommand('analytics.setSettingsOpen', { open: false })}
          />
        )}
      </div>
    </div>
  );
}

export default AnalyticsNode;
