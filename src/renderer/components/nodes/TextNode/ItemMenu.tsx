// What a right-click on a text, a sticky note or a shape opens (text-node F16,
// owner, 2026-12-17): the thing's own settings; while you write in it, its
// words'. Plain text is only words, so it opens on those. Each bar has the key
// to the other.

import { useState } from 'react';
import { useBoardStore } from '../../../store/boardStore';
import { LookMenu } from './LookMenu';
import { TextMenu } from './TextMenu';
import { useOpenTextEditor } from './textEditor';
import type { TextState } from './types';

export function TextItemMenu(props: { x: number; y: number; nodeIds: readonly string[]; onDelete: () => void; onDismiss: () => void }) {
  const [about, setAbout] = useState<'thing' | 'words'>(() => {
    if (props.nodeIds.length === 1 && useOpenTextEditor.getState().open?.nodeId === props.nodeIds[0]) return 'words';
    const nodes = useBoardStore.getState().board?.nodes ?? [];
    const plain = (id: string): boolean => ((nodes.find((n) => n.id === id)?.state as TextState | undefined)?.look?.kind ?? 'note') === 'note';
    return props.nodeIds.every(plain) ? 'words' : 'thing';
  });
  return about === 'thing' ? <LookMenu {...props} onText={() => setAbout('words')} /> : <TextMenu {...props} onLook={() => setAbout('thing')} />;
}
