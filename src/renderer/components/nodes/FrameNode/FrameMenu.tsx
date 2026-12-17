// Right-click a frame: its colours, drawn as small frames, and its name.

import { CanvasBar, BarKey, BarRule } from '../../ui/CanvasBar';
import { MenuIcon } from '../../ui/menuIcons';
import { useBoardStore } from '../../../store/boardStore';
import { makeCommandHandler } from '../../Canvas/commandDispatch';
import { BLOCK_COLORS } from '../../../../shared/blockColors';
import { requestFrameRename } from './renameEvent';
import type { FrameConfig } from './types';

export function FrameMenu({ x, y, nodeIds, onDelete, onDismiss }: { x: number; y: number; nodeIds: readonly string[]; onDelete: () => void; onDismiss: () => void }) {
  const tint = useBoardStore((s) => (s.board?.nodes.find((n) => n.id === nodeIds[0])?.config as FrameConfig | undefined)?.tint ?? 'neutral');
  const one = nodeIds.length === 1;
  return (
    <CanvasBar x={x} y={y} nodeId={nodeIds[0]} label="Frame" testId="frame-menu" onDismiss={onDismiss}>
      <span className="cb-frames" role="listbox" aria-label="Frame colour">
        {[{ id: 'neutral', label: 'No colour' }, ...BLOCK_COLORS].map((c) => (
          <button key={c.id} type="button" role="option" aria-selected={tint === c.id} aria-label={c.label} title={c.label} data-testid={`frame-tint-${c.id}`}
            onClick={() => { for (const id of nodeIds) makeCommandHandler(id)('frame.setTint', { tint: c.id }); }}>
            <i style={c.id === 'neutral' ? undefined : { ['--c' as string]: `var(--pick-${c.id})` }} />
          </button>
        ))}
      </span>
      <BarRule />
      <span className="cb-group">
        {one && <BarKey id="frame-menu-rename" label="Rename" act={() => { onDismiss(); requestFrameRename(nodeIds[0]!); }}><MenuIcon name="rename" size={16} /></BarKey>}
        <BarKey id="frame-menu-delete" label={one ? 'Delete the frame' : `Delete ${nodeIds.length} frames`} danger act={() => { onDismiss(); onDelete(); }}><MenuIcon name="delete" size={16} /></BarKey>
      </span>
    </CanvasBar>
  );
}
