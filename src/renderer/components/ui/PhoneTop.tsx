// The phone's top (phone-web F3c, owner pick 2026-12-11, design
// docs/design/phone-top): one system for every window. Two rows at most:
//
//   row 1  what you are looking at, in words (a title and one line), then
//          round 36 px buttons only: the board (its colour dot), the sync
//          state when something needs you, and one gear;
//   row 2  the window's one switch, full width (arrows beside it when it
//          moves in time), only when the window has one.
//
// The island at the bottom already names the view, so the phone has no
// separate app line and no window-name row. MobileShell turns this on for the
// phone only; the iPad, the sideways dock and the desktop keep their headers.

import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { ContextMenu } from '../ContextMenu';
import { MenuIcon } from './menuIcons';

/** A window's own options (the Calendar's menu, the Habits settings, the Analytics settings). */
export interface WindowOptions { label: string; open: (anchor: HTMLElement) => void }

export interface PhoneTop {
  /** The board button and the sync state (MobileShell builds them; ui/ never imports the top bar). */
  board: ReactNode;
  openSettings: () => void;
}
/** Set by MobileShell on a phone only. */
export const PhoneTopContext = createContext<PhoneTop | null>(null);
export const usePhoneTop = (): PhoneTop | null => useContext(PhoneTopContext);

const stop = (e: React.SyntheticEvent): void => e.stopPropagation();
const GEAR = 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.3 3h-4l-.4 2.5a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5.5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z';

/** The one gear: the window's options first, then the app's Settings; a window
 *  without options opens Settings straight away. */
export function PhoneGear({ options }: { options?: WindowOptions | undefined }) {
  const top = usePhoneTop();
  const ref = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  if (!top) return null;
  return (
    <>
      <button ref={ref} type="button" className="m-round nodrag" aria-label="Settings" title="Settings" data-testid="m-settings" aria-haspopup={options ? 'menu' : 'dialog'}
        onMouseDown={stop} onPointerDown={stop}
        onClick={(e) => {
          stop(e);
          if (!options) { top.openSettings(); return; }
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({ x: r.right - 220, y: r.bottom + 6 });
        }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={GEAR} />
        </svg>
      </button>
      {menu && options && (
        <ContextMenu x={menu.x} y={menu.y} onDismiss={() => setMenu(null)} items={[
          { label: options.label, icon: <MenuIcon name="list" />, testId: 'm-window-options', onSelect: () => { if (ref.current) options.open(ref.current); } },
          { label: 'Settings', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={GEAR} /></svg>, testId: 'm-app-settings', onSelect: top.openSettings },
        ]} />
      )}
    </>
  );
}

/** The end of row 1: the board, the sync state when needed, the gear. Nothing off the phone. */
export function PhoneTopEnd({ options, before }: { options?: WindowOptions | undefined; before?: ReactNode }) {
  const top = usePhoneTop();
  if (!top) return null;
  return <span className="m-top-end">{before}{top.board}<PhoneGear options={options} /></span>;
}

/** A round chip in row 1 that picks one of a few values (the Insights range)
 *  from the app's own menu, never a native picker. */
export function PhoneChoiceChip({ label, ariaLabel, testId, items }: { label: string; ariaLabel: string; testId: string; items: ReadonlyArray<{ label: string; on: boolean; onSelect: () => void }> }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button type="button" className="m-round m-round--chip nodrag" aria-label={ariaLabel} aria-haspopup="menu" data-testid={testId}
        onMouseDown={stop} onPointerDown={stop}
        onClick={(e) => { stop(e); const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 6 }); }}>
        {label}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} onDismiss={() => setMenu(null)}
          items={items.map((it) => ({ label: it.label, icon: it.on ? <MenuIcon name="check" /> : <span />, onSelect: it.onSelect }))} />
      )}
    </>
  );
}
