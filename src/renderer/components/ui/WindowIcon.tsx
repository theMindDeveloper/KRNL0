/**
 * The mark at the left of every window header: one solid silhouette per window,
 * in that window's colour, big enough to read on a zoomed-out canvas.
 * One family: 16-unit grid, filled, soft corners, at most one cut-out.
 * Size, colour and state colours live in styles/window-frame.css (.kw-icon).
 */
export type WindowIconKind = 'clock' | 'pomo' | 'todo' | 'calendar' | 'habit' | 'terminal' | 'analytics' | 'health';

/** Each entry is one or more paths; a cut-out is a second subpath inside its shape (even-odd). */
export const WINDOW_ICON_PATHS: Record<WindowIconKind, string[]> = {
  clock: ['M8 .8a7.2 7.2 0 1 1 0 14.4A7.2 7.2 0 0 1 8 .8zM6.8 4.4a1.2 1.2 0 0 1 2.4 0v2.4h2.4a1.2 1.2 0 0 1 0 2.4H8a1.2 1.2 0 0 1-1.2-1.2z'],
  pomo: [
    'M8 3a6.5 6.5 0 1 1 0 13A6.5 6.5 0 0 1 8 3zM8 5.4v4.1h4.1A4.1 4.1 0 0 0 8 5.4z',
    'M5.6 .4h4.8a.9.9 0 0 1 0 1.8H5.6a.9.9 0 0 1 0-1.8z',
  ],
  todo: ['M4.4 1h7.2A3.4 3.4 0 0 1 15 4.4v7.2a3.4 3.4 0 0 1-3.4 3.4H4.4A3.4 3.4 0 0 1 1 11.600V4.4A3.4 3.4 0 0 1 4.400 1zM3.400 8.300l3.700 3.7 5.600-5.600-1.800-1.8-3.800 3.8-1.900-1.900z'],
  calendar: [
    'M3.8 2.2h8.4A2.8 2.8 0 0 1 15 5v1.2H1V5a2.8 2.8 0 0 1 2.8-2.8z',
    'M1 7.6h14v4.800a2.8 2.800 0 0 1-2.8 2.8H3.8A2.8 2.8 0 0 1 1 12.4zM8.4 9.4v3.6H12V9.4z',
    'M3.6 .6h2.2v2.4H3.6zM10.2 .6h2.2v2.4h-2.2z',
  ],
  habit: ['M8.700 .5c.5 3 5.300 4.6 5.300 9.400 0 3.3-2.600 5.6-6 5.600s-6-2.3-6-5.5c0-2.100 1-3.700 2.500-5 .1 1.400.700 2.300 1.600 2.800C5.700 4.800 6.700 2.100 8.700 .5zM8 8.100c-.800 1.7-2.500 2.6-2.500 4.200 0 1.4 1.100 2.3 2.500 2.3s2.500-.9 2.500-2.300c0-1.500-1.200-2.800-2.500-4.200z'],
  terminal: ['M3.500 1.500h9A3 3 0 0 1 15.500 4.500v7a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3zM2.900 5.900L5 8 2.900 10.100l1.700 1.7L8.400 8 4.600 4.200zM8.600 9.800v2.200h4.600V9.800z'],
  analytics: [
    'M1.9 7.4h1.700a1.4 1.400 0 0 1 1.4 1.4v5.3a1.4 1.400 0 0 1-1.4 1.4H1.9A1.4 1.400 0 0 1 .5 14.1V8.8a1.4 1.400 0 0 1 1.4-1.4z',
    'M7.1 .5h1.800a1.4 1.400 0 0 1 1.4 1.4v12.2a1.4 1.400 0 0 1-1.4 1.4H7.1a1.4 1.400 0 0 1-1.4-1.4V1.9A1.4 1.400 0 0 1 7.1 .5z',
    'M12.4 4.200h1.700a1.4 1.400 0 0 1 1.4 1.4v8.5a1.4 1.400 0 0 1-1.4 1.400h-1.700a1.4 1.400 0 0 1-1.4-1.400V5.600a1.4 1.400 0 0 1 1.4-1.4z',
  ],
  health: ['M8 15.200C3.300 12.100 .5 9.100 .5 5.800.5 3.300 2.400 1.400 4.800 1.400c1.400 0 2.500.7 3.200 1.800.7-1.100 1.800-1.800 3.200-1.800 2.400 0 4.300 1.900 4.300 4.400 0 3.300-2.800 6.300-7.5 9.400zM2.600 6.800v2.100h3.2l.5-1 2.300 4.800 2.100-3.700h2.700V6.800H9.500l-.7 1.300-2.4-4.9-1.8 3.6z'],
};

export function WindowIcon({ kind, state, testId }: {
  kind: WindowIconKind;
  /** Only where the header carries state; it changes the colour (and the Timer's cut-out). */
  state?: 'running' | 'paused' | 'break' | 'away' | 'busy' | 'ready' | 'ended' | undefined;
  testId?: string;
}) {
  // A held Timer shows pause bars instead of the running wedge, so the state reads without colour too.
  const paths = kind === 'pomo' && (state === 'paused' || state === 'break')
    ? ['M8 3a6.5 6.5 0 1 1 0 13A6.5 6.5 0 0 1 8 3zM4.9 6.4v6.2h2.3V6.400zM8.8 6.4v6.2h2.3V6.400z', WINDOW_ICON_PATHS.pomo[1]]
    : WINDOW_ICON_PATHS[kind];
  return (
    <svg className="kw-icon" viewBox="0 0 16 16" aria-hidden data-icon={kind} data-state={state} data-testid={testId}>
      {paths.map((d) => <path key={d} d={d} fillRule="evenodd" />)}
    </svg>
  );
}
