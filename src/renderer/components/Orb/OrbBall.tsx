// The assistant's bubble (Decision 82): the round orb as before, with no glow,
// halo or glossy shine. A softly shaded sphere in the theme's accent with its
// slow inner swirl; the state reads from the swirl's speed, its colour and the
// thin rings.
//
//   idle      the swirl turns slowly; the bubble floats (unless open or moving)
//   thinking  the swirl turns fast
//   speaking  thin rings spread out from it
//   running   violet, with one ring (a command is running)
//
// assistant.css stops every animation under reduced motion.

import { useId } from 'react';

export type OrbLook = 'idle' | 'open' | 'thinking' | 'speaking' | 'running';

/** The accent, darker: the sphere's shaded side. */
const DEEP = 'color-mix(in srgb, var(--acid) 62%, #000000)';

function Sphere({ size, running, id }: { size: number; running: boolean; id: string }) {
  return (
    <svg viewBox="12 12 56 56" width={size} height={size} aria-hidden style={{ display: 'block' }}>
      <defs>
        {/* Soft shading only: lit side a little lighter, far side a little darker. No white highlight. */}
        <radialGradient id={id} cx="38%" cy="36%" r="72%">
          <stop offset="0%" style={{ stopColor: running ? '#b9a6f2' : 'color-mix(in srgb, var(--acid) 86%, #ffffff)' }} />
          <stop offset="55%" style={{ stopColor: running ? '#8c72d6' : 'var(--acid)' }} />
          <stop offset="100%" style={{ stopColor: running ? '#4d3a86' : DEEP }} />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r="26" fill={`url(#${id})`} />
    </svg>
  );
}

export function OrbBall({ look, size }: { look: OrbLook; size: number }) {
  const id = `orb-sphere-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const running = look === 'running';
  return (
    <span className="orb-ball" data-look={look} style={{ width: size, height: size }}>
      <Sphere size={size} running={running} id={id} />
      {/* The inner swirl: two soft bands turning as their own layer (canvas-smoothness F8). */}
      <span className="orb-ball__swirl" aria-hidden>
        <svg viewBox="12 12 56 56" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="36" rx="20" ry="6" style={{ fill: running ? '#cbbcff' : 'color-mix(in srgb, var(--acid) 70%, #ffffff)' }} opacity="0.32" />
          <ellipse cx="40" cy="45" rx="16" ry="4.5" style={{ fill: running ? '#3b2c6a' : DEEP }} opacity="0.35" />
        </svg>
      </span>
      {(look === 'speaking' || running) && (
        <span className="orb-ball__rings" aria-hidden>
          <span /><span /><span />
        </span>
      )}
    </span>
  );
}

/** The panel header's mark: the same sphere, small and still. */
export function OrbDot({ size = 16 }: { size?: number }) {
  const id = `orb-dot-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return <Sphere size={size} running={false} id={id} />;
}
