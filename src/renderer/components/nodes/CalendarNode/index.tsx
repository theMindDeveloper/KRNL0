import { WindowName } from '../WindowName';
import { WindowIcon } from '../../ui/WindowIcon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
// ADR 0001 — CalendarNode (Slice 2: MonthView wired).
// Slice 1 shell upgraded: 'month' case now renders the real MonthView.
// Week and year remain placeholder stubs for Slices 3/4.

import { MotherFrame, MOTHER_TOTAL } from '../MotherFrame';
import { useBoardStore } from '../../../store/boardStore';
import { MOTHER_MAX, MOTHER_MIN, motherSizeOf } from '../../../../shared/motherLayout';
import type { NodeProps } from '../types';
import type { CalendarConfig, CalendarState } from './types';
import { defaultCalendarConfig } from './types';
import { MonthView } from './MonthView';
import { WeekView, requestEventsList, type CalendarAddField } from './WeekView';
import { searchCalendar, hitWhen, type CalendarHit } from './calendarSearch';
import { revealHit } from './calendarReveal';
import { useElementSize } from '../../../analytics/useElementSize';
import { Z } from '../../ui/layers';
import { useFollowAnchor } from '../../ui/followAnchor';
import { todayYMD as todayYmd } from '../../../../shared/ymd';
import { ContextMenu, anchorOf } from '../../ContextMenu';
import { MenuIcon } from '../../ui/menuIcons';
import { SettingsIcon } from '../../ui/SettingsIcons';
import { LineGlyph } from '../../ui/LineGlyph';
import { useEasyMode } from '../../../store/uiMode';
import { calendarLayersOf } from './types';
import { YearView } from './YearView';
import { OtherCalendarsCard } from './OtherCalendars';
import { PhoneTopEnd, usePhoneTop } from '../../ui/PhoneTop';
import { CalPhoneContext, type CalTop } from './phoneTop';

