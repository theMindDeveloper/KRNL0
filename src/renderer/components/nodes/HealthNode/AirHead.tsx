// The Fitbit Air's head (health-biometrics F36): a Blender render in five
// states (light off, teal, lime, amber, coral). Its status light shows what
// the window reports: your effort now, or that the data is fresh. Only
// opacity changes between states, so it costs nothing to switch.

import off from '../../../assets/health/head/head-off.webp';
import calm from '../../../assets/health/head/head-calm.webp';
import steady from '../../../assets/health/head/head-steady.webp';
import high from '../../../assets/health/head/head-high.webp';
import vhigh from '../../../assets/health/head/head-vhigh.webp';

export type AirLight = 'off' | 'calm' | 'steady' | 'high' | 'vhigh';
const LIT: Array<[Exclude<AirLight, 'off'>, string]> = [['calm', calm], ['steady', steady], ['high', high], ['vhigh', vhigh]];
/** The light for an effort 0-100. */
export const lightOf = (load: number | null): AirLight => (load === null ? 'off' : load < 25 ? 'calm' : load < 50 ? 'steady' : load < 75 ? 'high' : 'vhigh');

export function AirHead({ light, breathe = false, className, label }: { light: AirLight; breathe?: boolean; className?: string; label: string }): JSX.Element {
  return (
    <span className={`hw-head-air${className ? ` ${className}` : ''}`} data-light={light} data-breathe={breathe ? '' : undefined} role="img" aria-label={label}>
      <span className="hw-halo" />
      <img src={off} alt="" draggable={false} />
      {LIT.map(([k, src]) => <img key={k} className="hw-lit" data-l={k} src={src} alt="" draggable={false} />)}
    </span>
  );
}
