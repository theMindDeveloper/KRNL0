// What a click on a night or a nap opens (health-biometrics F90), on the
// Calendar and on the Clock: how long you slept against your usual, the night
// as a chart with the time in each stage. Pointing at a stage picks it out of
// the night. Read only: sleep is the watch's.

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SleepSpan } from '../../../shared/health/sleepSpans';
import type { ContextMenuItem } from '../ContextMenu';
import { setSleepLayers } from '../../hooks/useSleep';
import { useBoardStore } from '../../store/boardStore';
import { revealWindow } from '../../store/revealWindow';
import { CloseButton } from './CloseButton';
import { useFollowAnchor } from './followAnchor';
import { Z } from './layers';
import { MenuIcon } from './menuIcons';
import { useOneOverlay } from './oneOverlay';
import { hm, StageChart } from './SleepGraph';
import { dialogSurface } from './surface';

const clock = (ms: number): string => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const day = (ms: number): string => new Date(ms).toLocaleDateString('en-GB', { weekday: 'long' });

/** "Wednesday night", "Thursday nap": a night is called after the evening it began, also when that was past midnight. */
export function sleepTitle(s: SleepSpan): string {
  const start = Date.parse(s.start);
  if (s.nap && s.minutesAsleep < 180) return `${day(start)} nap`;
  // Begun by day (15:00 to 21:00): no night, whatever the watch calls it.
  const h = new Date(start).getHours();
  if (h >= 9 && h < 18) return `${day(start)} sleep`;
  return `${day(h < 12 ? start - 12 * 3_600_000 : start)} night`;
}

/** "32m less than usual", or null when there is nothing to compare with. */
export function againstUsual(asleep: number, usual: number | null | undefined): string | null {
  if (!usual) return null;
  const d = Math.round(asleep - usual);
  if (Math.abs(d) < 10) return 'about your usual';
  return `${hm(Math.abs(d))} ${d < 0 ? 'less' : 'more'} than usual`;
}

/** Health on its Sleep view. */
export function openHealthWindow(): void {
  const health = useBoardStore.getState().board?.nodes.find((n) => n.kind === 'health' && n.isMother);
  if (health) void import('../Canvas/commandDispatch').then(({ makeCommandHandler }) => makeCommandHandler(health.id)('health.set', { view: 'sleep' }));
  // A phone or an iPad shows one view at a time: its shell answers this.
  const asked = new CustomEvent('krnl:open-view', { cancelable: true, detail: { view: 'health' } });
  if (!window.dispatchEvent(asked)) return;
  revealWindow('health', 'Health window');
}

/** The right-click rows for a night or a nap; the window adds its own under them. */
export function sleepMenuItems(s: SleepSpan, stagesShown: boolean, onDetails: () => void): ContextMenuItem[] {
  return [
    { label: sleepTitle(s), sub: `${clock(Date.parse(s.start))} to ${clock(Date.parse(s.end))}, ${hm(s.minutesAsleep)} asleep`, header: true, onSelect: () => {} },
    { label: s.nap ? 'See this nap' : 'See this night', icon: <MenuIcon name="rest" />, testId: 'sleep-menu-details', onSelect: onDetails },
    { label: 'More in Health', icon: <MenuIcon name="show" />, testId: 'sleep-menu-health', onSelect: openHealthWindow },
    ...(s.stages ? [{ label: stagesShown ? 'Hide stage colours' : 'Show stage colours', icon: <MenuIcon name="color" />, divider: true, testId: 'sleep-menu-stages', onSelect: () => setSleepLayers({ sleepStages: !stagesShown }) }] : []),
    { label: 'Hide sleep', icon: <MenuIcon name="hide" />, hint: 'Calendar and Clock', ...(s.stages ? {} : { divider: true }), testId: 'sleep-menu-hide', onSelect: () => setSleepLayers({ sleep: false }) },
  ];
}

export interface SleepCardHandle { open: (span: SleepSpan, x: number, y: number) => void; close: () => void }

/**
 * Holds the open card, so opening it draws the card and nothing else: kept in
 * the Calendar's own state, every click drew the whole week again first.
 */
export const SleepCardHost = forwardRef<SleepCardHandle, { usualMin?: number | null | undefined }>(function SleepCardHost({ usualMin }, ref) {
  const [at, setAt] = useState<{ span: SleepSpan; x: number; y: number } | null>(null);
  const close = useCallback(() => setAt(null), []);
  useImperativeHandle(ref, () => ({ open: (span, x, y) => setAt({ span, x, y }), close }), [close]);
  return at ? <SleepCard key={`${at.span.start}:${at.x}:${at.y}`} span={at.span} usualMin={usualMin} x={at.x} y={at.y} onClose={close} /> : null;
});

export interface SleepCardProps { span: SleepSpan; usualMin?: number | null | undefined; x: number; y: number; onClose: () => void }

export function SleepCard({ span, usualMin, x, y, onClose }: SleepCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    el.style.left = `${Math.max(8, x + 14 + w <= window.innerWidth - 8 ? x + 14 : Math.min(x - w - 14, window.innerWidth - w - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y - 40, window.innerHeight - h - 8))}px`;
  }, [x, y]);
  useFollowAnchor(ref, true, { at: { x, y }, onGone: onClose });
  useEffect(() => {
    const onDown = (e: PointerEvent): void => { if (!ref.current?.contains(e.target as globalThis.Node)) onClose(); };
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey, true); };
  }, [onClose]);
  useOneOverlay(true, onClose);

  const start = Date.parse(span.start);
  const end = Date.parse(span.end);
  const compare = span.nap ? null : againstUsual(span.minutesAsleep, usualMin);

  return createPortal(
    <div ref={ref} className="sc" role="dialog" aria-label={sleepTitle(span)} data-testid="sleep-card" style={{ position: 'fixed', left: x, top: y, zIndex: Z.popover, ...dialogSurface() }}>
      <header className="sc-head">
        <div>
          <h3>{sleepTitle(span)}</h3>
          <p>{clock(start)} to {clock(end)}</p>
        </div>
        <CloseButton testId="sleep-card-close" label="Close" onClick={onClose} />
      </header>
      <p className="sc-say">You slept <b>{hm(span.minutesAsleep)}</b>{compare ? `, ${compare}.` : '.'}</p>
      {span.stages ? (
        <>
          <StageChart seq={span.stages} start={start} />
          <p className="sc-hint">On the Calendar and the Clock, the wider the band, the deeper the sleep.</p>
        </>
      ) : (
        <p className="sc-none">{span.nap ? 'Your watch does not sort naps into stages.' : 'Your watch has no stages for this night.'}</p>
      )}
      <button type="button" className="sc-open" data-testid="sleep-card-health" onClick={() => { onClose(); openHealthWindow(); }}>More in Health</button>
    </div>,
    document.body,
  );
}
