// The radio window's page (radio.html): installs the Web Bluetooth radio and
// sends what it hears to the main process (health:liveReport, through the
// radio window's own small preload, src/main/radioPreload.ts). The main process
// drives it with `window.__krnlLiveHr` (executeJavaScript with a user gesture).
// The title ending in "ready" tells the main process the radio is installed.

import { makeWebBluetoothRadio } from './webBluetoothRadio';

declare global {
  interface Window { krnlRadio?: { report(msg: unknown): void } }
}

const bridge = window.krnlRadio;
if (bridge) {
  window.__krnlLiveHr = makeWebBluetoothRadio((m) => bridge.report(m));
  document.title = 'KRNL0 Bluetooth ready';
}
