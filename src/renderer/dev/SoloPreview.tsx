// DEV-ONLY: render a single mother node full-viewport (`?solo=calendar`) so
// layout work can be screenshotted at a readable size in the browser preview.
import { useEffect } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { useBoardStore } from '../store/boardStore';
import { NODE_REGISTRY } from '../components/nodes/registry';
import { MotherFrameStationContext, MOTHER_TOTAL } from '../components/nodes/MotherFrame';
import { makeCommandHandler } from '../components/Canvas/commandDispatch';
import type { Board } from '../../shared/types';
import { installHealthLive } from '../store/healthLive';
import { MomentsGallery } from './MomentsGallery';

export function SoloPreview({ kind }: { kind: string }) {
  // `?solo=moments` — the day-moment popups gallery.
  if (kind === 'moments') return <MomentsGallery />;
  // `?solo=compare&kinds=health,analytics&sizes=380x400,560x520` — windows side by side, same sizes
  if (kind === 'compare') return <Compare />;
  return <SoloNode kind={kind} />;
}

function Compare() {
  const q = new URLSearchParams(location.search);
  const kinds = (q.get('kinds') ?? 'health,analytics').split(',');
  const sizes = (q.get('sizes') ?? '380x400,560x520').split(',').map((s) => s.split('x').map(Number));
  const extra = q.get('extra') ? `&${q.get('extra')}` : '';
  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'auto', background: '#0b0c0e', padding: 8, display: 'grid', gap: 8 }}>
      {sizes.map(([w, h]) => (
        <div key={`${w}x${h}`} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          {kinds.map((k) => (
            <iframe
              key={k}
              title={`${k} ${w}x${h}`}
              data-kind={k}
              src={`/?solo=${k}${extra}`}
              style={{ width: w, height: h, border: 0, borderRadius: 22, flex: 'none' }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function SoloNode({ kind }: { kind: string }) {
  const setBoard = useBoardStore((s) => s.setBoard);
  const node = useBoardStore(
    (s) => s.board?.nodes.find((n) => n.isMother && n.kind === kind) ?? s.board?.nodes.find((n) => n.kind === kind) ?? null,
  );

  useEffect(() => {
    void window.krnl?.boardLoad().then((b) => setBoard(b as Board));
  }, [setBoard]);
  // the Health window's live heart rate (fake source in the preview) runs app-wide, as in App
  useEffect(() => (kind === 'health' ? installHealthLive() : undefined), [kind]);

  if (!node) return <div style={{ color: '#888', padding: 24 }}>no {kind} mother</div>;
  const Component = NODE_REGISTRY[node.kind];
  if (!Component) return null;
  return (
    <ReactFlowProvider>
    <MotherFrameStationContext.Provider value={!new URLSearchParams(location.search).has('free')}>
      <div style={{ position: 'fixed', inset: 0, background: 'var(--bg, #111)' }}>
        <Component
          node={node}
          selected={false}
          onCommand={makeCommandHandler(node.id)}
          onSelect={() => {}}
          slotIndex={1}
          slotTotal={MOTHER_TOTAL}
        />
      </div>
    </MotherFrameStationContext.Provider>
    </ReactFlowProvider>
  );
}
