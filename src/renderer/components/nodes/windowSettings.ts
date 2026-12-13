// THE STANDARD for a window's settings sheet (owner, 2026-12-12: "set a
// standard so this never happens again").
//
// Whether a window's settings are open is the window's own state. It is never
// written to the board on the way in: a board write redraws the whole canvas
// and saves it, in the middle of the sheet's fade, which is what made Analytics
// open its settings slowly while Health was smooth.
//
// A board may still say "open" (a command from the terminal, an older board);
// the window follows that, and tells the board once the sheet is closed, after
// the frame is on screen. windowSettings.test.ts guards this for every window.
import { useCallback, useState } from 'react';

export function useWindowSettings(stored: boolean | undefined, clearStored: () => void): [open: boolean, setOpen: (open: boolean) => void] {
  const [seen, setSeen] = useState(stored === true);
  const [open, setLocal] = useState(stored === true);
  if (seen !== (stored === true)) { setSeen(stored === true); setLocal(stored === true); }
  const setOpen = useCallback((next: boolean) => {
    setLocal(next);
    if (next || !stored) return;
    if (import.meta.env.MODE === 'test' || typeof requestAnimationFrame !== 'function') { clearStored(); return; }
    requestAnimationFrame(() => { window.setTimeout(clearStored, 150); });
  }, [stored, clearStored]);
  return [open, setOpen];
}
