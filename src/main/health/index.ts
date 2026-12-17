// Electron glue for Google Health (Decision 76): the service with the OS
// keychain and the system browser. Everything else goes through
// `krnl health …` (sys:run), the CLI's own path (hard rule 8).

import { app, ipcMain, safeStorage, shell } from 'electron';
import { getMainWindow } from '../mainWindow';
import { statSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { isConfirmCommand } from '../../shared/health/port';
import { homedir } from 'os';
import { answerSleep } from '../../shared/health/sleepSpans';
import { findClientFile, healthWindowData, refreshSummaries } from './report';
import { localYMD } from '../../shared/ymd';
import type { HealthWindowData, LiveSpanInput } from '../../shared/health/window';

const windowCache = new Map<string, { at: number; data: HealthWindowData }>();
/** The running timer from the renderer, checked. */
function liveOf(v: unknown): LiveSpanInput | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o['start'] !== 'number' || !Number.isFinite(o['start'])) return null;
  return { start: o['start'], label: typeof o['label'] === 'string' ? o['label'].slice(0, 200) : '', tag: typeof o['tag'] === 'string' ? o['tag'] : null, taskId: typeof o['taskId'] === 'string' ? o['taskId'] : null };
}
/** When the board (its sessions) or the stored health data last changed: a CLI demo, forget or consent change shows at once. */
function stampOf(boardPath: string): string {
  const dir = healthDirOf(boardPath);
  // F80: the time log too (a span logged by hand shows at once), this month's file and its folder
  const tl = join(dirname(boardPath), 'timelog');
  return [boardPath, join(dir, 'state.json'), join(dir, 'daily.json'), join(dir, 'minutes'), join(dir, 'demo-spans.json'), tl, join(tl, `${localYMD(new Date()).slice(0, 7)}.jsonl`)]
    .map((f) => { try { return Math.round(statSync(f).mtimeMs); } catch { return 0; } }).join('.');
}
import { HealthService } from './service';
import { AutoSync, type AutoSyncReason } from './autoSync';
import { setHealth } from './registry';
import { HealthStore, healthDirOf } from './store';
import { LiveHr } from './liveHr';
import { FakeRadio } from './fakeRadio';
import { BleRadio, reportOf } from './bleRadio';
import { RadioWindow } from './radioWindow';
import { liveStatusLine, type LiveDevice, type LiveView } from '../../shared/health/liveHr';
import type { HealthResult, LiveOp } from '../../shared/health/port';
import { healthServerLink } from '../sync/index';

export { getHealth } from './registry';

let service: HealthService | null = null;

/** study-coach F31: the coach's session summaries follow new health data (a while after it, once). */
let summariesTimer: ReturnType<typeof setTimeout> | null = null;
function summariesSoon(boardPath: () => string, ms = 30_000): void {
  if (summariesTimer) clearTimeout(summariesTimer);
  summariesTimer = setTimeout(() => { summariesTimer = null; try { refreshSummaries(boardPath()); } catch { /* the coach does without */ } }, ms);
}

/** The running session's effort as Health last scored it (study-coach F31): the coach's liveEffort. */
let lastLiveEffort: { load: number; at: number } | null = null;
export function liveEffortNow(now = Date.now()): { load: number; ageMin: number } | null {
  return lastLiveEffort ? { load: lastLiveEffort.load, ageMin: Math.max(0, Math.round((now - lastLiveEffort.at) / 60_000)) } : null;
}

/** F82: what an assistant asked the user to confirm, by id; each lasts 10 minutes and runs once. */
const confirms = new Map<string, { argv: string[]; what: string; at: number }>();
const CONFIRM_MS = 10 * 60_000;

/** Decision 77: what to do when health or coach data arrives from another device (set by initHealth). */
let onDataArrived: (() => void) | null = null;

/** Decision 77 F7: data from another device landed in the files: the window and the coach's summaries follow. */
export function healthDataArrived(): void {
  onDataArrived?.();
}