export function CalendarNode({
  node,
  onCommand,
  slotIndex = 5,
  slotTotal = MOTHER_TOTAL,
}: NodeProps<CalendarState, CalendarConfig>) {
  const config = (node.config ?? defaultCalendarConfig()) as CalendarConfig;
  // The Calendar's menu button is in the header in every view (it never comes
  // and goes when the view changes): the day and week views fill it with their
  // items; Month and Year have their own.
  const weekMenu = useRef<((x: number, y: number, anchor?: { left: number; right: number; top: number; bottom: number }) => void) | null>(null);
  const [ownMenu, setOwnMenu] = useState<{ x: number; y: number; anchor?: { left: number; right: number; top: number; bottom: number } } | null>(null);
  // Decision 64 (Manage A): the Other calendars card, opened from the menu.
  // `n` remounts the card on every open, so it always starts on its list.
  const [otherCals, setOtherCals] = useState<{ x: number; y: number; n: number } | null>(null);
  const openOtherCals = (x: number, y: number) => setOtherCals({ x, y, n: Date.now() });
  const menuBtn = useRef<HTMLButtonElement>(null);
  // The tour (and anything else) can open the card: under the menu button.
  useEffect(() => {
    const open = () => {
      const r = menuBtn.current?.getBoundingClientRect();
      setOtherCals({ x: r ? r.right - 330 : 200, y: r ? r.bottom + 4 : 120, n: Date.now() });
    };
    const close = () => setOtherCals(null);
    window.addEventListener('krnl:open-other-calendars', open);
    window.addEventListener('krnl:close-other-calendars', close);
    window.addEventListener('krnl:tour-ended', close);
    return () => {
      window.removeEventListener('krnl:open-other-calendars', open);
      window.removeEventListener('krnl:close-other-calendars', close);
      window.removeEventListener('krnl:tour-ended', close);
    };
  }, []);
  const easy = useEasyMode();
  const hasLinks = useBoardStore((s) => Array.isArray((s.board as { calendarLinks?: unknown[] } | null)?.calendarLinks) && ((s.board as { calendarLinks?: unknown[] }).calendarLinks?.length ?? 0) > 0);
  const layers = calendarLayersOf(node.state as CalendarState);
  // Opens right under the menu key, lined up with its right edge (ContextMenu anchor).
  const openMenu = (anchor: { left: number; right: number; top: number; bottom: number }) => {
    if ((config.view === 'week' || config.view === 'day') && weekMenu.current) weekMenu.current(anchor.right, anchor.bottom, anchor);
    else setOwnMenu({ x: anchor.right, y: anchor.bottom, anchor });
  };
  // phone-web F3c — on a phone the top row says the date the view shows (each
  // view tells it), and the view switch sits between the view's own arrows.
  const phone = usePhoneTop();
  const [top, setTop] = useState<CalTop | null>(null);
  const viewSwitch = (
    <span className="kw-views nodrag" role="tablist" aria-label="Calendar view" data-testid="calendar-view-switch">
      {(['day', 'week', 'month', 'year'] as const).map((view) => (
        <button
          key={view}
          type="button"
          role="tab"
          aria-selected={config.view === view}
          data-testid={`calendar-view-${view}`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => onCommand('calendar.setView', { view })}
        >
          {view}
        </button>
      ))}
    </span>
  );

  // ── The header field (owner, 2026-12-10): search the calendar, or add an event ──
  // Day and week add (their card opens under the field); every view searches.
  const canAdd = config.view === 'day' || config.view === 'week';
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const [hi, setHi] = useState(-1);
  // Pressed "Add …" under the results: the add card shows instead of them.
  const [addChosen, setAddChosen] = useState(false);
  const fieldRef = useRef<HTMLLabelElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const addApi = useRef<{ submit: () => boolean } | null>(null);
  const board = useBoardStore((s) => s.board);
  const today = todayYmd();
  const hits = useMemo<CalendarHit[]>(() => (q.trim() ? searchCalendar(board, q, today, 7) : []), [board, q, today]);
  useEffect(() => { setHi(-1); setAddChosen(false); }, [q]);
  const showHits = focused && q.trim() !== '' && hits.length > 0 && !addChosen;
  // The results hang under the field and follow it as the canvas pans and zooms (ui/followAnchor.ts).
  const hitsRef = useRef<HTMLDivElement>(null);
  useFollowAnchor(hitsRef, showHits, { target: () => fieldRef.current });
  const addField: CalendarAddField = {
    text: q,
    setText: setQ,
    anchor: fieldRef,
    cardOn: canAdd && (hits.length === 0 || addChosen),
    api: addApi,
  };
  const clearField = () => { setQ(''); setHi(-1); setAddChosen(false); };
  // Picking a result moves the open view to its day, then scrolls to it and rings it.
  const jumpTo = (h: CalendarHit) => {
    const frame = fieldRef.current?.closest<HTMLElement>('.kw-head')?.parentElement;
    if (h.date) onCommand('calendar.setAnchor', { date: h.date });
    clearField();
    inputRef.current?.blur();
    if (frame) revealHit(frame, h, config.view);
  };
  // Enter takes the row that is lit: the first result until the arrows move.
  const lit = hi < 0 ? 0 : hi;
  const onFieldKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') { clearField(); inputRef.current?.blur(); return; }
    if (showHits && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const n = hits.length + (canAdd ? 1 : 0);
      setHi((h) => (e.key === 'ArrowDown' ? (Math.max(0, h) + 1) % n : (Math.max(0, h) - 1 + n) % n));
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (showHits && lit < hits.length) { jumpTo(hits[lit]!); return; }
    if (showHits) { setAddChosen(true); return; }
    if (canAdd) { if (addApi.current?.submit()) clearField(); return; }
    if (hits[0]) jumpTo(hits[0]);
  };

  // "Today" shows in the header only when the Calendar is somewhere else.
  const anchor = (node.state as CalendarState).anchorDate;
  const mondayOf = (d: string) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toDateString(); };
  const awayFromToday = config.view === 'day' ? anchor !== today
    : config.view === 'week' ? mondayOf(anchor) !== mondayOf(today)
      : config.view === 'month' ? anchor.slice(0, 7) !== today.slice(0, 7)
        : anchor.slice(0, 4) !== today.slice(0, 4);

  // A tight header has no room for Today: pressing the date goes back instead.
  const goToday = () => onCommand('calendar.setAnchor', { date: today });

  // The view menu ("Week ▾"): one button instead of four tabs.
  const [viewMenu, setViewMenu] = useState<{ x: number; y: number; anchor?: { left: number; right: number; top: number; bottom: number } } | null>(null);
  // Month and Year draw their arrows and label here (a portal), in the header line.
  const [navSlot, setNavSlot] = useState<HTMLSpanElement | null>(null);
  const VIEW_NAMES = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' } as const;
  const [headRef, head] = useElementSize<HTMLDivElement>();
  // A narrow header gives the name up first (window-frame.md).
  const headNarrow = head.width > 0 && head.width < 470;
  // Day, Month and Year also carry their ‹ label › in the header: in a narrow one
  // the field folds to its search button and opens over the line while in use.
  const slotFull = true; // every view now has its ‹ date › in the header
  // Below ~400 px the field folds to its search button (it still opens over the line).
  const headTight = head.width > 0 && head.width < 400;
  const fieldFolded = headTight && slotFull && !focused && q === '';
  const searching = headTight && slotFull && (focused || q !== '');
  const navToday = headTight && awayFromToday ? goToday : undefined;

  // Placeholder body — replaced by real views in Slices 2/3/4.
  const renderBody = () => {
    switch (config.view) {
      case 'day':
        return (
          <WeekView
            state={node.state as CalendarState}
            config={config}
            onCommand={onCommand}
            singleDay
            menuRef={weekMenu}
            onOtherCalendars={openOtherCals}
            addField={addField}
            navSlot={phone ? null : navSlot}
            navCompact={headNarrow}
            navToday={navToday}
          />
        );
      case 'week':
        return (
          <WeekView
            state={node.state as CalendarState}
            config={config}
            onCommand={onCommand}
            menuRef={weekMenu}
            onOtherCalendars={openOtherCals}
            addField={addField}
            navSlot={phone ? null : navSlot}
            navCompact={headNarrow}
            navToday={navToday}
          />
        );
      case 'month':
        return (
          <MonthView
            state={node.state as CalendarState}
            config={config}
            onCommand={onCommand}
            navSlot={phone ? null : navSlot}
            navCompact={headNarrow}
            navToday={navToday}
          />
        );
      case 'year':
        return <YearView state={node.state as CalendarState} onCommand={onCommand} navSlot={phone ? null : navSlot} navToday={navToday} />;
      default: {
        const _exhaustive: never = config.view;
        void _exhaustive;
        return null;
      }
    }
  };

  return (
    <MotherFrame
      nodeId={node.id}
      slotIndex={slotIndex}
      slotTotal={slotTotal}
      // Decision 60 — the Calendar can be resized on the Free canvas.
      width={motherSizeOf(node).width}
      minHeight={motherSizeOf(node).height}
      // The size follows the pointer live (the windows beside it move with it).
      resizable={{ onResize: (w, h, first) => useBoardStore.getState().resizeMother(node.id, w, h, { skipHistory: !first }), min: MOTHER_MIN, max: MOTHER_MAX }}
      position={node.position}
    >
      {/* window-frame.md — one header line (owner pick C+, 2026-12-10): the name,
          one field that searches and adds, Today when away, the view menu, the menu. */}
      <div ref={headRef} className={`krnl-node-header kw-head${phone ? '' : ' cal-head--field'}${searching ? ' cal-head--searching' : ''}`}>
        <WindowIcon kind="calendar" />
        {phone ? <>
        <WindowName phoneTitle={top?.title} phoneSub={top?.sub}>Calendar</WindowName>
        <span className="kw-sp" />
          <PhoneTopEnd
            before={top?.away ? <button type="button" className="m-round m-round--chip nodrag" data-testid="calendar-phone-today" onClick={(e) => { e.stopPropagation(); top.toToday(); }}>Today</button> : null}
            options={{ label: 'Calendar options', open: (a) => openMenu(anchorOf(a)) }}
          />
        </> : <>
        {!headNarrow && <WindowName>Calendar</WindowName>}
        <label
          ref={fieldRef}
          className={`cal-field nodrag${focused ? ' is-focused' : ''}${fieldFolded ? ' is-folded' : ''}`}
          title={fieldFolded ? 'Search the calendar' : undefined}
          data-testid="calendar-field"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <svg className="cal-field__icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L20 20" /></svg>
          <input
            ref={inputRef}
            data-testid="calendar-add-input"
            aria-label={canAdd ? 'Search the calendar, or add an event' : 'Search the calendar'}
            placeholder={canAdd ? (headNarrow ? 'Search or add' : 'Search or add, e.g. "gym fri 7pm"') : 'Search the calendar'}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={onFieldKey}
          />
          {q ? (
            <button type="button" className="cal-field__clear" aria-label="Clear" onMouseDown={(e) => e.preventDefault()} onClick={clearField}><LineGlyph name="close" size={11} /></button>
          ) : !headNarrow ? <span className="kw-kbd" aria-hidden>↵</span> : null}
        </label>
        <span ref={setNavSlot} data-compact={headNarrow ? 'true' : undefined} className={`cal-navslot nodrag${fieldFolded ? ' cal-navslot--after-fold' : ''}`} onMouseDown={(e) => e.stopPropagation()} />
        {/* Today keeps its place, empty, while you are on today: going to another
            week never moves the controls (owner, 2026-12-10). */}
        {!headTight && <button
          type="button"
          className={`kw-btn kw-btn--word nodrag cal-today${awayFromToday ? '' : ' k-slot-hidden'}`}
          data-testid={awayFromToday ? 'week-today' : undefined}
          aria-hidden={awayFromToday ? undefined : true}
          tabIndex={awayFromToday ? undefined : -1}
          title="Back to today"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => onCommand('calendar.setAnchor', { date: today })}
        >
          Today
        </button>}
        <button
          type="button"
          className="kw-btn kw-btn--word nodrag cal-viewbtn"
          data-testid="calendar-view-switch"
          aria-haspopup="menu"
          aria-label={`View: ${VIEW_NAMES[config.view]}`}
          title="Day, week, month or year"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); const a = anchorOf(e.currentTarget); setViewMenu({ x: a.left, y: a.bottom, anchor: a }); }}
        >
          {VIEW_NAMES[config.view]}
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        </>}
        {!phone && <button
          ref={menuBtn}
          type="button"
          className="kw-btn nodrag"
          data-testid="week-legend"
          aria-label="Calendar menu"
          aria-haspopup="menu"
          title={easy ? 'Repeating events' : config.view === 'month' ? 'What the month shows, repeating events' : config.view === 'year' ? 'Repeating events' : 'What the Calendar shows, repeating events, zoom'}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); openMenu(anchorOf(e.currentTarget)); }}
        >
          <SettingsIcon name="settings" size={12} />
        </button>}
      </div>
      {viewMenu && (
        <ContextMenu
          x={viewMenu.x}
          y={viewMenu.y}
          anchor={viewMenu.anchor ?? null}
          onDismiss={() => setViewMenu(null)}
          items={(['day', 'week', 'month', 'year'] as const).map((view) => ({
            label: VIEW_NAMES[view],
            testId: `calendar-view-${view}`,
            icon: config.view === view ? <MenuIcon name="check" /> : <span />,
            onSelect: () => onCommand('calendar.setView', { view }),
          }))}
        />
      )}
      {showHits && (() => {
        const r = fieldRef.current?.getBoundingClientRect();
        if (!r) return null;
        return createPortal(
          <div
            ref={hitsRef}
            className="cal-hits"
            data-testid="calendar-search-results"
            role="listbox"
            style={(() => {
              // As wide as the field, between 300 and 420 (a wide field times the zoom floor would
              // draw a list far wider than the field it hangs under), never past an edge.
              // On the zoomed canvas it is then drawn at the field's zoom, kept readable (useFollowAnchor).
              const w = Math.min(Math.max(fieldRef.current?.offsetWidth || r.width, 300), 420, window.innerWidth - 16);
              return { position: 'fixed' as const, left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), top: r.bottom + 6, width: w, zIndex: Z.popover };
            })()}
            onMouseDown={(e) => e.preventDefault()}
          >
            {hits.map((h, i) => (
              <button
                type="button"
                key={`${h.kind}-${h.id}`}
                role="option"
                aria-selected={lit === i}
                data-testid="calendar-search-hit"
                className={`cal-hit${lit === i ? ' is-hi' : ''}`}
                onMouseEnter={() => setHi(i)}
                onClick={() => jumpTo(h)}
              >
                <span className="cal-hit__kind">{h.kind === 'plan' ? 'Plan' : 'Event'}</span>
                <span className="cal-hit__name" style={{ textDecoration: h.done ? 'line-through' : 'none' }}>{h.name}</span>
                <span className="cal-hit__when">{hitWhen(h, today)}</span>
              </button>
            ))}
            {canAdd && (
              <button
                type="button"
                data-testid="calendar-search-add"
                className={`cal-hit cal-hit--add${hi === hits.length ? ' is-hi' : ''}`}
                onMouseEnter={() => setHi(hits.length)}
                onClick={() => { setAddChosen(true); inputRef.current?.focus(); }}
              >
                <MenuIcon name="plus" size={13} />
                <span className="cal-hit__name">Add “{q.trim()}” as an event</span>
              </button>
            )}
          </div>,
          document.body,
        );
      })()}
      {ownMenu && (
        <ContextMenu
          x={ownMenu.x}
          y={ownMenu.y}
          anchor={ownMenu.anchor ?? null}
          align="end"
          onDismiss={() => setOwnMenu(null)}
          items={[
            // Decision 64 — first and tinted, so people find it.
            {
              label: hasLinks ? 'Your other calendars' : 'Add your calendars',
              icon: <MenuIcon name={hasLinks ? 'link' : 'plus'} />,
              hint: hasLinks ? 'Google · iPhone · links' : 'Google · iPhone',
              accent: true,
              testId: 'calendar-menu-othercals',
              onSelect: () => openOtherCals(ownMenu.x, ownMenu.y),
            },
            // The "Nothing from … this week" note: hidden with its ×, back from here.
            ...(hasLinks && layers.linked ? [{
              label: 'Note when a week has nothing',
              icon: layers.linkedNote ? <MenuIcon name="check" /> : <span />,
              hint: layers.linkedNote ? 'shown' : 'hidden',
              testId: 'calendar-menu-linked-note',
              onSelect: () => onCommand('calendar.setLayers', { linkedNote: !layers.linkedNote }),
            }] : []),
            ...(config.view === 'month' && !easy ? [{
              label: 'Habits',
              icon: layers.habits ? <MenuIcon name="check" /> : <span />,
              hint: layers.habits ? 'shown' : 'hidden',
              onSelect: () => onCommand('calendar.setLayers', { habits: !layers.habits }),
            }] : []),
            {
              label: 'Repeating events…',
              icon: <MenuIcon name="repeat" />,
              ...(config.view === 'month' && !easy ? { divider: true } : {}),
              // The list lives in the week: it opens there.
              onSelect: () => { requestEventsList(ownMenu.x, ownMenu.y); onCommand('calendar.setView', { view: 'week' }); },
            },

          ]}
        />
      )}

      {otherCals && <OtherCalendarsCard key={otherCals.n} x={otherCals.x} y={otherCals.y} onClose={() => setOtherCals(null)} />}

      {/* View placeholder body */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <CalPhoneContext.Provider value={phone ? { switcher: viewSwitch, publish: setTop } : null}>
          {renderBody()}
        </CalPhoneContext.Provider>
      </div>

    </MotherFrame>
  );
}

const placeholderStyle: React.CSSProperties = {
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'var(--ink-3)',
  fontFamily: 'var(--font-mono)',
  fontSize: 11,
  letterSpacing: '0.08em',
  padding: 24,
  textAlign: 'center',
};
