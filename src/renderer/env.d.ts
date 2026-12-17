// Vite injects import.meta.env at build time. Extend ImportMeta so TypeScript
// knows the shape. Only the fields we actually use are declared here.
interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly MODE: string;
  readonly VITE_CLOCK_DEBUG?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface KrnlAssetWriteResult {
  assetId: string
  ext: string
}

interface KrnlAssetReadResult {
  bytes: Uint8Array
  mimeType: string
}

interface KrnlBoardRow { id: string; name: string; active: boolean; plans: number; habits: number }
interface KrnlBoardsList {
  activeId: string
  boards: KrnlBoardRow[]
  recording: { boardId: string; startedAt: string; label: string } | null
  notice: { kept: string; others: string[] } | null
}
interface KrnlBoardsResult { ok: boolean; message: string; board?: { id: string; name: string } }

interface KrnlBridge {
  boardLoad: () => Promise<unknown>
  boardSave: (data: unknown) => Promise<void>
  boardReset: () => Promise<unknown>
  /** Decision 71 F5: the open board was recovered from a copy at start (no first-day tour). */
  boardRecovered?: () => Promise<boolean>
  boardSaveViewport: (viewport: { x: number; y: number; zoom: number }) => Promise<void>
  ptyCreate: (cols: number, rows: number, shell?: string) => Promise<{ sessionId: string; motd: string; cwd?: string }>
  ptyWrite: (sessionId: string, data: string) => Promise<void>
  ptyResize: (sessionId: string, cols: number, rows: number) => Promise<void>
  ptyKill: (sessionId: string) => Promise<void>
  onPtyData: (sessionId: string, callback: (data: string) => void) => () => void
  onPtyExit: (sessionId: string, callback: () => void) => () => void
  // Asset persistence (Decision 21)
  assetWrite: (ext: string, bytes: Uint8Array) => Promise<KrnlAssetWriteResult>
  assetPathOf?: (file: File) => string | null
  assetImportPath?: (path: string) => Promise<KrnlAssetWriteResult>
  assetRead: (assetId: string) => Promise<KrnlAssetReadResult | null>
  assetDelete: (assetId: string) => Promise<void>
  onBoardChanged: (callback: () => void) => () => void
  titleBarColors?: (color: string, symbolColor: string) => Promise<void>
  // Separate boards (Decision 49)
  boardsList?: () => Promise<KrnlBoardsList>
  boardsCreate?: (name: string, copyHabits: boolean) => Promise<KrnlBoardsResult>
  boardsRename?: (ref: string, name: string) => Promise<KrnlBoardsResult>
  boardsDelete?: (ref: string) => Promise<KrnlBoardsResult>
  boardsSwitch?: (ref: string) => Promise<{ ok: boolean; message: string }>
  boardsAckNotice?: () => Promise<void>
  // Phase 2: cli:dispatch
  onCliDispatch?: (callback: (id: string, command: string, args: Record<string, unknown>) => void) => () => void
  cliDispatchReply?: (id: string, ok: boolean, message: string) => void
  // Clipboard via main (replaces navigator.clipboard in TerminalNode)
  clipboardReadText: () => Promise<string>
  clipboardWriteText: (text: string) => Promise<void>
  sysRun?: (argv: string[]) => Promise<{ ok: boolean; message: string }>
  /** Decision 64 — file dialogs for Export / Import .ics (desktop only). */
  calPickIcs?: () => Promise<string | null>
  calSaveIcs?: () => Promise<string | null>
  /** Decision 64 P2/P4 — sign in to a calendar account (the result is a ConnectResult). */
  calConnect?: (kind: 'apple' | 'caldav' | 'google', a?: string, b?: string, c?: string) => Promise<unknown>
  /** Decision 76 F17: answer the one-time question; and hear when the assistant asks. */
  healthAssistantConsent?: (allowed: boolean) => Promise<boolean>
  /** health-server-sync F21: the KRNL0 server's Google Health sync. */
  healthServer?: (op: 'status' | 'on' | 'off') => Promise<{ ok: boolean; message: string; data?: unknown }>
  onHealthAssistantConsentRequested?: (cb: () => void) => () => void
  healthConfirm?: (id: string, yes: boolean) => Promise<{ ok: boolean; message: string }>
  onHealthConfirmRequested?: (cb: (req: { id: string; what: string }) => void) => () => void
  healthData?: (date: string, rangeDays: number, live?: unknown) => Promise<unknown>
  /** health-biometrics F88: nights and naps between two local days (SleepOnCalendar). */
  healthSleep?: (from: string, to: string) => Promise<unknown>
  /** Decision 75: the study coach's answer (CoachOutput) for the Health window. */
  coachGet?: (moment: string, live?: unknown) => Promise<unknown>
  healthConnect?: (mode: 'shared' | 'own') => Promise<{ ok: boolean; message: string }>
  healthSync?: () => Promise<{ ok: boolean; message: string }>
  healthDisconnect?: () => Promise<{ ok: boolean; message: string }>
  healthClients?: () => Promise<{ shared: boolean; own: string | null }>
  healthFindClient?: (sinceMs?: number) => Promise<{ ok: boolean; message: string }>
  healthOpenConsole?: (url: string) => Promise<void>
  healthSetupLog?: () => Promise<Array<{ at: number; step: string; agent?: string; note?: string }>>
  onHealthSetupLog?: (cb: (entries: Array<{ at: number; step: string; agent?: string; note?: string }>) => void) => () => void
  onHealthChanged?: (cb: () => void) => () => void
  /** health-biometrics F53: whether a sync runs now, and how the last one ended. */
  healthSyncState?: () => Promise<unknown>
  healthTrigger?: (reason: 'start' | 'end' | 'open') => Promise<unknown>
  /** health-biometrics F63-F69: live heart rate over Bluetooth. */
  healthLive?: (op: string, arg?: unknown) => Promise<unknown>
  healthLiveReport?: (msg: unknown) => void
  healthLiveSession?: (running: boolean) => void
  onHealthLive?: (cb: (v: unknown) => void) => () => void
  onHealthLiveSample?: (cb: (s: unknown) => void) => () => void
  onHealthLiveFound?: (cb: (l: unknown) => void) => () => void
  onHealthSyncState?: (cb: (s: unknown) => void) => () => void
  calAccountCalendars?: (accountId: string) => Promise<unknown>
  calAddAccount?: (accountId: string, show: string[], send: boolean) => Promise<{ ok: boolean; message: string }>
  calAccountHelp?: (which: 'apple') => Promise<void>
  // Decision 41 — the orb asks Claude Code. Use renderer/store/askClaude.ts.
  assistantAsk?: (id: string, prompt: string, resume?: string) => Promise<{ ok: boolean }>
  assistantCancel?: (id: string) => Promise<void>
  assistantStatus?: () => Promise<string>
  onAssistantEvent?: (callback: (id: string, event: unknown) => void) => () => void
  // Decision 35 — durable time log. Use renderer/store/timeLog.ts
  // (logTime / queryTimeLog), not these directly.
  timelogAppend?: (entries: unknown[]) => Promise<{ ok: boolean; written: number }>
  timelogQuery?: (fromYMD: string, toYMD: string) => Promise<unknown[]>
  // Decision 36 — app updates. Use renderer/store/updateStore.ts, not these directly.
  updateGetState?: () => Promise<unknown>
  updateCheck?: () => Promise<unknown>
  updateInstall?: () => Promise<{ ok: boolean; message: string }>
  updateSkill?: (update: boolean) => Promise<unknown>
  updateOpenRelease?: () => Promise<{ ok: boolean; message: string }>
  onUpdateState?: (callback: (state: unknown) => void) => () => void
  // Decision 37 — pocket timer. Use renderer/pocket/*, not these directly.
  pocketSendState?: (snapshot: unknown) => void
  onPocketRun?: (callback: (command: string, args?: unknown) => void) => () => void
  pocketGet?: () => Promise<unknown>
  onPocketSnapshot?: (callback: (snapshot: unknown) => void) => () => void
  onPocketPrefs?: (callback: (prefs: unknown) => void) => () => void
  pocketCommand?: (command: string, args?: unknown) => Promise<{ ok: boolean; message: string }>
  pocketOpenMain?: () => void
  pocketCollapse?: (collapsed: boolean) => void
  pocketResize?: (size: { width: number; height: number }) => void
  onPocketHover?: (callback: (over: boolean) => void) => () => void
  pocketLookSet?: (look: string) => Promise<{ ok: boolean; message: string }>
  pocketSettingsGet?: () => Promise<unknown>
  pocketSettingsSet?: (on: boolean) => Promise<{ ok: boolean; message: string }>
  // Decision 38 — launch experience. Use renderer/launch/*, not these directly.
  appLaunch?: () => Promise<unknown>
  /** launch-experience F1–F3: a loading step for the splash window; ready shows the main window. */
  splashStep?: (step: { step?: string; progress?: number }) => void
  splashReady?: () => void
  appPrefsSet?: (patch: unknown) => Promise<unknown>
  appBackupsOpen?: () => Promise<{ ok: boolean; message: string }>
  appOpenExternal?: (url: string) => Promise<{ ok: boolean; message: string }>
  // Decision 51 — sync with the owner's KRNL0 server. Use renderer/store/syncStore, not these directly.
  syncStatus?: () => Promise<unknown>
  syncBegin?: (address: string) => Promise<unknown>
  syncFinish?: (password: string, code?: string) => Promise<unknown>
  /** Web: `force` logs out even with changes the server does not have yet. */
  syncDisconnect?: (force?: boolean) => Promise<unknown>
  syncRetry?: () => Promise<unknown>
  syncDevices?: () => Promise<unknown>
  /** Decision 71 F9: the server's versions of the open board. */
  syncHistory?: () => Promise<unknown>
  syncRestore?: (rev: number) => Promise<unknown>
  /** Settings › Backups: this computer's copies of the open board. */
  backupsList?: () => Promise<unknown>
  backupsNow?: () => Promise<unknown>
  backupsRestore?: (id: string) => Promise<unknown>
  // server-updates F1–F6 (Decision 52)
  syncServer?: (check?: boolean) => Promise<unknown>
  syncServerUpdate?: (password: string, code?: string) => Promise<unknown>
  syncServerAuto?: (on: boolean, password: string, code?: string) => Promise<unknown>
  /** Views API keys on the server (Decision 69). */
  serviceKeys?: () => Promise<unknown>
  serviceKeyAdd?: (name: string, views: string[], boards: string[]) => Promise<unknown>
  serviceKeyRemove?: (id: string) => Promise<unknown>
  onSyncStatus?: (callback: (info: unknown) => void) => () => void
}

interface Window {
  krnl?: KrnlBridge
  /** Set by index.html when this load is a switch to another board (no start-up screen, no launch dialogs). */
  __krnlBoardSwitch?: boolean
}

// Vite `?url` imports (e.g. the pdf.js worker) resolve to a URL string.
declare module '*?url' {
  const src: string;
  export default src;
}

/** App version from package.json, injected by electron-vite `define`. */
declare const __APP_VERSION__: string | undefined;

// Images imported as URLs (Vite asset handling).
declare module '*.svg' {
  const src: string;
  export default src;
}
declare module '*.webp' {
  const src: string;
  export default src;
}