export function initHealth(deps: {
  boardPath: () => string;
  runSys?: (argv: string[]) => Promise<{ ok: boolean; message: string }>;
  /** Live heart rate's hidden Bluetooth window: its page and preload (0.21.1). */
  radioWindow?: { url: () => string; preload: string };
}): HealthService {
  if (service) return service;
  onDataArrived = () => {
    windowCache.clear();
    summariesSoon(deps.boardPath);
    const w = getMainWindow();
    if (w && !w.isDestroyed()) w.webContents.send('health:changed');
  };
  service = new HealthService({
    boardPath: deps.boardPath,
    // Decision 77 phase C: the connected KRNL0 server's Google Health sync
    server: () => healthServerLink(),
    userDataDir: app.getPath('userData'),
    secrets: {
      available: () => safeStorage.isEncryptionAvailable(),
      seal: (text) => safeStorage.encryptString(text).toString('base64'),
      open: (sealed) => safeStorage.decryptString(Buffer.from(sealed, 'base64')),
    },
    // Development only: KRNL0_OAUTH_URL_FILE hands the sign-in page to another browser.
    openBrowser: async (url) => {
      const to = !app.isPackaged ? process.env['KRNL0_OAUTH_URL_FILE'] : undefined;
      if (to) { writeFileSync(to, url); return; }
      await shell.openExternal(url);
    },
    log: (m) => console.log(m),
    // F17: the window shows the one-time question (its design comes with the Health window).
    askConsent: () => {
      const w = getMainWindow();
      if (w && !w.isDestroyed()) w.webContents.send('health:assistantConsentRequested');
    },
    // F82: the window asks the user before an assistant's forget, demo, disconnect or coach reset runs
    askConfirm: (argv, what) => {
      const w = getMainWindow();
      if (!w || w.isDestroyed() || !isConfirmCommand(argv)) return;
      for (const [k, c] of confirms) if (Date.now() - c.at > CONFIRM_MS || c.argv.join(' ') === argv.join(' ')) confirms.delete(k);
      const id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      confirms.set(id, { argv: [...argv], what, at: Date.now() });
      w.webContents.send('health:confirmRequested', { id, what });
    },
    onChanged: () => {
      windowCache.clear();
      liveRef?.refreshSettings();
      summariesSoon(deps.boardPath);
      const w = getMainWindow();
      if (w && !w.isDestroyed()) w.webContents.send('health:changed');
    },
    onSyncState: (st) => {
      const w = getMainWindow();
      if (w && !w.isDestroyed()) w.webContents.send('health:syncState', st);
    },
    // F86: an AI tool's setup steps, shown live in the Health window
    onSetupLog: (entries) => send('health:setupLog', entries),
  });
  const svc = service;
  summariesSoon(deps.boardPath, 45_000); // once at start: the coach has effort without the window
  ipcMain.handle('health:assistantConsent', (_e, allowed: unknown) => { svc.setAssistantConsent(allowed === true); return true; });
  // F82: the user's answer to an assistant's request; the command runs as the user's own, once
  ipcMain.handle('health:confirm', async (_e, id: unknown, yes: unknown) => {
    const c = typeof id === 'string' ? confirms.get(id) : undefined;
    if (typeof id === 'string') confirms.delete(id);
    if (!c || yes !== true) return { ok: true, message: '' };
    if (Date.now() - c.at > CONFIRM_MS) return { ok: false, message: 'That request is more than 10 minutes old. Ask the assistant again if you still want it.' };
    if (!deps.runSys || !isConfirmCommand(c.argv)) return { ok: false, message: 'Could not run it.' };
    return deps.runSys(c.argv);
  });
  // The Health window (health-biometrics F18-F27). Reads come from the files; actions go through the service.
  // Scoring weeks of minutes is heavy and blocks this process, so a result is
  // kept until new data arrives (onChanged) or five minutes pass (today moves on).
  ipcMain.handle('health:data', (_e, date: unknown, rangeDays: unknown, liveIn: unknown) => {
    const d = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localYMD(new Date());
    const r = [14, 30, 90].includes(Number(rangeDays)) ? Number(rangeDays) : 30;
    const live = liveOf(liveIn);
    // (F71: the 5-minute sync while a session runs lives in AutoSync now, window open or not)
    const key = `${deps.boardPath()}|${d}|${r}|${stampOf(deps.boardPath())}|${live ? `${live.start}|${Math.floor(Date.now() / 60_000)}` : ''}`;
    const hit = windowCache.get(key);
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit.data;
    const data = healthWindowData(deps.boardPath(), { date: d, rangeDays: r, live });
    if (windowCache.size > 24) windowCache.clear();
    windowCache.set(key, { at: Date.now(), data });
    // study-coach F31 (audit): the coach reads effort from these, never computing it itself
    const lv = data.meaning.live;
    if (live && lv && lv.now !== null) lastLiveEffort = { load: lv.now, at: Date.now() - (lv.dataAgeMin ?? 0) * 60_000 };
    else if (!live) lastLiveEffort = null;
    return data;
  });
  // F88: the nights and naps the Calendar draws (a light read: no scoring).
  ipcMain.handle('health:sleep', (_e, from: unknown, to: unknown) => answerSleep(() => new HealthStore(healthDirOf(deps.boardPath())).readDaily().days, from, to));
  ipcMain.handle('health:setupLog', () => svc.setupLogRead());
  ipcMain.handle('health:connect', (_e, mode: unknown) => svc.connect(mode === 'own' ? 'own' : 'shared'));
  ipcMain.handle('health:sync', () => svc.sync());
  ipcMain.handle('health:syncState', () => svc.lastSyncState());
  ipcMain.handle('health:disconnect', () => svc.disconnect());
  ipcMain.handle('health:clients', () => svc.clients());
  // The guided setup watches Downloads for a key newer than the step (sinceMs); without it, the newest key.
  ipcMain.handle('health:findClient', async (_e, sinceMs: unknown) => {
    const f = findClientFile(join(homedir(), 'Downloads'), typeof sinceMs === 'number' && Number.isFinite(sinceMs) ? sinceMs : 0);
    if (!f) return { ok: false, message: 'No key file in Downloads yet.' };
    return svc.useOwnClient(f);
  });
  // Only Google Cloud console pages (the own-project steps) open from here.
  ipcMain.handle('health:openConsole', (_e, url: unknown) => {
    if (typeof url === 'string' && /^https:\/\/console\.cloud\.google\.com\//.test(url)) void shell.openExternal(url);
  });
  // F57: syncs after what you do (a session starting or ending, coming back to KRNL0, opening Health)
  const auto = new AutoSync({
    now: () => Date.now(),
    // health-server-sync F22: while the server syncs Google (and did lately), the session syncs are its
    canSync: () => { const st = new HealthStore(healthDirOf(deps.boardPath())).readState(); return st.connected && !st.demo && !svc.serverHandlesNow(); },
    lastStart: () => svc.lastSyncState()?.since ?? null,
    lastDone: () => { const at = new HealthStore(healthDirOf(deps.boardPath())).readState().lastSyncAt; return at ? Date.parse(at) : null; },
    run: (reason) => { void svc.sync().then((r) => { if (!r.ok) console.log(`[health] ${reason} sync: ${r.message}`); }).catch(() => undefined); },
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  });
  ipcMain.handle('health:trigger', (_e, reason: unknown) => {
    const ok: AutoSyncReason[] = ['start', 'end', 'open'];
    return typeof reason === 'string' && (ok as string[]).includes(reason) ? auto.trigger(reason as AutoSyncReason) : 'ignored';
  });
  app.on('browser-window-focus', () => { auto.trigger('focus'); });
  // F23: the server hears when a session starts and ends (it then syncs every 5 minutes)
  initLiveHr(svc, deps.boardPath, (running) => { auto.setRunning(running); void svc.serverHint(running); }, deps.radioWindow);
  ipcMain.handle('health:server', (_e, op: unknown) => svc.server(op === 'on' || op === 'off' ? op : 'status'));
  // F23: a long session keeps its hint alive on the server
  setInterval(() => { void svc.renewServerHint(); }, 5 * 60_000);
  setHealth(service);
  service.start();
  return service;
}

// ── F63-F69: live heart rate over Bluetooth while a session runs ─────────────

function send(channel: string, payload: unknown): void {
  const w = getMainWindow();
  // a window closing or reloading may have no frame to send to: nothing to tell it then
  try { if (w && !w.isDestroyed() && !w.webContents.isDestroyed()) w.webContents.send(channel, payload); } catch { /* frame gone */ }
}

function deviceOf(v: unknown): LiveDevice | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return typeof o['id'] === 'string' && o['id'] && typeof o['name'] === 'string' ? { id: o['id'].slice(0, 80), name: o['name'].slice(0, 80) } : null;
}

