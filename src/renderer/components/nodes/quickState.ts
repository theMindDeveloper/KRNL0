// A window's own choices (a tab, a range, a day, its settings) show at once (owner, 2026-12-12:
// "half a second of lag on every switch, I want no latency"). The lag was the store: every
// command writes a new board, and the whole canvas renders before this window can show the
// change. Here the window runs the command's pure step itself and shows the result in the same
// frame; the real command goes to the store just after that frame is on screen. When the store's
// state arrives, it takes over (it is the same state).
import { useCallback, useRef, useState } from 'react';
import type { Node } from '@shared/types/node';
import { previewCommand } from '../Canvas/commandDispatch';

type Cmd = (command: string, args?: Record<string, unknown>) => void;

export function useQuickNode(node: Node, onCommand: Cmd): [state: unknown, command: Cmd] {
  const [local, setLocal] = useState<{ base: unknown; state: unknown } | null>(null);
  const shown = local && local.base === node.state ? local.state : node.state;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const nodeRef = useRef(node);
  nodeRef.current = node;

  const command = useCallback<Cmd>((cmd, args = {}) => {
    const n = nodeRef.current;
    const r = previewCommand({ ...n, state: shownRef.current } as Node, cmd, args);
    if (!r || r.state === undefined) { onCommand(cmd, args); return; }
    shownRef.current = r.state;
    setLocal({ base: n.state, state: r.state });
    // after this frame is painted, the store (and the rest of the board) catches up; tests, which
    // paint nothing, send it at once
    if (import.meta.env.MODE === 'test' || typeof requestAnimationFrame !== 'function') { onCommand(cmd, args); return; }
    requestAnimationFrame(() => { window.setTimeout(() => onCommand(cmd, args), 0); });
  }, [onCommand]);

  return [shown, command];
}
