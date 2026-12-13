// The Calendar's part of the phone's top (phone-web F3c). Each view (day,
// week, month, year) knows its own date, its steps and what "today" means;
// on a phone it tells the window's top row its title, one line and how to go
// back to today, and puts the view switch between its own arrows (row 2). The
// desktop and the iPad never see any of it: there is no context off the phone.

import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react';

export interface CalTop { title: string; sub?: string | undefined; away: boolean; toToday: () => void }

interface CalPhone { switcher: ReactNode; publish: (t: CalTop) => void }
export const CalPhoneContext = createContext<CalPhone | null>(null);

/** A view's title for the phone's top; returns the view switch to put between
 *  its arrows on a phone, null elsewhere. */
export function useCalPhoneTop(title: string, sub: string | undefined, away: boolean, toToday: () => void): ReactNode | null {
  const ctx = useContext(CalPhoneContext);
  const go = useRef(toToday);
  go.current = toToday;
  const publish = ctx?.publish;
  // Before the first paint, so the top never shows "Calendar" for a frame.
  useLayoutEffect(() => { publish?.({ title, sub, away, toToday: () => go.current() }); }, [publish, title, sub, away]);
  return ctx ? ctx.switcher : null;
}
