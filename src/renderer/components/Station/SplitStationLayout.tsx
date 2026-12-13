/**
 * SplitStationLayout — My layout drawn from its split tree (Decision 70,
 * split-layout.md). A row is a horizontal Group of Panels, a column a
 * vertical one, nested as deep as the tree; each leaf is a window (the
 * same StationCell as before, found by kind) or the embedded canvas.
 *
 *   row 31/69 [ column 37/27/36 [ clock, timer, todos ], calendar ]
 *   ┌───────┬──────────────┐
 *   │ Clock │              │
 *   ├───────┤              │
 *   │ Timer │   Calendar   │
 *   ├───────┤              │
 *   │ Todos │              │
 *   └───────┴──────────────┘
 *
 * Sizes: each Group's sizes are taken once per arrangement (useSnapshot) and
 * saved when a divider is let go, never fed back on every save (#199). A
 * divider let go within a few pixels of another divider's line, or of an even
 * split, clicks onto it (the soft snap, F6). Windows are moved by dragging
 * (motherDrag.ts, which asks this file's drop rules).
 */

import { useCallback, useRef } from 'react';
import { Group, Panel, Separator, type GroupImperativeHandle, type Layout } from 'react-resizable-panels';
import { useBoardStore } from '../../store/boardStore';
import { useDockStyle } from '../ChassisLayer/useDockStyle';
import { DOCK_REGISTRY } from '../ChassisLayer/dockRegistry';
import { useFrameTheme } from '../../themes/useFrameTheme';
import { useElementSize } from '../../analytics/useElementSize';
import { StationCell } from './StationCell';
import { EmbeddedCanvasCell } from './EmbeddedCanvasCell';
import { StationToolbar } from './StationToolbar';
import { CellWrapper, EmptyShellHint } from './StationShell';
import { partMins, partNeeds } from './minSize';
import { sashHandlers } from './sashIntent';
import { useSnapshot } from './layoutGeometry';
import { snapPercent, snapRow } from './softSnap';
import { holdMins } from '../../../shared/layoutFit';
import { floorFor, type Floor } from '../../../shared/windowSizes';
import { changeSplit, drawnTree, useSplit } from '../../store/splitLayout';
import { isLeaf, setShares, windowsIn, type Item, type Split } from '../../../shared/splitLayout';
import { useArrange } from '../../store/arrangeState';
import { ArrangeLayer } from './arrange/ArrangeLayer';

// No cursor here: it shows only once the pointer rests on the gap (sashIntent.ts).
const vHandle: React.CSSProperties = { width: 9, margin: '0 -4px', flexShrink: 0, position: 'relative', zIndex: 3 };
const hHandle: React.CSSProperties = { height: 9, margin: '-4px 0', flexShrink: 0, position: 'relative', zIndex: 3 };

/**
 * A stable name for a part (which windows, in which nesting), not its sizes.
 * Panels are keyed by it, so a change redraws only the part that changed:
 * every other window keeps its state (the Calendar's scroll, the terminal).
 */
const shapeOf = (it: Item): string => (isLeaf(it) ? it.window : `${it.dir}(${it.parts.map((p) => shapeOf(p.item)).join(',')})`);

export function SplitStationLayout() {
  const panelSlot = useFrameTheme().manifest.slots.panelToggles;
  const [dockStyle] = useDockStyle();
  const def = DOCK_REGISTRY[dockStyle];
  const padding = def.stationPadding;
  const Chrome = def.Chrome;
  const layout = useSplit();
  // The Calendar and the Canvas are held to a quarter of this area (a smaller
  // saved layout is drawn clamped; the others give way).
  const [areaRef, area] = useElementSize<HTMLDivElement>();
  const saved = drawnTree(layout);
  const tree = holdMins(saved, area);
  const floor = floorFor(saved, area);
  // A reset bumps `rev`: everything lays out afresh from the saved sizes.
  const rev = useBoardStore((s) => s.board?.layoutGeometry?.station?.rev ?? 0);
  // Arranging (Decision 79): the draft is drawn, laid out afresh on every change.
  const arranging = useArrange((s) => s.active);

  return (
    <div
      data-testid="station-layout"
      data-station="true"
      data-split={tree ? windowsIn(tree).join(',') : ''}
      className={`dock-chassis dock-${dockStyle}`}
      style={{
        pointerEvents: 'auto',
        zIndex: 0,
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: dockStyle === 'classic' ? 'var(--paper)' : undefined,
      }}
    >
      {Chrome ? <Chrome /> : null}
      <div
        style={{
          position: 'absolute', top: padding.top, bottom: padding.bottom, left: 0, right: 0,
          display: 'flex', flexDirection: 'column', overflow: 'hidden', zIndex: 1,
        }}
      >
        {/* ADR 0009 F9 — styles that slot the toggles elsewhere drop this row. */}
        {panelSlot === 'row' && <StationToolbar />}
        {/* The area motherDrag measures for drops on the Station's own edges (F4). */}
        <div ref={areaRef} data-split-area="true" className={arranging ? 'is-arranging' : undefined} style={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}>
          {/* While arranging the layout is drawn as cards (ArrangeLayer), not live windows. */}
          {arranging ? null : tree ? <ItemView key={rev} item={tree} path={[]} floor={floor} /> : <EmptyShellHint />}
          <ArrangeLayer />
        </div>
      </div>
    </div>
  );
}

