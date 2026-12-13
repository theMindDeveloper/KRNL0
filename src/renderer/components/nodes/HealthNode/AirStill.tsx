// The Fitbit Air (health-biometrics F27): one Cycles render of the Blender
// model (.design/health/blender/fitbit_air.py). It comes a little closer once
// when it appears (owner, 2026-12-11: no turning, just a zoom), done by the
// compositor alone; still under reduced motion.

import airUrl from '../../../assets/health/fitbit-air.webp';
import { warmRenders } from './airRenders';

// Ready before settings or the setup first shows it (airRenders.ts).
warmRenders([airUrl]);

export function AirStill({ className }: { className?: string }): JSX.Element {
  return (
    <div className={`hw-air${className ? ` ${className}` : ''}`}>
      <img src={airUrl} alt="Fitbit Air in its Performance Loop band" draggable={false} decoding="sync" />
    </div>
  );
}
