// The radio window's preload (live heart rate, 0.21.1): the least the hidden
// Bluetooth page needs, one way to report what the watch sends. Nothing else of
// the app is exposed there. The app's window has its own preload (preload.ts).

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('krnlRadio', {
  report: (msg: unknown): void => { ipcRenderer.send('health:liveReport', msg); },
});
