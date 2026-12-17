import { contextBridge, ipcRenderer, webUtils } from 'electron'

contextBridge.exposeInMainWorld('krnl', {
  // Board persistence
  boardLoad: () => ipcRenderer.invoke('board:load'),
  boardSave: (data: unknown) => ipcRenderer.invoke('board:save', data),
  boardReset: () => ipcRenderer.invoke('board:reset'),
  boardRecovered: () => ipcRenderer.invoke('board:recovered'),
  boardSaveViewport: (viewport: { x: number; y: number; zoom: number }) =>
    ipcRenderer.invoke('board:saveViewport', viewport),

  // Terminal
  ptyCreate: (cols: number, rows: number, shell?: string) =>
    ipcRenderer.invoke('pty:create', cols, rows, shell),
  ptyWrite: (sessionId: string, data: string) =>
    ipcRenderer.invoke('pty:write', sessionId, data),
  ptyResize: (sessionId: string, cols: number, rows: number) =>
    ipcRenderer.invoke('pty:resize', sessionId, cols, rows),
  ptyKill: (sessionId: string) =>
    ipcRenderer.invoke('pty:kill', sessionId),
  onPtyData: (sessionId: string, callback: (data: string) => void) => {
    const channel = `pty:data:${sessionId}`
    ipcRenderer.on(channel, (_event, data: string) => callback(data))
    return () => ipcRenderer.removeAllListeners(channel)
  },
  onPtyExit: (sessionId: string, callback: () => void) => {
    const channel = `pty:exit:${sessionId}`
    ipcRenderer.on(channel, () => callback())
    return () => ipcRenderer.removeAllListeners(channel)
  },

  // Asset persistence (Decision 21). Bytes are sent as Uint8Array which
  // Electron structured-clones across the IPC bridge without base64.
  assetWrite: (ext: string, bytes: Uint8Array) =>
    ipcRenderer.invoke('asset:write', { ext, bytes }),
  // Dropped files: their on-disk path (Electron webUtils) and a fast import
  // that copies the file in main — no bytes over IPC.
  assetPathOf: (file: File) => {
    try { return webUtils.getPathForFile(file) || null } catch { return null }
  },
  assetImportPath: (path: string) =>
    ipcRenderer.invoke('asset:importPath', { path }),
  assetRead: (assetId: string) =>
    ipcRenderer.invoke('asset:read', { assetId }),
  assetDelete: (assetId: string) =>
    ipcRenderer.invoke('asset:delete', { assetId }),

  // The window's own buttons take the top bar's colours.
  titleBarColors: (color: string, symbolColor: string) => ipcRenderer.invoke('window:titleBarColors', color, symbolColor),

  // Separate boards (Decision 49).
  boardsList: () => ipcRenderer.invoke('boards:list'),
  boardsCreate: (name: string, copyHabits: boolean) => ipcRenderer.invoke('boards:create', name, copyHabits),
  boardsRename: (ref: string, name: string) => ipcRenderer.invoke('boards:rename', ref, name),
  boardsDelete: (ref: string) => ipcRenderer.invoke('boards:delete', ref),
  boardsSwitch: (ref: string) => ipcRenderer.invoke('boards:switch', ref),
  boardsAckNotice: () => ipcRenderer.invoke('boards:ackNotice'),

  // Live sync - main -> renderer notification that board.json was mutated
  // outside the renderer (e.g. via sys CLI). Renderer should re-load.
  onBoardChanged: (callback: () => void) => {
    const channel = 'board:changed'
    ipcRenderer.on(channel, () => callback())
    return () => ipcRenderer.removeAllListeners(channel)
  },

  // Phase 2: cli:dispatch
  onCliDispatch: (
    callback: (id: string, command: string, args: Record<string, unknown>) => void,
  ) => {
    const channel = "cli:dispatch:request"
    ipcRenderer.on(channel, (_event, id: string, command: string, args: Record<string, unknown>) => {
      callback(id, command, args)
    })
    return () => ipcRenderer.removeAllListeners(channel)
  },
  cliDispatchReply: (id: string, ok: boolean, message: string) => {
    ipcRenderer.send("cli:dispatch:reply", id, ok, message)
  },

  // Clipboard — routed through main because navigator.clipboard is flaky in
  // Electron (silent fails on permission/focus quirks). main has Electron's
  // clipboard module which works unconditionally.
  clipboardReadText: (): Promise<string> => ipcRenderer.invoke('clipboard:readText'),
  // Run one krnl command in main (the CLI's facade), argv as given — no shell.
  sysRun: (argv: string[]): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('sys:run', argv),
  clipboardWriteText: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:writeText', text),
  // Decision 64 — the file dialogs of Calendar › Other calendars › Export / Import .ics.
  // Decision 76 F17: the one-time "may the assistant read your health data?" question.
  healthAssistantConsent: (allowed: boolean): Promise<boolean> => ipcRenderer.invoke('health:assistantConsent', allowed),
  /** health-server-sync F21: the KRNL0 server's Google Health sync (status, on = hand the sign-in over, off). */
  healthServer: (op: 'status' | 'on' | 'off'): Promise<{ ok: boolean; message: string; data?: unknown }> => ipcRenderer.invoke('health:server', op),
  /** F82: the user's answer to an assistant's forget / demo / disconnect / coach reset. */
  healthConfirm: (id: string, yes: boolean): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('health:confirm', id, yes),
  onHealthConfirmRequested: (cb: (req: { id: string; what: string }) => void): (() => void) => {
    const h = (_e: unknown, req: { id: string; what: string }) => cb(req);
    ipcRenderer.on('health:confirmRequested', h);
    return () => { ipcRenderer.removeListener('health:confirmRequested', h); };
  },
  healthData: (date: string, rangeDays: number, live?: unknown): Promise<unknown> => ipcRenderer.invoke('health:data', date, rangeDays, live ?? null),
  /** health-biometrics F88: the nights and naps on the Calendar between two local days. */
  healthSleep: (from: string, to: string): Promise<unknown> => ipcRenderer.invoke('health:sleep', from, to),
  // Decision 75: the study coach's answer for the Health window (answers go through sysRun: `krnl coach …`).
  coachGet: (moment: string, live?: unknown): Promise<unknown> => ipcRenderer.invoke('coach:get', moment, live ?? null),
  healthConnect: (mode: 'shared' | 'own'): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('health:connect', mode),
  healthSync: (): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('health:sync'),
  healthDisconnect: (): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('health:disconnect'),
  healthClients: (): Promise<{ shared: boolean; own: string | null }> => ipcRenderer.invoke('health:clients'),
  healthFindClient: (sinceMs?: number): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('health:findClient', sinceMs ?? 0),
  healthOpenConsole: (url: string): Promise<void> => ipcRenderer.invoke('health:openConsole', url),
  healthSyncState: (): Promise<unknown> => ipcRenderer.invoke('health:syncState'),
  /** health-biometrics F57: a session started or ended, or the Health window opened (the main process decides whether to sync). */
  healthTrigger: (reason: 'start' | 'end' | 'open'): Promise<unknown> => ipcRenderer.invoke('health:trigger', reason),
  /** health-biometrics F63-F69: live heart rate over Bluetooth (view, samples, found, on, off, scan, choose, endTest). */
  healthLive: (op: string, arg?: unknown): Promise<unknown> => ipcRenderer.invoke('health:live', op, arg ?? null),
  healthLiveReport: (msg: unknown): void => { ipcRenderer.send('health:liveReport', msg); },
  healthLiveSession: (running: boolean): void => { ipcRenderer.send('health:liveSession', running); },
  onHealthLive: (cb: (v: unknown) => void): (() => void) => {
    const h = (_e: unknown, v: unknown) => cb(v);
    ipcRenderer.on('health:live', h);
    return () => { ipcRenderer.removeListener('health:live', h); };
  },
  onHealthLiveSample: (cb: (s: unknown) => void): (() => void) => {
    const h = (_e: unknown, v: unknown) => cb(v);
    ipcRenderer.on('health:liveSample', h);
    return () => { ipcRenderer.removeListener('health:liveSample', h); };
  },
  onHealthLiveFound: (cb: (l: unknown) => void): (() => void) => {
    const h = (_e: unknown, v: unknown) => cb(v);
    ipcRenderer.on('health:liveFound', h);
    return () => { ipcRenderer.removeListener('health:liveFound', h); };
  },
  onHealthSyncState: (cb: (s: unknown) => void): (() => void) => {
    const h = (_e: unknown, s: unknown) => cb(s);
    ipcRenderer.on('health:syncState', h);
    return () => { ipcRenderer.removeListener('health:syncState', h); };
  },
  healthSetupLog: (): Promise<Array<{ at: number; step: string; agent?: string; note?: string }>> => ipcRenderer.invoke('health:setupLog'),
  onHealthSetupLog: (cb: (entries: Array<{ at: number; step: string; agent?: string; note?: string }>) => void): (() => void) => {
    const h = (_e: unknown, entries: Array<{ at: number; step: string; agent?: string; note?: string }>): void => cb(entries);
    ipcRenderer.on('health:setupLog', h);
    return () => { ipcRenderer.removeListener('health:setupLog', h); };
  },
  onHealthChanged: (cb: () => void): (() => void) => {
    const h = () => cb();
    ipcRenderer.on('health:changed', h);
    return () => { ipcRenderer.removeListener('health:changed', h); };
  },
  onHealthAssistantConsentRequested: (cb: () => void): (() => void) => {
    const h = () => cb();
    ipcRenderer.on('health:assistantConsentRequested', h);
    return () => { ipcRenderer.removeListener('health:assistantConsentRequested', h); };
  },
  calPickIcs: (): Promise<string | null> => ipcRenderer.invoke('cal:pickIcs'),
  calSaveIcs: (): Promise<string | null> => ipcRenderer.invoke('cal:saveIcs'),
  // Decision 64 P2/P4 — sign in to iCloud / CalDAV / Google, pick calendars.
  calConnect: (kind: 'apple' | 'caldav' | 'google', a?: string, b?: string, c?: string): Promise<unknown> => ipcRenderer.invoke('cal:connect', kind, a, b, c),
  calAccountCalendars: (accountId: string): Promise<unknown> => ipcRenderer.invoke('cal:accountCalendars', accountId),
  calAddAccount: (accountId: string, show: string[], send: boolean): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('cal:addAccount', accountId, show, send),
  calAccountHelp: (which: 'apple'): Promise<void> => ipcRenderer.invoke('cal:accountHelp', which),

  // Decision 41 — the orb asks Claude Code; the answer streams back as events.
  assistantAsk: (id: string, prompt: string, resume?: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('assistant:ask', id, prompt, resume),
  assistantCancel: (id: string): Promise<void> => ipcRenderer.invoke('assistant:cancel', id),
  assistantStatus: (): Promise<string> => ipcRenderer.invoke('assistant:status'),
  onAssistantEvent: (callback: (id: string, event: unknown) => void) => {
    const listener = (_e: unknown, id: string, event: unknown) => callback(id, event)
    ipcRenderer.on('assistant:event', listener)
    return () => { ipcRenderer.removeListener('assistant:event', listener) }
  },

  // Decision 35 — durable time log (renderer/store/timeLog.ts wraps these).
  timelogAppend: (entries: unknown[]): Promise<{ ok: boolean; written: number }> =>
    ipcRenderer.invoke('timelog:append', entries),
  timelogQuery: (fromYMD: string, toYMD: string): Promise<unknown[]> =>
    ipcRenderer.invoke('timelog:query', fromYMD, toYMD),

  // Decision 36 — app updates. Main owns the state; the window pulls it on
  // mount and gets every change pushed (renderer/store/updateStore.ts).
  updateGetState: (): Promise<unknown> => ipcRenderer.invoke('update:get'),
  updateCheck: (): Promise<unknown> => ipcRenderer.invoke('update:check'),
  updateInstall: (): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('update:install'),
  updateSkill: (update: boolean): Promise<unknown> => ipcRenderer.invoke('update:skill', update),
  updateOpenRelease: (): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('update:open'),
  onUpdateState: (callback: (state: unknown) => void) => {
    const listener = (_event: unknown, state: unknown) => callback(state)
    ipcRenderer.on('update:state', listener)
    return () => { ipcRenderer.removeListener('update:state', listener) }
  },

  // Decision 37 — pocket timer. Main window side: send the Pomo snapshot, run
  // the pocket's buttons. Pocket side: read the snapshot, send a button.
  pocketSendState: (snapshot: unknown) => ipcRenderer.send('pocket:state', snapshot),
  onPocketRun: (callback: (command: string, args?: unknown) => void) => {
    const listener = (_event: unknown, command: string, args?: unknown) => callback(command, args)
    ipcRenderer.on('pocket:run', listener)
    return () => { ipcRenderer.removeListener('pocket:run', listener) }
  },
  pocketGet: (): Promise<unknown> => ipcRenderer.invoke('pocket:get'),
  onPocketSnapshot: (callback: (snapshot: unknown) => void) => {
    const listener = (_event: unknown, snapshot: unknown) => callback(snapshot)
    ipcRenderer.on('pocket:snapshot', listener)
    return () => { ipcRenderer.removeListener('pocket:snapshot', listener) }
  },
  onPocketPrefs: (callback: (prefs: unknown) => void) => {
    const listener = (_event: unknown, prefs: unknown) => callback(prefs)
    ipcRenderer.on('pocket:prefs', listener)
    return () => { ipcRenderer.removeListener('pocket:prefs', listener) }
  },
  pocketCommand: (command: string, args?: unknown): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('pocket:command', command, args),
  pocketOpenMain: () => ipcRenderer.send('pocket:open'),
  pocketCollapse: (collapsed: boolean) => ipcRenderer.send('pocket:collapse', collapsed),
  pocketResize: (size: { width: number; height: number }) => ipcRenderer.send('pocket:resize', size),
  onPocketHover: (callback: (over: boolean) => void) => {
    const listener = (_event: unknown, over: boolean) => callback(over)
    ipcRenderer.on('pocket:hover', listener)
    return () => { ipcRenderer.removeListener('pocket:hover', listener) }
  },
  pocketLookSet: (look: string): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('pocket:look:set', look),
  pocketSettingsGet: (): Promise<unknown> => ipcRenderer.invoke('pocket:settings:get'),
  pocketSettingsSet: (on: boolean): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('pocket:settings:set', on),

  // Decision 38 — launch experience: version, backup, time away, app prefs.
  appLaunch: (): Promise<unknown> => ipcRenderer.invoke('app:launch'),
  // launch-experience F1–F3 — the splash window shows these steps; ready shows this window.
  splashStep: (step: { step?: string; progress?: number }) => ipcRenderer.send('splash:step', step),
  splashReady: () => ipcRenderer.send('splash:ready'),
  appPrefsSet: (patch: unknown): Promise<unknown> => ipcRenderer.invoke('app:prefs:set', patch),
  appBackupsOpen: (): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('app:backups:open'),
  appOpenExternal: (url: string): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('app:open-external', url),

  // Decision 51 — sync with the owner's KRNL0 server (Settings › Sync, status chip).
  syncStatus: (): Promise<unknown> => ipcRenderer.invoke('sync:status'),
  syncBegin: (address: string): Promise<unknown> => ipcRenderer.invoke('sync:begin', address),
  syncFinish: (password: string, code?: string): Promise<unknown> => ipcRenderer.invoke('sync:finish', password, code),
  syncDisconnect: (): Promise<unknown> => ipcRenderer.invoke('sync:disconnect'),
  syncRetry: (): Promise<unknown> => ipcRenderer.invoke('sync:retry'),
  syncDevices: (): Promise<unknown> => ipcRenderer.invoke('sync:devices'),
  syncHistory: (): Promise<unknown> => ipcRenderer.invoke('sync:history'),
  syncRestore: (rev: number): Promise<unknown> => ipcRenderer.invoke('sync:restore', rev),
  // Settings › Backups (owner, 2026-12-08)
  backupsList: (): Promise<unknown> => ipcRenderer.invoke('backups:list'),
  backupsNow: (): Promise<unknown> => ipcRenderer.invoke('backups:now'),
  backupsRestore: (id: string): Promise<unknown> => ipcRenderer.invoke('backups:restore', id),
  syncServer: (check?: boolean): Promise<unknown> => ipcRenderer.invoke('sync:server', check === true),
  syncServerUpdate: (password: string, code?: string): Promise<unknown> => ipcRenderer.invoke('sync:server-update', password, code),
  syncServerAuto: (on: boolean, password: string, code?: string): Promise<unknown> => ipcRenderer.invoke('sync:server-auto', on, password, code),
  serviceKeys: (): Promise<unknown> => ipcRenderer.invoke('sync:service-keys'),
  serviceKeyAdd: (name: string, views: string[], boards: string[]): Promise<unknown> => ipcRenderer.invoke('sync:service-key-add', name, views, boards),
  serviceKeyRemove: (id: string): Promise<unknown> => ipcRenderer.invoke('sync:service-key-remove', id),
  onSyncStatus: (callback: (info: unknown) => void) => {
    const listener = (_event: unknown, info: unknown) => callback(info)
    ipcRenderer.on('sync:status', listener)
    return () => { ipcRenderer.removeListener('sync:status', listener) }
  },
})
