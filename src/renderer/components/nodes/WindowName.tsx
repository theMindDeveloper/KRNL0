// A window's name in its header (window-frame.md: `.kw-title`). Where the
// window sits in a slot you may fill yourself (the phone's sideways dock and
// the iPad's Today, Decision 67), the name is a button with a small chevron:
// a tap opens the list of windows to put there. Everywhere else it is the
// plain name, exactly as before.

import { createContext, useContext, type ReactNode } from 'react';
import { usePhoneTop } from '../ui/PhoneTop';

/** Set by a slot that can hold another window: called with the name's button to open the list there. */
export const WindowPickContext = createContext<((anchor: HTMLElement) => void) | null>(null);

/** On a phone (phone-web F3c) the name row is the page's title: `phoneTitle`
 *  says what you are looking at (the date, "Todos") and `phoneSub` one line
 *  under it; the island already names the window. */
export function WindowName({ children, testId, phoneTitle, phoneSub }: { children: ReactNode; testId?: string; phoneTitle?: ReactNode; phoneSub?: ReactNode }): JSX.Element {
  const pick = useContext(WindowPickContext);
  const phone = usePhoneTop();
  if (phone && !pick) {
    return (
      <span className="kw-title kw-title--page" data-testid={testId}>
        <span className="kw-page-t">{phoneTitle ?? children}</span>
        {phoneSub ? <span className="kw-page-s">{phoneSub}</span> : null}
      </span>
    );
  }
  // In the narrowest windows the name may end in an ellipsis: the full name stays in its tooltip.
  if (!pick) return <span className="kw-title" data-testid={testId} title={typeof children === 'string' ? children : undefined}>{children}</span>;
  return (
    <button
      type="button"
      className="kw-title kw-title--pick nodrag nopan"
      aria-haspopup="menu"
      data-testid={testId}
      onClick={(e) => { e.stopPropagation(); pick(e.currentTarget); }}
    >
      {children}
      <svg width={12} height={12} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  );
}
