import { useEffect, useState } from 'react';

/**
 * Is Shift held? For resizing with the proportions kept (owner, 2026-12-11:
 * the shortcut every design app uses). Listens only while `active` (the
 * node's resize corner is showing), so pressing Shift redraws no other node;
 * pointer moves carry the key too, so Shift held before reaching the corner
 * counts.
 */
export function useShiftHeld(active: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!active) { setHeld(false); return; }
    const onChange = (e: KeyboardEvent | PointerEvent): void => setHeld(e.shiftKey);
    window.addEventListener('keydown', onChange);
    window.addEventListener('keyup', onChange);
    window.addEventListener('pointermove', onChange, { passive: true });
    window.addEventListener('pointerdown', onChange, { passive: true });
    return () => {
      window.removeEventListener('keydown', onChange);
      window.removeEventListener('keyup', onChange);
      window.removeEventListener('pointermove', onChange);
      window.removeEventListener('pointerdown', onChange);
    };
  }, [active]);
  return held;
}
