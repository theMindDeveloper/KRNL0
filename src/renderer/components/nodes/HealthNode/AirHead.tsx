// The Fitbit Air's head (health-biometrics F36, F56): one Blender render with
// its light off, and the status light drawn on top as a small LED in the
// render's own light slot, so it can show any state at any size.
//
// What the light says, first match wins (F56):
//   error   red, held until the next good sync or until the error is seen
//   sync    a soft blink, about 1 s on and 1 s off (steady and dim with reduced motion)
//   saved   green for about 3 s after a good sync
//   normal  your effort colour in a session; dim when the data is fresh; off otherwise

import off from '../../../assets/health/head/head-off.webp';

export type AirLight = 'off' | 'dim' | 'calm' | 'steady' | 'high' | 'vhigh';
export type AirStatus = 'error' | 'sync' | 'saved' | null;
/** The light for an effort 0-100. */
export const lightOf = (load: number | null): AirLight => (load === null ? 'off' : load < 25 ? 'calm' : load < 50 ? 'steady' : load < 75 ? 'high' : 'vhigh');

export function AirHead({ light, status = null, breathe = false, className, label }: { light: AirLight; status?: AirStatus; breathe?: boolean; className?: string; label: string }): JSX.Element {
  const shown = status ?? light;
  return (
    <span className={`hw-head-air${className ? ` ${className}` : ''}`} data-light={shown} data-breathe={breathe ? '' : undefined} role="img" aria-label={label}>
      <img src={off} alt="" draggable={false} />
      <i className="hw-led" aria-hidden />
    </span>
  );
}
