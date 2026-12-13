// Close the day (docs/06-requirements/engagement.md F8–F11). Mounted once
// (App). Checks every minute; never shows over a running tour, and each card
// shows once (per day, per week), remembered in localStorage.
//   · Day recap card — today's planned tasks all done, or from 21:00.
//   · Morning line — first open of a day: "Yesterday: 4 done, 3h 10m recorded."
//   · Monday look-back — first open on a Monday: last week, day by day.

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBoardStore } from '../../store/boardStore';
import { addDays } from '../../analytics/dateRange';
import {
  boardHasHistory, daySummary, DAY_MOMENTS_KEY, mondayOf, morningLine, parseSeen,
  shouldShowRecap, shouldShowWeek, weekSummary, ymdOf,
  type DaySummary, type Seen, type WeekSummary,
} from '../../store/dayRecap';
import { activeTour } from '../Tour/TourHost';
import { launchDialogOpen, welcomedThisRun } from '../../launch/launchStore';
import { uiSounds } from '../../sfx/uiSounds';
import { Z } from '../ui/layers';
import { DayMoment, MorningToast, WeekMoment } from './cards';
import { MORNING_ARTS, pickArt } from './arts';

export const RECAP_SHOW_EVENT = 'krnl:recap-show';
export const WEEK_SHOW_EVENT = 'krnl:week-show';
export const MORNING_SHOW_EVENT = 'krnl:morning-show';
export const DAY_MOMENT_CLOSE_EVENT = 'krnl:day-moment-close';

function readSeen(): Seen {
  try { return parseSeen(localStorage.getItem(DAY_MOMENTS_KEY)); } catch { return {}; }
}
function markSeen(patch: Seen): void {
  try { localStorage.setItem(DAY_MOMENTS_KEY, JSON.stringify({ ...readSeen(), ...patch })); } catch { /* no storage */ }
}

type Card = { kind: 'day'; day: DaySummary } | { kind: 'week'; week: WeekSummary } | null;

export function DayMoments() {
  const [card, setCard] = useState<Card>(null);
  const [morning, setMorning] = useState<string | null>(null);

  const check = useCallback(() => {
    const board = useBoardStore.getState().board;
    if (!board || activeTour() || launchDialogOpen()) return;
    const now = Date.now();
    const today = ymdOf(now);
    const seen = readSeen();
    const lastWeek = weekSummary(board, addDays(mondayOf(today), -7));
    if (shouldShowWeek(today, lastWeek, seen)) {
      markSeen({ week: today, morning: today });
      setMorning(null);
      setCard({ kind: 'week', week: lastWeek });
      return;
    }
    const day = daySummary(board, today);
    if (shouldShowRecap(day, now, seen)) {
      markSeen({ recap: today });
      setCard({ kind: 'day', day });
      uiSounds.play('sessionDone');
      return;
    }
    const line = welcomedThisRun() ? null : morningLine(daySummary(board, addDays(today, -1)), today, seen, boardHasHistory(board));
    if (line) {
      markSeen({ morning: today });
      setMorning(line);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(check, 2500);
    const t = setInterval(check, 60_000);
    // Dev preview only: an event may carry the numbers to draw (?fixture boards rarely have a full week).
    const given = <T,>(e: Event): T | null => (import.meta.env.DEV && e instanceof CustomEvent && e.detail ? (e.detail as T) : null);
    const showDay = (e: Event) => {
      const b = useBoardStore.getState().board;
      const day = given<DaySummary>(e) ?? (b ? daySummary(b, ymdOf(Date.now())) : null);
      if (day) setCard({ kind: 'day', day });
    };
    const showWeek = (e: Event) => {
      const b = useBoardStore.getState().board;
      const week = given<WeekSummary>(e) ?? (b ? weekSummary(b, addDays(mondayOf(ymdOf(Date.now())), -7)) : null);
      if (week) setCard({ kind: 'week', week });
    };
    // The What's new tour shows the morning line and closes the card on cue.
    const showMorning = () => {
      const b = useBoardStore.getState().board;
      if (!b) return;
      const today = ymdOf(Date.now());
      setCard(null);
      setMorning(morningLine(daySummary(b, addDays(today, -1)), today, {}, true));
    };
    const close = () => setCard(null);
    window.addEventListener(RECAP_SHOW_EVENT, showDay);
    window.addEventListener(WEEK_SHOW_EVENT, showWeek);
    window.addEventListener(MORNING_SHOW_EVENT, showMorning);
    window.addEventListener(DAY_MOMENT_CLOSE_EVENT, close);
    return () => {
      clearTimeout(first); clearInterval(t);
      window.removeEventListener(RECAP_SHOW_EVENT, showDay);
      window.removeEventListener(WEEK_SHOW_EVENT, showWeek);
      window.removeEventListener(MORNING_SHOW_EVENT, showMorning);
      window.removeEventListener(DAY_MOMENT_CLOSE_EVENT, close);
    };
  }, [check]);

  // The morning line goes away with the first change to the board.
  const board = useBoardStore((s) => s.board);
  const [morningBoard, setMorningBoard] = useState<typeof board>(null);
  useEffect(() => { if (morning) setMorningBoard(useBoardStore.getState().board); }, [morning]);
  useEffect(() => { if (morning && morningBoard && board !== morningBoard) setMorning(null); }, [board, morning, morningBoard]);
  // A greeting, not a task: it goes by itself after a short while.
  useEffect(() => {
    if (!morning) return;
    const t = window.setTimeout(() => setMorning(null), 15_000);
    return () => window.clearTimeout(t);
  }, [morning]);

  // Escape closes the card.
  useEffect(() => {
    if (!card) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') setCard(null); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [card]);

  return (
    <>
      {morning && !card && <MorningToast line={morning} art={pickArt(MORNING_ARTS, ymdOf(Date.now()))?.id ?? 'sunrise'} onClose={() => setMorning(null)} style={{ zIndex: Z.notice }} />}
      {card && createPortal(
        <div data-testid="day-moment-backdrop" className="ln-scrim" onClick={() => setCard(null)} style={{ zIndex: Z.modal }}>
          {card.kind === 'day'
            ? <DayMoment day={card.day} onClose={() => setCard(null)} />
            : <WeekMoment week={card.week} onClose={() => setCard(null)} />}
        </div>,
        document.body,
      )}
    </>
  );
}
