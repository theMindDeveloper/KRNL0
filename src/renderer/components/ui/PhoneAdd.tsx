// The phone's add button (phone-web F3b, owner 2026-12-11: "this add event or
// add a plan big thing at the bottom … summarize it as a plus green icon at the
// right corner, and when you open it, it actually shows you this").
//
// On a phone, the add row at the foot of Todo, Calendar and Habits waits
// behind a round green + at the bottom right, above the view island. Tapping
// it opens the same row as a small sheet above the island (above the keyboard
// while it is up), with the field focused in the same tap so the phone's
// keyboard opens. Adding, Esc, or leaving the empty field puts the + back.
// The desktop and the iPad keep the row as it is: only MobileShell turns this on.

import { createContext, useContext, useLayoutEffect } from 'react';

/** True inside the phone shell: add rows wait behind the + button. */
export const PhoneAddContext = createContext(false);
export const usePhoneAdd = (): boolean => useContext(PhoneAddContext);

const stop = (e: React.SyntheticEvent): void => e.stopPropagation();

// Decision 83 — while a + or an open add sheet is on the phone screen, the view
// island steps aside (mobile.css .m-shell--add). The shell is marked from here,
// never found with :has(): those rules restyled the whole page on every change.
let addMarks = 0;
function markShell(): void {
  for (const el of document.querySelectorAll('.m-shell')) el.classList.toggle('m-shell--add', addMarks > 0);
}
export function useShellAddMark(on: boolean): void {
  useLayoutEffect(() => {
    if (!on) return;
    addMarks += 1;
    markShell();
    return () => { addMarks -= 1; markShell(); };
  }, [on]);
}

export function AddFab({ label, onOpen, testId }: { label: string; onOpen: () => void; testId: string }) {
  useShellAddMark(true);
  return (
    <button type="button" className="m-add-fab nodrag" aria-label={label} title={label} data-testid={testId}
      onPointerDown={stop} onMouseDown={stop} onClick={(e) => { stop(e); onOpen(); }}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    </button>
  );
}
