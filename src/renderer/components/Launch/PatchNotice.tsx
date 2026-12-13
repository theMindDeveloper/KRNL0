// "Updated to 0.11.1 · fixes and polish" (launch-experience.md F8, Update
// states 01). After a patch release there is no dialog: this small notice
// fades after 5 s and stays while the pointer is on it. Drawn in the day
// moments' family: a round piece of dawn sky (DayMoments/cards.tsx SkyNotice).

import { useEffect, useRef, useState } from 'react';
import { Z } from '../ui/layers';
import { useLaunchStore } from '../../launch/launchStore';
import { RELEASES_URL } from '../../../shared/update';
import { SkyNotice } from '../DayMoments/cards';

const SHOW_MS = 5000;

export function PatchNotice() {
  const version = useLaunchStore((s) => s.patchVersion);
  const [hover, setHover] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const close = (): void => useLaunchStore.setState({ patchVersion: null });

  useEffect(() => {
    if (!version || hover) return;
    timer.current = setTimeout(close, SHOW_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [version, hover]);

  if (!version) return null;
  return (
    <SkyNotice
      sky="dawn"
      testId="patch-notice"
      title={`Updated to ${version}`}
      sub="Fixes and polish."
      style={{ zIndex: Z.notice }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClose={close}
      actions={(
        <button type="button" className="ln-btn ln-btn--sm ln-btn--line" onClick={() => { void window.krnl?.appOpenExternal?.(`${RELEASES_URL}/tag/v${version}`); close(); }}>
          What changed
        </button>
      )}
    />
  );
}
