// Film grain for the day-moment pictures (scenes.tsx, arts.tsx).

const W = 420;
const H = 232;

/** Film grain over the picture, faded out at the bottom so the picture meets the card's plain ground without a seam. */
export function GrainDef({ id, w = W, h = H }: { id: string; w?: number; h?: number }) {
  return (
    <>
      <filter id={id} x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch" />
        <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .09 0" />
      </filter>
      <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" />
        <stop offset=".72" stopColor="#fff" />
        <stop offset="1" stopColor="#000" />
      </linearGradient>
      <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width={w} height={h}>
        <rect width={w} height={h} fill={`url(#${id}f)`} />
      </mask>
    </>
  );
}
export const GrainRect = ({ id, w = W, h = H }: { id: string; w?: number; h?: number }) =>
  <rect width={w} height={h} filter={`url(#${id})`} mask={`url(#${id}m)`} opacity=".9" pointerEvents="none" />;