function ItemView({ item, path, floor }: { item: Item; path: number[]; floor: Floor | undefined }) {
  if (isLeaf(item)) {
    if (item.window === 'canvas') return <div data-split-window="canvas" style={{ width: '100%', height: '100%' }}><EmbeddedCanvasCell movable /></div>;
    return (
      <div data-split-window={item.window} style={{ width: '100%', height: '100%' }}>
        <CellWrapper><StationCell kind={item.window} /></CellWrapper>
      </div>
    );
  }
  return <SplitView split={item} path={path} floor={floor} />;
}

function SplitView({ split, path, floor }: { split: Split; path: number[]; floor: Floor | undefined }) {
  const horizontal = split.dir === 'row';
  const groupRef = useRef<GroupImperativeHandle | null>(null);
  const [boxRef, box] = useElementSize<HTMLDivElement>();
  const ids = split.parts.map((p) => `split-${shapeOf(p.item)}`);
  // Sizes are read when this arrangement first draws, never from a save (#199).
  const sizes = useSnapshot(`${split.dir}|${ids.join('|')}${floor ? '|held' : ''}`, () => split.parts.map((p) => p.share * 100));
  const extent = horizontal ? box.width : box.height;
  // Each part keeps its windows' good minimum for the room it has the other way
  // (shared/windowSizes.ts; a Calendar strip may be short only when it is wide).
  const mins = partMins(partNeeds(split.parts.map((p) => p.item), horizontal ? 'width' : 'height', horizontal ? box.height : box.width, floor), extent);

  const onLayoutChanged = useCallback((dropped: Layout) => {
    let layout: Layout = dropped;
    // Soft snap (F6): onto another divider's line in the same direction, or an even split.
    const el = boxRef.current;
    if (el && ids.length > 1) {
      const r = el.getBoundingClientRect();
      const len = horizontal ? r.width : r.height;
      const lines: number[] = [];
      for (let k = 1; k < ids.length; k++) lines.push((k / ids.length) * 100);
      document.querySelectorAll<HTMLElement>(`.station-splitter[data-split-dir="${split.dir}"]`).forEach((s) => {
        if (s.parentElement === el.firstElementChild) return; // this group's own dividers
        const sr = s.getBoundingClientRect();
        const at = horizontal ? sr.left + sr.width / 2 - r.left : sr.top + sr.height / 2 - r.top;
        if (at > 0 && at < len) lines.push((at / len) * 100);
      });
      const snapped = snapRow(dropped as Record<string, number>, ids, lines, snapPercent(len), Object.fromEntries(ids.map((id, i) => [id, parseFloat(mins[i] ?? '0')])));
      if (snapped) layout = (groupRef.current?.setLayout(snapped) ?? snapped) as Layout;
    }
    const shares = ids.map((id) => layout[id] ?? 0);
    if (shares.some((s) => !(s > 0))) return;
    const sum = shares.reduce((a, b) => a + b, 0);
    const want = shares.map((s) => s / sum);
    // Already saved (within rounding): writing again would only redraw (#199).
    if (want.every((s, i) => Math.abs(s - (split.parts[i]?.share ?? 0)) < 1e-4)) return;
    changeSplit((l) => setShares(l, path, want));
  }, [ids, path, split, horizontal, boxRef, mins]);

  const children: React.ReactNode[] = [];
  split.parts.forEach((p, i) => {
    if (i > 0) children.push(<Separator key={`sep-${ids[i]}`} className="station-splitter" data-split-dir={split.dir} style={horizontal ? vHandle : hHandle} {...sashHandlers(split.dir)} />);
    children.push(
      <Panel key={ids[i]} id={ids[i]} defaultSize={`${sizes[i]}%`} minSize={mins[i]}>
        <ItemView item={p.item} path={[...path, i]} floor={floor} />
      </Panel>,
    );
  });

  return (
    <div ref={boxRef} style={{ width: '100%', height: '100%', minWidth: 0, minHeight: 0 }}>
      <Group
        data-split-group="true"
        orientation={horizontal ? 'horizontal' : 'vertical'}
        // The library would switch the whole page's cursor the moment the
        // pointer crossed a gap; sashIntent.ts shows it only after a rest.
        disableCursor
        groupRef={groupRef}
        onLayoutChanged={onLayoutChanged}
        style={{ width: '100%', height: '100%' }}
      >
        {children}
      </Group>
    </div>
  );
}
