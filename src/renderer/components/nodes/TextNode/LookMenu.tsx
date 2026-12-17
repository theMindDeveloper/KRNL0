// Right-click a sticky note or a shape (text-node F16): the thing's own
// settings, what it is and its colour, each drawn as the thing itself. Its
// words are formatted by the text editor (TextMenu.tsx), which opens instead
// while you write in it, and from this bar's Aa.

import { CanvasBar, BarKey, BarRule } from '../../ui/CanvasBar';
import { MenuIcon } from '../../ui/menuIcons';
import { useBoardStore } from '../../../store/boardStore';
import { makeCommandHandler } from '../../Canvas/commandDispatch';
import { STICKY_COLORS, type TextLook, type TextLookKind, type TextState } from './types';

const SHAPE: Record<TextLookKind, JSX.Element> = {
  note: <path d="M5 6.5V4.5h14v2M12 4.5v15M9 19.5h6" />,
  sticky: <><path d="M5 4h14v11l-5 5H5z" /><path d="M14 20v-5h5" /></>,
  rect: <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />,
  ellipse: <ellipse cx="12" cy="12" rx="9" ry="7" />,
  diamond: <path d="M12 3l9 9-9 9-9-9z" />,
};
const LABEL: Record<TextLookKind, string> = { note: 'Just text', sticky: 'Sticky note', rect: 'Rectangle', ellipse: 'Ellipse', diamond: 'Diamond' };
const COLOR_WORD = ['Yellow', 'Pink', 'Blue', 'Green', 'Violet', 'Orange'] as const;

/** What a text is, as a small drawing (also the key that leads here from the text editor). */
export const LookIcon = ({ kind, fill, size = 18 }: { kind: TextLookKind; fill?: string; size?: number }): JSX.Element => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ?? 'none'} stroke={fill ? `color-mix(in srgb, ${fill} 70%, #000)` : 'currentColor'} strokeWidth={fill ? 1.4 : 1.8} strokeLinejoin="round" strokeLinecap="round" aria-hidden>{SHAPE[kind]}</svg>
);

export function LookMenu({ x, y, nodeIds, onText, onDelete, onDismiss }: { x: number; y: number; nodeIds: readonly string[]; onText: () => void; onDelete: () => void; onDismiss: () => void }) {
  const look = useBoardStore((s) => (s.board?.nodes.find((n) => n.id === nodeIds[0])?.state as TextState | undefined)?.look);
  const kind = look?.kind ?? 'note';
  const color = look?.color ?? (kind === 'sticky' ? STICKY_COLORS[0] : STICKY_COLORS[2]);
  const set = (next: Partial<TextLook>): void => { for (const id of nodeIds) makeCommandHandler(id)('text.setLook', next as Record<string, unknown>); };
  const one = nodeIds.length === 1;
  return (
    <CanvasBar x={x} y={y} nodeId={nodeIds[0]} label={LABEL[kind]} testId="text-look-bar" onDismiss={onDismiss}>
      <span className="cb-group">
        {(Object.keys(SHAPE) as TextLookKind[]).map((k) => <BarKey key={k} id={`text-look-${k}`} label={LABEL[k]} on={kind === k} act={() => set({ kind: k })}><LookIcon kind={k} /></BarKey>)}
      </span>
      {kind !== 'note' && <>
        <BarRule />
        <span className="cb-frames" role="listbox" aria-label="Colour">
          {STICKY_COLORS.map((c, i) => (
            <button key={c} type="button" role="option" aria-selected={color === c} aria-label={COLOR_WORD[i]} title={COLOR_WORD[i]} data-testid={`text-look-color-${i}`} onClick={() => set({ color: c })}>
              <LookIcon kind={kind} fill={c} size={22} />
            </button>
          ))}
        </span>
      </>}
      <BarRule />
      <span className="cb-group">
        <BarKey id="text-look-text" label="Format the text" act={onText}><span className="cb-aa">Aa</span></BarKey>
        <BarKey id="text-look-delete" label={one ? 'Delete' : `Delete ${nodeIds.length} items`} danger act={() => { onDismiss(); onDelete(); }}><MenuIcon name="delete" size={16} /></BarKey>
      </span>
    </CanvasBar>
  );
}