/** The live controller, so a change to the health files refreshes its cached settings (F83). */
let liveRef: LiveHr | null = null;

function initLiveHr(svc: HealthService, boardPath: () => string, onSession: (running: boolean) => void, radioPage?: { url: () => string; preload: string }): void {
  // Development only: KRNL0_FAKE_HR=1 (or =drop) reads a made-up heart rate instead of Bluetooth.
  const fakeFlag = !app.isPackaged ? process.env['KRNL0_FAKE_HR'] : undefined;
  const live = new LiveHr({
    store: () => new HealthStore(healthDirOf(boardPath())),
    now: () => Date.now(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    emit: (view: LiveView) => send('health:live', view),
    stored: () => windowCache.clear(),
    log: (m) => console.log(m),
  });
  liveRef = live;
  // 0.21.1: Web Bluetooth runs in its own hidden window, so a stuck Chromium Bluetooth can be freed without a restart
  const radioWin = radioPage ? new RadioWindow({ ...radioPage, log: (m) => console.log(m) }) : null;
  const ble = new BleRadio(live, radioWin ?? (() => null), (m) => console.log(m));
  live.setRadio(fakeFlag ? new FakeRadio(live, { drop: fakeFlag === 'drop' }) : ble);
  live.onFound((list) => send('health:liveFound', list));
  live.onReading((smp) => send('health:liveSample', smp));

  ipcMain.on('health:liveReport', (e, msg: unknown) => {
    // only the radio window reports (an older one, already thrown away, cannot)
    if (fakeFlag || !radioWin?.owns(e.sender)) return;
    const r = reportOf(msg);
    if (r) ble.report(r);
  });
  // the window reports whether the timer runs: live heart rate and the 5-minute session sync (F71) follow it
  ipcMain.on('health:liveSession', (_e, running: unknown) => { live.setSession(running === true); onSession(running === true); });
  ipcMain.handle('health:live', (_e, op: unknown, arg: unknown) => {
    switch (op) {
      case 'samples': return live.sessionSamples();
      case 'found': return live.foundDevices();
      case 'on': return live.setOn(true);
      case 'off': return live.setOn(false);
      case 'scan': live.scan(); return live.view();
      case 'choose': { const d = deviceOf(arg); if (d) live.choose(d); return live.view(); }
      case 'endTest': live.endTest(); return live.view();
      default: return live.view();
    }
  });

  // krnl health live (rule 8), through the running app
  svc.live = async (op: LiveOp, arg?: string): Promise<HealthResult> => {
    // only status gives a reading (it is the F17 read); switching and picking answer without one
    const noReading = (): LiveView => ({ ...live.view(), bpm: null, at: null });
    if (op === 'on' || op === 'off') { const r = live.setOn(op === 'on'); return r.ok ? { ok: true, message: r.message, data: noReading() } : { ok: false, message: r.message }; }
    if (op === 'pick') return pickByName(live, arg);
    const v = live.view();
    return { ok: true, message: liveStatusLine(v, Date.now()), data: v };
  };
}

/** `krnl health live pick [NAME]`: find a watch sharing heart rate whose name holds NAME, test it, remember it. */
async function pickByName(live: LiveHr, name = 'fitbit'): Promise<HealthResult> {
  const want = name.toLowerCase();
  live.scan();
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let found: LiveDevice | null = null;
  for (let i = 0; i < 50 && !found; i++) { await wait(500); found = live.foundDevices().find((d) => d.name.toLowerCase().includes(want)) ?? null; }
  if (found) await wait(3000); // F83: a second watch with the same name may still appear
  const same = found ? live.foundDevices().filter((d) => d.name === found!.name) : [];
  if (same.length > 1) {
    live.endTest();
    return { ok: false, message: `${same.length} watches named "${found!.name}" are sharing heart rate nearby, so KRNL0 cannot tell which is yours. Pick it in the Health window: device card → Change watch.` };
  }
  if (!found) {
    live.endTest();
    const seen = live.foundDevices().map((d) => d.name).join(', ');
    return { ok: false, message: `No watch sharing heart rate whose name holds "${name}" was found${seen ? ` (found: ${seen})` : ''}. On the phone: Google Health → Connections → your watch → Share heart rate, with Always visible on.` };
  }
  live.choose(found);
  for (let i = 0; i < 40; i++) {
    await wait(500);
    const v = live.view();
    // F83: the reading must come from the chosen watch after the choice (choose clears the old one)
    if (v.device?.id === found.id && v.bpm !== null) { live.endTest(); return { ok: true, message: `Picked ${found.name}; it sent a reading. Live heart rate is on: it connects when a session starts.`, data: { ...live.view(), bpm: null, at: null } }; }
  }
  live.endTest();
  return { ok: false, message: `Found ${found.name} but no heart rate came. If Windows asks to pair, allow it, or pair the watch once in Windows Settings → Bluetooth & devices, then try again.` };
}
