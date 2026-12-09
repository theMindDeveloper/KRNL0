// A seven-segment display for the Timer (owner, 2026-12-09: "this clock is
// ugly … maybe a digital clock look would be better"). Each digit is drawn
// from its seven segments, the unlit ones faintly behind it like a real
// display, slanted a little. Sized in em, so it follows the Timer's font size
// (the face fits its window the same way as the typed figures). Colours:
// --k-seg-on (lit) and --k-seg-off (unlit), set by the theme.

/** Which segments light for each figure: a top, b top right, c bottom right,
 *  d bottom, e bottom left, f top left, g middle. */
export const SEGMENTS: Readonly<Record<string, string>> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
  '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
};

const T = 12; // segment thickness (chunky, like a real display: readable from across the room)
const G = 1.4; // gap between segments
const H = (y: number): string => {
  const x1 = 7 + G, x2 = 53 - G, h = T / 2;
  return `${x1},${y} ${x1 + h},${y - h} ${x2 - h},${y - h} ${x2},${y} ${x2 - h},${y + h} ${x1 + h},${y + h}`;
};
const V = (x: number, y1: number, y2: number): string => {
  const a = y1 + G, b = y2 - G, h = T / 2;
  return `${x},${a} ${x + h},${a + h} ${x + h},${b - h} ${x},${b} ${x - h},${b - h} ${x - h},${a + h}`;
};
const SHAPES: ReadonlyArray<[string, string]> = [
  ['a', H(7)], ['b', V(53, 7, 50)], ['c', V(53, 50, 93)], ['d', H(93)],
  ['e', V(7, 50, 93)], ['f', V(7, 7, 50)], ['g', H(50)],
];

function Digit({ ch }: { ch: string }): JSX.Element {
  const on = SEGMENTS[ch] ?? '';
  return (
    <svg viewBox="-4 0 68 100" style={{ height: '0.92em', width: 'auto', overflow: 'visible', display: 'block' }} aria-hidden="true" data-seg-digit={ch}>
      <g transform="skewX(-5) translate(5 0)">
        {SHAPES.map(([id, pts]) => (
          <polygon key={id} points={pts} data-on={on.includes(id) ? 'true' : undefined} fill={on.includes(id) ? 'var(--k-seg-on, var(--ink))' : 'var(--k-seg-off, color-mix(in srgb, var(--ink) 6%, transparent))'} />
        ))}
      </g>
    </svg>
  );
}

function Colon(): JSX.Element {
  return (
    <svg viewBox="0 0 20 100" style={{ height: '0.92em', width: 'auto', display: 'block' }} aria-hidden="true" data-testid="pomo-colon">
      <g transform="skewX(-5) translate(5 0)">
        <rect x="4" y="29" width="12" height="12" fill="var(--k-seg-on, var(--ink))" />
        <rect x="4" y="61" width="12" height="12" fill="var(--k-seg-on, var(--ink))" />
      </g>
    </svg>
  );
}

/** "12:34" or "1:02:34" drawn as segments; the text stays readable to screen readers and tests. */
export function SegmentTime({ text }: { text: string; blink?: boolean }): JSX.Element {
  return (
    <span data-testid="pomo-segments" role="img" aria-label={text} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.06em' }}>
      {[...text].map((ch, i) => (ch === ':' ? <Colon key={i} /> : <Digit key={i} ch={ch} />))}
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>{text}</span>
    </span>
  );
}
