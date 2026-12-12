// The Fitbit Air's head (health-biometrics F36, F56): Blender renders of the real watch,
// one with its light off and one per light colour, rendered with the light as the
// small status dot it really is (`.design/health/blender/fitbit_air.py`, AIR_LED). The lit
// render of the current state sits over the unlit one and fades in, so the light glows
// the way the real one does and the body never changes between states.
//
// What the light says, first match wins (F56):
//   error   red, held until the next good sync or until the error is seen
//   sync    a soft blink, about 1 s on and 1 s off (steady and dim with reduced motion)
//   saved   green for about 3 s after a good sync
//   normal  your effort colour in a session; off otherwise ('dim' shows no light)

import off from '../../../assets/health/head/head-off.webp';
import calm from '../../../assets/health/head/head-calm.webp';
import steady from '../../../assets/health/head/head-steady.webp';
import high from '../../../assets/health/head/head-high.webp';
import vhigh from '../../../assets/health/head/head-vhigh.webp';
import error from '../../../assets/health/head/head-error.webp';
import saved from '../../../assets/health/head/head-saved.webp';
import sync from '../../../assets/health/head/head-sync.webp';
import { warmRenders } from './airRenders';

export type AirLight = 'off' | 'dim' | 'calm' | 'steady' | 'high' | 'vhigh';
export type AirStatus = 'error' | 'sync' | 'saved' | null;
/** The light for an effort 0-100. */
export const lightOf = (load: number | null): AirLight => (load === null ? 'off' : load < 25 ? 'calm' : load < 50 ? 'steady' : load < 75 ? 'high' : 'vhigh');

const LIT = { calm, steady, high, vhigh, error, saved, sync } as const;
type Lit = keyof typeof LIT;
const LIT_KEYS = Object.keys(LIT) as Lit[];

// Ready before the Now view first shows the watch (airRenders.ts).
warmRenders([off, ...LIT_KEYS.map((k) => LIT[k])]);

export function AirHead({ light, status = null, breathe = false, className, label }: { light: AirLight; status?: AirStatus; breathe?: boolean; className?: string; label: string }): JSX.Element {
  const shown = status ?? light;
  return (
    <span className={`hw-head-air${className ? ` ${className}` : ''}`} data-light={shown} data-breathe={breathe ? '' : undefined} role="img" aria-label={label}>
      <img src={off} alt="" draggable={false} decoding="sync" />
      {LIT_KEYS.map((k) => <img key={k} src={LIT[k]} alt="" draggable={false} decoding="sync" className="hw-lit" data-on={k === shown ? '' : undefined} />)}
    </span>
  );
}
