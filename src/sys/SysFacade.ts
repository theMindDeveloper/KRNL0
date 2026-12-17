import { dirname } from 'path';
import { SysParser } from './parser';
import type { SysCommand } from './parser';
import { boardFileIsCorrupt, loadBoardFrom, readBoardText } from '../main/persistence/board';
import { googleDataOf, hasGoogleData, hideGoogleInText, hideGoogleInValue, mergeGoogleData, noteGoogleCalendarNames } from '../shared/calsync/googlePrivacy';
import * as windowCmd from './commands/window';
import { logBoardChange, appendTimeLog } from '../main/persistence/timelog';
import { TOURS } from '../renderer/components/Tour/tours';

/** Line break for multi-line CLI messages. */
const EOL = String.fromCharCode(10);
import { timeLog, timeReport } from './commands/time';
import * as habit from './commands/habit';
import * as miniCmd from './commands/mini';
import * as launchCmd from './commands/launch';
import type { CatchupBoard } from '../renderer/launch/catchup';
import type { AppStatePort } from '../shared/appState';
import type { PocketPort } from '../shared/pocket';
import * as todo from './commands/todo';
import * as task from './commands/task';
import * as boardCmd from './commands/board';
import * as nodeCmd from './commands/node';
import * as edgeCmd from './commands/edge';
import * as infoCmd from './commands/info';
import * as calCmd from './commands/cal';
import * as calLinks from './commands/calLinks';
import type { CalendarLinksPort } from '../shared/calsync/port';
import * as clockCmd from './commands/clock';
import * as updateCmd from './commands/update';
import type { UpdaterPort } from '../shared/update';
import type { SyncPort } from '../shared/sync/port';
import * as syncCmd from './commands/sync';
import * as backupCmd from './commands/backup';
import * as viewsCmd from './commands/views';
import { textAdd, textFormatCli, textSet, textResize, textLook, textRotate } from './commands/text';
import { drawList, drawClear, drawDelete, drawStroke } from './commands/draw';
import { canvasList, canvasAdd, canvasSwitch, canvasRename, canvasDelete } from './commands/canvas';
import { boardList, boardNew, boardSwitch, boardRename, boardDelete, cardShow, cardHide } from './commands/boards';
import { arrangeCheck, arrangePlan, arrangePut, arrangePicture, arrangeShow, arrangeTidy, type ToPng } from './commands/arrange';
import { mediaAdd, mediaList, mediaResize, mediaPage } from './commands/media';
import { pomoStart, pomoStop, pomoStatus, pomoBreak, pomoExtend, pomoConfig, pomoPause, pomoResume, pomoDiscard, pomoTag, pomoRetag, pomoDeleteSegmentCmd, pomoSegments, pomoEditSegmentCmd, pomoAddSegmentCmd, pomoRenameNameCmd } from './commands/pomo';
import {
  imageAdd,
  imageReplace,
  imageResize,
  imageClear,
} from './commands/image';
import {
  frameAdd,
  frameLabel,
  frameResize,
  frameTint,
  frameList,
  frameContents,
  frameFit,
} from './commands/frame';
import type { FrameCtx } from './commands/frame';
import {
  analyticsShow,
  analyticsTotals,
  analyticsStreaks,
  analyticsWindow,
  analyticsCards,
  analyticsClearHistory,
  analyticsSummary,
} from './commands/analytics';
import type { AnalyticsCtx } from './commands/analytics';
import { logTail, logStats, requiresRenderer as logRequiresRenderer } from './commands/log';
import { themeShow, themeFrames } from './commands/theme';
import { runHealth } from './commands/health';
import { isAnalyticsRead, runAnalyticsRead } from './commands/analyticsReads';
import { recapFromFile } from './commands/recap';
import { runCoach } from './commands/coach';
import type { HealthPort } from '../shared/health/port';
import { resolveFrameStyleId } from '../shared/frameStyles';
import type { ThemeCtx } from './commands/theme';
import {
  generateHelp,
  generateGroupHelp,
  generateSubHelp,
} from '../shared/cli/commandRegistry';

/** Function type for renderer-coupled CLI dispatch (Phase 2). */
export type CliDispatchFn = (
  command: string,
  args: Record<string, unknown>,
) => Promise<{ ok: boolean; message: string; exitCode?: number }>;

export interface SysResult {
  ok: boolean;
  message?: string;
  data?: unknown;
}

export interface SysFacadeDeps {
  boardPath: string;
  hasOpenRenderer: () => boolean;
  onBoardChanged?: () => void;
  /** Decision 49: the app's own board switch (swaps the files, reloads the window). Absent headless. */
  onBoardSwitch?: (ref: string | undefined) => { ok: boolean; message: string };
  /** Phase 2: renderer-coupled dispatch for viewport/undo/redo/theme commands. */
  cliDispatch?: CliDispatchFn;
  /** Content size of the open window, for placing new nodes at the visible centre. */
  viewSize?: () => { width: number; height: number } | null;
  /** Decision 36: the app's updater (main only; absent in tests / headless). */
  updater?: UpdaterPort;
  /** Decision 51: sync with the owner's server (main only). */
  sync?: SyncPort;
  /** Decision 64: calendar links (main only). */
  calendars?: CalendarLinksPort;
  /** Decision 76: Google Health (main only; absent in tests / headless: reads still work from files). */
  health?: HealthPort;
  /** The command came from an AI assistant (bin/krnl.js caller); health reads need the user's OK. */
  byAssistant?: boolean;
  /**
   * Decision 73: Google Calendar data is left out of what commands print,
   * because a terminal or an assistant may pass it to an AI service. Only the
   * KRNL0 window's own calls (sys:run) set this: the window shows everything.
   */
  showGoogleData?: boolean;
  /** Draws an SVG as a PNG (main only; without it `arrange picture` writes the SVG). */
  toPng?: ToPng;
  /** Decision 37: the floating pocket timer (main only; absent in tests / headless). */
  pocket?: PocketPort;
  /** Decision 38: launch info and app prefs (main only; absent in tests / headless). */
  appState?: AppStatePort;
}

function defaultBoardPath(): string {
  if (process.env['KRNL0_BOARD_PATH']) return process.env['KRNL0_BOARD_PATH'];
  const dir = process.env['KRNL0_BOARD_DIR']
    ?? `${process.env['USERPROFILE'] ?? process.env['HOME'] ?? '.'}/Documents/krnl0`;
  return `${dir}/board.json`;
}

/** Read-only verbs of the time-relevant groups: no board snapshots needed. */
const TIME_READS = new Set(['pomo status', 'pomo segments', 'pomo config', 'task list', 'todo list', 'todo tags']);

/**
 * Commands whose board change can matter to the time log. Analytics
 * `clear-history` and `board load` are left out on purpose (a wipe / a whole
 * board swap is not a history of corrections).
 */
function changesTime(command: SysCommand): boolean {
  // `time rename` renames recorded spans: the log must hear it (Analytics reads the log).
  if (command.kind === 'time') return command.sub === 'rename';
  // A plan makes tasks and gives them times.
  if (command.kind === 'arrange') return command.sub === 'plan' && !command.dry;
  if (command.kind !== 'pomo' && command.kind !== 'task' && command.kind !== 'todo') return false;
  return !TIME_READS.has(`${command.kind} ${command.sub}`);
}

function readVersion(): string {
  try {
    // SysFacade is used both from main process (compiled) and from tests.
    // The package.json is one level above src/.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pkg = require('../../package.json') as { version?: string };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export class SysFacade {
  private readonly deps: SysFacadeDeps;
  private readonly version: string;
  /** Decision 73: names of Google calendars listed during this run (they are not on the board yet). */
  private readonly listedGoogleNames: string[] = [];

  constructor(deps?: Partial<SysFacadeDeps>) {
    this.deps = {
      boardPath: deps?.boardPath ?? defaultBoardPath(),
      hasOpenRenderer: deps?.hasOpenRenderer ?? (() => false),
      ...(deps?.onBoardChanged ? { onBoardChanged: deps.onBoardChanged } : {}),
      ...(deps?.cliDispatch ? { cliDispatch: deps.cliDispatch } : {}),
      ...(deps?.viewSize ? { viewSize: deps.viewSize } : {}),
      ...(deps?.toPng ? { toPng: deps.toPng } : {}),
      ...(deps?.updater ? { updater: deps.updater } : {}),
      ...(deps?.sync ? { sync: deps.sync } : {}),
      // Decision 73: outside the window, the Google calendar names a sign-in lists are noted (and hidden).
      ...(deps?.calendars ? { calendars: deps.showGoogleData ? deps.calendars : noteGoogleCalendarNames(deps.calendars, this.listedGoogleNames) } : {}),
      ...(deps?.showGoogleData ? { showGoogleData: true } : {}),
      ...(deps?.health ? { health: deps.health } : {}),
      ...(deps?.byAssistant ? { byAssistant: true } : {}),
      ...(deps?.pocket ? { pocket: deps.pocket } : {}),
      ...(deps?.appState ? { appState: deps.appState } : {}),
    };
    this.version = readVersion();
  }

  /** Opens something in the window, or explains that it needs one. */
  private inWindow(command: string, args: Record<string, unknown>): Promise<SysResult> | SysResult {
    if (!this.deps.hasOpenRenderer() || !this.deps.cliDispatch) {
      return { ok: false, message: "This opens in the KRNL0 window — run it in KRNL0's terminal with the app open.", data: { exitCode: 2 } };
    }
    return this.deps.cliDispatch(command, args);
  }

  private async runLaunch(command: Extract<SysCommand, { kind: 'whatsnew' | 'feedback' | 'catchup' | 'share' | 'app' }>): Promise<SysResult> {
    const board = (): CatchupBoard => {
      const b = loadBoardFrom(this.deps.boardPath) as Partial<CatchupBoard> | null;
      return { nodes: b?.nodes ?? [], edges: b?.edges ?? [] };
    };
    switch (command.kind) {
      case 'whatsnew':
        return command.sub === 'show' ? this.inWindow('whatsnew.show', {}) : launchCmd.whatsnewPrint(command.json);
      case 'feedback':
        if (command.link || !this.deps.hasOpenRenderer() || !this.deps.cliDispatch) return launchCmd.feedbackLink(command.title, command.feedbackKind);
        return this.inWindow('feedback.open', { title: command.title, kind: command.feedbackKind ?? 'bug' });
      case 'catchup':
        return command.sub === 'show' ? this.inWindow('catchup.show', {}) : launchCmd.catchupPrint(board(), command.json);
      case 'share':
        if (command.sub === 'list') return launchCmd.shareList(board().nodes, command.json);
        return this.inWindow('share.show', command.sub === 'streak' ? { kind: 'streak', habit: command.habit ?? '' } : { kind: 'sessions' });
      case 'app': {
        const port = this.deps.appState;
        if (!port) return { ok: false, message: 'This belongs to the running KRNL0 app — run it in its terminal.', data: { exitCode: 2 } };
        if (command.sub === 'celebrations') return launchCmd.appCelebrations(port, command.on);
        if (command.sub === 'ai-tools') return launchCmd.appAiTools(port, command.on);
        return command.sub === 'backups' ? launchCmd.appBackups(port, command.json) : launchCmd.appStatus(port, command.json);
      }
    }
  }

  /** light / dark as the open window shows it; undefined when headless.
   *  Read commands must stay instant: a busy or reloading window gets
   *  1.5 s, then the board's own field is reported instead. */
  private async windowTheme(): Promise<string | undefined> {
    if (!this.deps.cliDispatch) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 1500); });
    const r = await Promise.race([this.deps.cliDispatch('theme.get', {}), timeout]);
    if (timer) clearTimeout(timer);
    return r && r.ok && (r.message === 'light' || r.message === 'dark') ? r.message : undefined;
  }

  /**
   * Decision 35 (time-log F3) — the CLI writer. Board snapshots taken around
   * a pomo / task / todo command are diffed into time-log entries
   * (span.closed/edited/retagged/deleted, plan.set/cleared,
   * task.created/renamed/completed/reopened). Nothing awaits between the two
   * snapshots except the command itself, which writes board.json
   * synchronously, so a renderer save cannot slip in between.
   */
  async run(argv: string[]): Promise<SysResult> {
    if (this.deps.showGoogleData) return this.runChecked(argv);
    // Decision 73: the Google data the board held before (a removed Google
    // calendar or event is named in the reply) and after, plus the names of the
    // Google calendars a sign-in listed. The board is only read here, never
    // recovered or written (that stays the command's own business).
    this.listedGoogleNames.length = 0;
    const before = googleDataOf(this.rawBoard());
    const result = await this.runChecked(argv);
    const g = mergeGoogleData(before, googleDataOf(this.rawBoard(), this.listedGoogleNames));
    if (!hasGoogleData(g)) return result;
    // Help and the version print no board data (and a Google event called "Calendar" must not hide help lines).
    if (argv[0] === 'help' || argv[0] === 'version' || argv.includes('--help')) return result;
    const opts = { names: argv[0] === 'cal' };
    const out: SysResult = { ok: result.ok };
    if (result.message !== undefined) out.message = hideGoogleInText(result.message, g, opts);
    if (result.data !== undefined) out.data = hideGoogleInValue(result.data, g, opts);
    return out;
  }

  /** The board file as it is on disk, without migrating or recovering it; undefined when it cannot be read. */
  private rawBoard(): unknown {
    try {
      const text = readBoardText(this.deps.boardPath);
      return text === null ? undefined : (JSON.parse(text) as unknown);
    } catch {
      return undefined;
    }
  }

  private async runChecked(argv: string[]): Promise<SysResult> {
    // A damaged board.json is never written over by a command with an empty
    // board. With the window open, the window rewrites it from its own (newest)
    // copy; without one, the command recovers it exactly as the app would
    // (Decision 71 F8) and then runs on the recovered board.
    if (argv.length > 0 && argv[0] !== 'help' && boardFileIsCorrupt(this.deps.boardPath)) {
      if (this.deps.hasOpenRenderer()) {
        try { loadBoardFrom(this.deps.boardPath, { seedIfCorrupt: false }); } catch { /* kept aside (once per version) */ }
        return {
          ok: false,
          message: 'board.json is damaged, so nothing was changed (a copy was kept as board.json.corrupt-…). Make any change in the KRNL0 window to write the board back from the open window, then run the command again.',
        };
      }
      loadBoardFrom(this.deps.boardPath); // recovers in place from the newest good copy
    }
    const parsed = argv.length > 0 ? SysParser.parse(argv) : null;
    if (!parsed || !changesTime(parsed)) return this.runCommand(argv);
    const before = this.boardSnapshot();
    const result = await this.runCommand(argv);
    if (before !== undefined) {
      const after = this.boardSnapshot();
      if (after !== undefined) logBoardChange(dirname(this.deps.boardPath), before, after);
    }
    return result;
  }

  /** The board as the command sees it; undefined when it can't be read (no logging then). */
  private boardSnapshot(): unknown {
    try {
      return loadBoardFrom(this.deps.boardPath);
    } catch {
      return undefined;
    }
  }

  private async runCommand(argv: string[]): Promise<SysResult> {
    if (argv.length === 0) {
      return { ok: true, message: generateHelp(this.version) };
    }

    const command = SysParser.parse(argv);
    if (!command) {
      return {
        ok: false,
        message: `Unknown command: '${argv.join(' ')}'. Run 'krnl help' for usage.`,
      };
    }

    if (command.kind === 'invalid') {
      return { ok: false, message: command.message };
    }

    if (command.kind === 'help') {
      if (command.group && command.sub) {
        // (`event` is the other name of `routine`.)
        const text = generateSubHelp(command.group === 'event' ? 'routine' : command.group, command.sub);
        return text
          ? { ok: true, message: text }
          : { ok: false, message: `Unknown subcommand: ${command.group} ${command.sub}` };
      }
      if (command.group) {
        // `event` is what people call repeating events; its commands are `routine`'s.
        const text = generateGroupHelp(command.group === 'event' ? 'routine' : command.group);
        return text
          ? { ok: true, message: text }
          : { ok: false, message: `Unknown command group: ${command.group}` };
      }
      return { ok: true, message: generateHelp(this.version) };
    }

    if (command.kind === 'version') {
      return { ok: true, message: `krnl0 v${this.version}` };
    }

    // ── Board reads ──────────────────────────────────────────────────────────
    if (command.kind === 'board') {
      const bCtx: boardCmd.BoardCtx = { boardPath: this.deps.boardPath };
      switch (command.sub) {
        case 'show':    return boardCmd.boardShow(bCtx, command.json);
        case 'summary': return boardCmd.boardSummary(bCtx, command.json);
        case 'stats':   return boardCmd.boardStats(bCtx, command.json);
        case 'save':    return boardCmd.boardSave(command.path);
        case 'load':    return boardCmd.boardLoad(command.path);
      }
    }

    // ── Info / settings / viewport reads ────────────────────────────────────
    if (command.kind === 'info') {
      const iCtx: infoCmd.InfoCtx = { boardPath: this.deps.boardPath, version: this.version };
      const theme = await this.windowTheme();
      if (theme) iCtx.theme = theme;
      return infoCmd.infoShow(iCtx, command.json);
    }
    if (command.kind === 'settings' && command.sub === 'show') {
      const iCtx: infoCmd.InfoCtx = { boardPath: this.deps.boardPath, version: this.version };
      const theme = await this.windowTheme();
      if (theme) iCtx.theme = theme;
      return infoCmd.settingsShow(iCtx, command.json);
    }
    if (command.kind === 'settings' && command.sub === 'mode') {
      return infoCmd.settingsMode({
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      }, command.mode);
    }
    if (command.kind === 'settings' && command.sub === 'grid') {
      return infoCmd.settingsGrid({
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      }, command.value);
    }
    if (command.kind === 'settings' && command.sub === 'clock-seconds') {
      return infoCmd.settingsClockSeconds({
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      }, command.value);
    }
    if (command.kind === 'settings' && command.sub === 'station-layout') {
      return infoCmd.settingsStationLayout({
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      }, command.preset);
    }
    if (command.kind === 'settings' && command.sub === 'layout') {
      return infoCmd.settingsLayout({
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      }, command.layout);
    }
    if (command.kind === 'viewport' && command.sub === 'show') {
      const iCtx: infoCmd.InfoCtx = { boardPath: this.deps.boardPath, version: this.version };
      return infoCmd.viewportShow(iCtx, command.json);
    }

    // ── Generic node CRUD ────────────────────────────────────────────────────
    if (command.kind === 'node') {
      const nCtx: nodeCmd.NodeCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      };
      switch (command.sub) {
        case 'list': {
          const filters: nodeCmd.NodeListFilters = {};
          if (command.nodeKind !== undefined) filters.kind = command.nodeKind;
          if (command.motherOnly) filters.motherOnly = true;
          if (command.childOnly) filters.childOnly = true;
          return nodeCmd.nodeList(nCtx, filters, command.json);
        }
        case 'read':         return nodeCmd.nodeRead(nCtx, command.id, command.json);
        case 'remove':       return nodeCmd.nodeRemove(nCtx, command.id, command.force);
        case 'set-position': return nodeCmd.nodeSetPosition(nCtx, command.id, command.x, command.y);
        // 'move' and 'add' handled below via the existing renderer-coupled path.
      }
    }

    // ── Edge CRUD ────────────────────────────────────────────────────────────
    if (command.kind === 'edge') {
      const eCtx: edgeCmd.EdgeCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      };
      switch (command.sub) {
        case 'list':    return edgeCmd.edgeList(eCtx, command.json);
        case 'add':     return edgeCmd.edgeAdd(eCtx, command.from, command.to);
        case 'remove':  return edgeCmd.edgeRemove(eCtx, command.id);
        case 'enable':  return edgeCmd.edgeEnable(eCtx, command.id, true);
        case 'disable': return edgeCmd.edgeEnable(eCtx, command.id, false);
        case 'label':   return edgeCmd.edgeLabel(eCtx, command.id, command.label);
      }
    }

    // ── App updates (Decision 36) ───────────────────────────────────────────
    if (command.kind === 'update' && command.sub === 'skill') return updateCmd.updateSkillCmd(command.check);
    if (command.kind === 'update') {
      const updater = this.deps.updater;
      if (!updater) {
        return { ok: false, message: 'Updates are handled by the running KRNL0 app — run this in its terminal.', data: { exitCode: 2 } };
      }
      switch (command.sub) {
        case 'status':  return updateCmd.updateStatus(updater, command.json);
        case 'check':   return updateCmd.updateCheck(updater, command.json);
        case 'install': return updateCmd.updateInstall(updater);
        case 'open':    return updateCmd.updateOpen(updater);
      }
    }

    // ── Sync with the owner's server (Decision 51) ──────────────────────────
    if (command.kind === 'view') {
      return viewsCmd.viewShow({ boardPath: this.deps.boardPath }, command.view, command.board, command.json);
    }

    if (command.kind === 'service-key') {
      const sync = this.deps.sync;
      if (!sync) return { ok: false, message: 'Service keys are made in the KRNL0 app — run this in its terminal.', data: { exitCode: 2 } };
      switch (command.sub) {
        case 'list': return viewsCmd.serviceKeyList(sync, command.json);
        case 'add': return viewsCmd.serviceKeyAdd(sync, command.name, command.views, command.board);
        case 'remove': return viewsCmd.serviceKeyRemove(sync, command.id);
      }
    }

    if (command.kind === 'backup') {
      const r = backupCmd.run(this.deps.boardPath, command);
      if (r.ok && command.sub === 'restore') this.deps.onBoardChanged?.();
      return r;
    }

    if (command.kind === 'sync') {
      const sync = this.deps.sync;
      if (!sync) return { ok: false, message: 'Sync runs in the KRNL0 app — run this in its terminal.', data: { exitCode: 2 } };
      switch (command.sub) {
        case 'status': return syncCmd.syncStatus(sync, command.json);
        case 'connect': return syncCmd.syncConnect(sync, command.address);
        case 'pair': return syncCmd.syncPair(sync, command.password, command.code);
        case 'disconnect': return syncCmd.syncDisconnect(sync);
        case 'retry': return syncCmd.syncRetry(sync);
        case 'server': return syncCmd.syncServer(sync, command.json);
        case 'history': return syncCmd.syncHistory(sync, command.board, command.json);
        case 'restore': return syncCmd.syncRestore(sync, command.rev, command.board);
      }
    }

    // ── Floating pocket timer (Decision 37) ─────────────────────────────────
    if (command.kind === 'mini') {
      const pocket = this.deps.pocket;
      if (!pocket) {
        return { ok: false, message: 'The floating timer belongs to the running KRNL0 app — run this in its terminal.', data: { exitCode: 2 } };
      }
      switch (command.sub) {
        case 'status': return miniCmd.miniStatus(pocket, command.json);
        case 'show':   return miniCmd.miniShow(pocket);
        case 'hide':   return miniCmd.miniHide(pocket);
        case 'on':     return miniCmd.miniSetEnabled(pocket, true);
        case 'off':    return miniCmd.miniSetEnabled(pocket, false);
        case 'look':   return miniCmd.miniLook(pocket, command.look);
      }
    }

    // ── Launch experience (Decision 38) ───────────────────────────────────────
    if (command.kind === 'whatsnew' || command.kind === 'feedback' || command.kind === 'catchup' || command.kind === 'share' || command.kind === 'app') {
      return this.runLaunch(command);
    }

    if (command.kind === 'whoami') {
      const socket = process.env['KRNL0_RPC_SOCKET'] ?? '<unset>';
      const pid = process.env['KRNL0_MAIN_PID'] ?? String(process.pid);
      const token = process.env['KRNL0_RPC_TOKEN'];
      return {
        ok: true,
        message: [
          `socket : ${socket}`,
          `token  : ${token ? '(set)' : '(unset)'}`,
          `pid    : ${pid}`,
        ].join('\n'),
      };
    }

    // `krnl show`: the agent points at something in the window while it explains.
    if (command.kind === 'show') {
      return this.inWindow('ui.show', command.sub === 'clear'
        ? { sub: 'clear' }
        : { sub: 'target', scope: command.scope, ref: command.ref, ...(command.note ? { note: command.note } : {}), ...(command.seconds ? { seconds: command.seconds } : {}) });
    }

    // Guided tours (#207): list is headless, start needs the window.
    if (command.kind === 'tour') {
      if (command.sub === 'list') {
        return {
          ok: true,
          message: TOURS.map((t) => `${t.id.padEnd(10)} ${t.title} — ${t.summary}`).join(EOL),
          data: { tours: TOURS.map((t) => ({ id: t.id, title: t.title, summary: t.summary, steps: t.steps.length })) },
        };
      }
      if (!command.id) return { ok: false, message: 'tour start requires <id> (see: krnl tour list)' };
      if (!TOURS.some((t) => t.id === command.id)) return { ok: false, message: `no tour "${command.id}" (see: krnl tour list)` };
      if (!this.deps.hasOpenRenderer() || !this.deps.cliDispatch) {
        return { ok: false, message: 'tour start requires an open KRNL0 window', data: { exitCode: 2 } };
      }
      return this.deps.cliDispatch('tour.start', { id: command.id });
    }

    if (command.kind === 'term') {
      // term.* commands require an open renderer (they operate on TerminalNode state).
      // Phase 1: headless stub — inform user.
      if (!this.deps.hasOpenRenderer()) {
        return {
          ok: false,
          message: `term.${command.sub} requires an open renderer window (exit 2 = no renderer).`,
          data: { exitCode: 2 },
        };
      }
      // Renderer-side dispatch is wired in commandDispatch.ts via cli:dispatch IPC (Phase 2).
      if (!this.deps.cliDispatch) {
        return {
          ok: false,
          message: `term.${command.sub} requires cli:dispatch (no renderer coupled)`,
          data: { exitCode: 2 },
        };
      }
      return this.deps.cliDispatch(`term.${command.sub}`, command as unknown as Record<string, unknown>);
    }

    // ── Phase 2 commands — renderer-coupled via cli:dispatch ──────────────────

    if (command.kind === 'node' && command.sub === 'move') {
      if (!command.id) return { ok: false, message: 'node move requires <id>' };
      if (!command.to) return { ok: false, message: 'node move requires --to x,y' };
      if (!this.deps.cliDispatch) {
        return { ok: false, message: 'node move requires an open renderer window', data: { exitCode: 2 } };
      }
      return this.deps.cliDispatch('node.move', { id: command.id, x: command.to.x, y: command.to.y });
    }

    if (command.kind === 'viewport') {
      if (!this.deps.cliDispatch) {
        return { ok: false, message: `viewport.${command.sub} requires an open renderer window`, data: { exitCode: 2 } };
      }
      if (command.sub === 'pan') {
        if (command.dx === undefined || command.dy === undefined) {
          return { ok: false, message: 'viewport pan requires --dx and --dy' };
        }
        return this.deps.cliDispatch('viewport.pan', { dx: command.dx, dy: command.dy });
      }
      if (command.sub === 'zoom') {
        if (command.factor === undefined) {
          return { ok: false, message: 'viewport zoom requires --factor' };
        }
        return this.deps.cliDispatch('viewport.zoom', { factor: command.factor });
      }
    }

    if (command.kind === 'undo') {
      if (!this.deps.cliDispatch) {
        return { ok: false, message: 'undo requires an open renderer window', data: { exitCode: 2 } };
      }
      return this.deps.cliDispatch('undo', {});
    }

    if (command.kind === 'redo') {
      if (!this.deps.cliDispatch) {
        return { ok: false, message: 'redo requires an open renderer window', data: { exitCode: 2 } };
      }
      return this.deps.cliDispatch('redo', {});
    }

    if (command.kind === 'marquee') {
      if (!this.deps.cliDispatch) {
        return { ok: false, message: 'marquee requires an open renderer window', data: { exitCode: 2 } };
      }
      if (!command.rect) return { ok: false, message: 'marquee requires --rect x1,y1,x2,y2' };
      // Destructive: only delete when the caller explicitly asked for it.
      if (!command.delete) {
        return { ok: false, message: 'marquee deletes everything in the rect — pass --delete to confirm' };
      }
      return this.deps.cliDispatch('marquee.delete', command.rect as unknown as Record<string, unknown>);
    }

    if (command.kind === 'theme') {
      if (command.sub === 'show') {
        const tCtx: ThemeCtx = { boardPath: this.deps.boardPath };
        // The frame style is a per-window preference (ADR 0009 §5); ask the
        // renderer when one is open, otherwise report it as unknown.
        if (this.deps.cliDispatch) {
          const r = await this.deps.cliDispatch('theme.frame.get', {});
          if (r.ok) tCtx.frame = r.message;
        }
        const theme = await this.windowTheme();
        if (theme) tCtx.theme = theme;
        return themeShow(tCtx, command.json);
      }
      if (command.sub === 'frames') {
        return themeFrames(command.json);
      }
      if (command.sub === 'font') {
        // A per-device preference like the accent: the open window applies it.
        if (!command.value) return { ok: false, message: 'theme font requires a font name installed on this computer, or default' };
        if (!this.deps.cliDispatch) return { ok: false, message: 'theme font requires an open renderer window', data: { exitCode: 2 } };
        return this.deps.cliDispatch('theme.font', { value: command.value });
      }
      if (command.sub === 'accent') {
        // A per-window preference like the frame style: the open window applies it.
        // A shell drops "#6aa8ff" after a space (a comment), so an empty value
        // most often means that: say to type it without "#".
        if (!command.value) return { ok: false, message: 'theme accent requires a colour: rrggbb without "#" (e.g. 6aa8ff), a name (green, cyan, blue, violet, pink, red, orange, amber) or reset' };
        if (!this.deps.cliDispatch) return { ok: false, message: 'theme accent requires an open renderer window', data: { exitCode: 2 } };
        return this.deps.cliDispatch('theme.accent', { value: command.value });
      }
      if (command.sub === 'frame') {
        // Id or shown name: "Paper" is 'classic', "Nuclear" is 'krnl-dock'.
        const frameId = resolveFrameStyleId(command.value);
        if (!frameId) {
          return { ok: false, message: command.value ? `Unknown frame style: ${command.value}` : 'theme frame requires <id> (see: sys theme frames)' };
        }
        if (!this.deps.cliDispatch) {
          return { ok: false, message: 'theme frame requires an open renderer window', data: { exitCode: 2 } };
        }
        return this.deps.cliDispatch('theme.frame', { value: frameId });
      }
      if (command.sub === 'set') {
        if (!command.value || !['light', 'dark'].includes(command.value)) {
          return { ok: false, message: 'theme set requires <light|dark>' };
        }
        if (!this.deps.cliDispatch) {
          return { ok: false, message: 'theme set requires an open renderer window', data: { exitCode: 2 } };
        }
        return this.deps.cliDispatch('theme.set', { value: command.value });
      }
    }

    // ── Decision 86 — the arrange engine ────────────────────────────────────
    if (command.kind === 'arrange') {
      const aCtx = { boardPath: this.deps.boardPath, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) };
      switch (command.sub) {
        case 'show':  return arrangeShow(aCtx, command.board, command.positions, command.json);
        case 'picture': return arrangePicture({ ...aCtx, ...(this.deps.toPng ? { toPng: this.deps.toPng } : {}) }, command.frame, command.board, command.json);
        case 'check': return arrangeCheck(aCtx, command.board, command.json);
        case 'plan':  return arrangePlan(aCtx, command.plan, command.file, command.dry, command.board, command.json);
        case 'put':   return arrangePut(aCtx, command.refs, command.frame, command.out, command.board, command.json);
        case 'tidy':  return arrangeTidy(aCtx, command.frames, { all: command.all, topics: command.topics, dry: command.dry, json: command.json, board: command.board });
      }
    }

    // ── Decision 29 — frame CRUD ────────────────────────────────────────────
    if (command.kind === 'frame') {
      const fCtx: FrameCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
        ...(this.deps.viewSize ? { viewSize: this.deps.viewSize } : {}),
      };
      switch (command.sub) {
        case 'add': {
          const fAddOpts: Parameters<typeof frameAdd>[1] = {};
          if (command.label !== undefined) fAddOpts.label = command.label;
          if (command.at !== undefined) fAddOpts.at = command.at;
          if (command.w !== undefined) fAddOpts.w = command.w;
          if (command.h !== undefined) fAddOpts.h = command.h;
          if (command.tint !== undefined) fAddOpts.tint = command.tint;
          if (command.near !== undefined) fAddOpts.near = command.near;
          return frameAdd(fCtx, fAddOpts);
        }
        case 'label':    return frameLabel(fCtx, command.ref, command.label);
        case 'resize':   return frameResize(fCtx, command.ref, command.w, command.h);
        case 'tint':     return frameTint(fCtx, command.ref, command.tint);
        case 'list':     return frameList(fCtx, command.json);
        case 'contents': return frameContents(fCtx, command.ref, command.json);
        case 'fit':      return frameFit(fCtx, command.ref, command.padding);
      }
    }

    // ── Decision 29 — analytics reads ──────────────────────────────────────
    // Audit #52 — window actions (commands/window.ts).
    if (command.kind === 'window' || command.kind === 'pomoLabel' || command.kind === 'analyticsSet' || command.kind === 'mediaTitle' || command.kind === 'imageAlt') {
      const wctx = { boardPath: this.deps.boardPath, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) };
      switch (command.kind) {
        case 'window':
          if (command.sub === 'list') return windowCmd.windowList(wctx, command.json);
          if (command.sub === 'swap') return windowCmd.windowSwap(wctx, command.a, command.b);
          if (command.sub === 'move') return windowCmd.windowMove(wctx, command.name, command.side, command.target);
          if (command.sub === 'size') return windowCmd.windowSize(wctx, command.name, command.width, command.height);
          if (command.sub === 'preset') return windowCmd.windowPreset(wctx, command.name);
          return windowCmd.windowSetShown(wctx, command.name, command.sub === 'show');
        case 'pomoLabel': return windowCmd.pomoLabel(wctx, command.text, command.tag);
        case 'analyticsSet': return windowCmd.analyticsSet(wctx, {
          ...(command.view !== undefined ? { view: command.view } : {}),
          ...(command.range !== undefined ? { range: command.range } : {}),
          ...(command.metric !== undefined ? { metric: command.metric } : {}),
          ...(command.year !== undefined ? { year: command.year } : {}),
          ...(command.chapter !== undefined ? { chapter: command.chapter } : {}),
          ...(command.chart !== undefined ? { chart: command.chart } : {}),
          ...(command.compare !== undefined ? { compare: command.compare } : {}),
          ...(command.offset !== undefined ? { offset: command.offset } : {}),
          ...(command.emphasis !== undefined ? { emphasis: command.emphasis } : {}),
        });
        case 'mediaTitle': return windowCmd.mediaTitle(wctx, command.id, command.title);
        case 'imageAlt': return windowCmd.imageAlt(wctx, command.id, command.alt);
      }
    }

    if (command.kind === 'health' && command.sub === 'window') {
      return windowCmd.healthWindowSet({ boardPath: this.deps.boardPath, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) }, command.args);
    }
    if (command.kind === 'coach') {
      return runCoach({ boardPath: this.deps.boardPath, ...(this.deps.byAssistant ? { byAssistant: true } : {}), exec: (argv) => this.run(argv), ...(this.deps.health?.requestUserConfirm ? { confirmByUser: (argv: readonly string[], what: string) => this.deps.health?.requestUserConfirm?.(argv, what) } : {}) }, command.sub, command.args);
    }
    if (command.kind === 'health') {
      return runHealth({ boardPath: this.deps.boardPath, ...(this.deps.health ? { health: this.deps.health } : {}), ...(this.deps.byAssistant ? { byAssistant: true } : {}) }, command.sub, command.args);
    }

    if (command.kind === 'analytics') {
      const aCtx: AnalyticsCtx = { boardPath: this.deps.boardPath };
      switch (command.sub) {
        case 'read':
          if (!isAnalyticsRead(command.read)) return { ok: false, message: `unknown: analytics ${command.read}` };
          return runAnalyticsRead({ boardPath: this.deps.boardPath, ...(this.deps.byAssistant ? { byAssistant: true } : {}), ...(this.deps.showGoogleData ? {} : { hideGoogle: true }), ...(this.deps.health ? { requestHealthConsent: () => this.deps.health?.requestAssistantConsent() } : {}) }, command.read, command.args);
        case 'show': {
          const showOpts: Parameters<typeof analyticsShow>[1] = {};
          if (command.view !== undefined) showOpts.view = command.view;
          if (command.range !== undefined) showOpts.range = command.range;
          if (command.metric !== undefined) showOpts.metric = command.metric;
          if (command.json) showOpts.json = command.json;
          return analyticsShow(aCtx, showOpts);
        }
        case 'totals': {
          const totalsOpts: Parameters<typeof analyticsTotals>[1] = {};
          if (command.range !== undefined) totalsOpts.range = command.range;
          if (command.json) totalsOpts.json = command.json;
          return analyticsTotals(aCtx, totalsOpts);
        }
        case 'streaks': return analyticsStreaks(aCtx, { json: command.json });
        case 'summary': {
          const sumOpts: Parameters<typeof analyticsSummary>[1] = { json: command.json };
          if (command.range !== undefined) sumOpts.range = command.range;
          return analyticsSummary(aCtx, sumOpts);
        }
        case 'open':
        case 'close':
        case 'toggle':
          return analyticsWindow(
            { ...aCtx, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) },
            command.sub,
          );
        case 'clear-history': {
          const cleared = analyticsClearHistory(
            { ...aCtx, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) },
            command.yes,
          );
          // Decision 35 — record the wipe so log-based views drop older time.
          if (cleared.ok) {
            try { appendTimeLog(dirname(this.deps.boardPath), [{ type: 'history.cleared' }]); } catch { /* logging never blocks */ }
          }
          return cleared;
        }
        case 'cards':
        case 'hide':
        case 'unhide':
        case 'reset-cards':
          return analyticsCards(
            { ...aCtx, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) },
            command.sub,
            command.sub === 'hide' || command.sub === 'unhide' ? command.card : undefined,
            command.sub === 'cards' ? command.json : false,
          );
      }
    }

    // ── Decision 29 — log reads (renderer-required) ─────────────────────────
    if (command.kind === 'log') {
      if (!this.deps.cliDispatch) {
        return logRequiresRenderer(`log.${command.sub}`);
      }
      switch (command.sub) {
        case 'tail': {
          const tailOpts: Parameters<typeof logTail>[1] = {};
          if (command.limit !== undefined) tailOpts.limit = command.limit;
          if (command.json) tailOpts.json = command.json;
          return logTail(this.deps.cliDispatch, tailOpts);
        }
        case 'stats': return logStats(this.deps.cliDispatch, { json: command.json });
      }
    }

    if (command.kind === 'sfx') {
      if (!this.deps.cliDispatch) {
        return { ok: false, message: 'sfx requires an open renderer window', data: { exitCode: 2 } };
      }
      if (command.sub === 'play') {
        if (!command.clipId) return { ok: false, message: 'sfx play requires <clipId>' };
        return this.deps.cliDispatch('sfx.play', { clipId: command.clipId });
      }
      if (command.sub === 'stop') return this.deps.cliDispatch('sfx.stop', {});
      if (command.sub === 'list') return this.deps.cliDispatch('sfx.list', {});
    }

    // Decision 74 F22 — the recap reads stored data; only `recap show` needs the window.
    if (command.kind === 'recap' && command.sub !== 'show' && (!this.deps.cliDispatch || !this.deps.hasOpenRenderer())) {
      return recapFromFile(this.deps.boardPath, command.sub);
    }
    if (command.kind === 'finished' || command.kind === 'recap') {
      if (!this.deps.cliDispatch) {
        return { ok: false, message: `${command.kind} requires an open renderer window`, data: { exitCode: 2 } };
      }
      if (command.kind === 'finished' && command.sub === 'policy') {
        return this.deps.cliDispatch('finished.policy', { policy: command.policy });
      }
      return this.deps.cliDispatch(`${command.kind}.${command.sub}`, {});
    }

    if (command.kind === 'sound') {
      if (!this.deps.cliDispatch) {
        return { ok: false, message: 'sound requires an open renderer window', data: { exitCode: 2 } };
      }
      switch (command.sub) {
        case 'pack':
          if (!command.pack) return { ok: false, message: 'sound pack requires <id> (see: krnl sound list)' };
          return this.deps.cliDispatch('sound.pack', { pack: command.pack });
        case 'volume':
          if (command.volume === undefined || command.volume < 0 || command.volume > 100) {
            return { ok: false, message: 'sound volume requires a number from 0 to 100' };
          }
          return this.deps.cliDispatch('sound.volume', { volume: command.volume });
        case 'voice':
          if (command.volume === undefined || command.volume < 0 || command.volume > 100) {
            return { ok: false, message: 'sound voice requires a number from 0 to 100' };
          }
          return this.deps.cliDispatch('sound.voice', { volume: command.volume });
        case 'play':
          if (!command.moment) return { ok: false, message: 'sound play requires <moment> (see: krnl sound list)' };
          return this.deps.cliDispatch('sound.play', { moment: command.moment });
        default: return this.deps.cliDispatch(`sound.${command.sub}`, {});
      }
    }

    if (command.kind === 'radio') {
      if (!this.deps.cliDispatch) {
        return { ok: false, message: 'radio requires an open renderer window', data: { exitCode: 2 } };
      }
      switch (command.sub) {
        case 'play': return this.deps.cliDispatch('radio.play', command.preset !== undefined ? { preset: command.preset } : {});
        case 'remove':
          if (!command.preset) return { ok: false, message: 'radio remove requires <preset> (see: krnl radio list)' };
          return this.deps.cliDispatch('radio.remove', { preset: command.preset });
        case 'volume':
          if (command.volume === undefined || command.volume < 0 || command.volume > 100) {
            return { ok: false, message: 'radio volume requires a number from 0 to 100' };
          }
          return this.deps.cliDispatch('radio.volume', { volume: command.volume });
        default: return this.deps.cliDispatch(`radio.${command.sub}`, {});
      }
    }

    if (command.kind === 'pomo') {
      switch (command.sub) {
        case 'start':  return pomoStart(command.label, command.minutes);
        case 'stop':   return pomoStop(command.at);
        case 'break':  return pomoBreak();
        case 'extend': return pomoExtend();
        case 'pause':  return pomoPause();
        case 'resume': return pomoResume();
        case 'discard': return pomoDiscard();
        case 'tag':
        case 'retag': {
          const tagCtx = {
            boardPath: this.deps.boardPath,
            ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
          };
          return command.sub === 'tag'
            ? pomoTag(tagCtx, command.ref)
            : pomoRetag(tagCtx, command.segmentId, command.ref, { text: command.text, tag: command.tag });
        }
        case 'delete-segment': {
          const segCtx = {
            boardPath: this.deps.boardPath,
            ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
          };
          return pomoDeleteSegmentCmd(segCtx, command.segmentId);
        }
        case 'segment':
        case 'add': {
          const editCtx = {
            boardPath: this.deps.boardPath,
            ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
          };
          return command.sub === 'segment'
            ? pomoEditSegmentCmd(editCtx, command.segmentId, command.start, command.end)
            : pomoAddSegmentCmd(editCtx, command.start, command.end, command.ref, command.text, command.tag);
        }
        case 'segments': {
          const segOpts: Parameters<typeof pomoSegments>[1] = { json: command.json };
          if (command.date !== undefined) segOpts.date = command.date;
          return pomoSegments({ boardPath: this.deps.boardPath }, segOpts);
        }
        case 'status': return pomoStatus();
        case 'config': {
          const cfgOpts: Parameters<typeof pomoConfig>[0] = {};
          if (command.session !== undefined) cfgOpts.session = command.session;
          if (command.short !== undefined) cfgOpts.short = command.short;
          if (command.long !== undefined) cfgOpts.long = command.long;
          if (command.every !== undefined) cfgOpts.every = command.every;
          if (command.face !== undefined) cfgOpts.face = command.face;
          if (command.countStopped !== undefined) cfgOpts.countStopped = command.countStopped;
          if (command.mode !== undefined) cfgOpts.mode = command.mode;
          const res = pomoConfig(cfgOpts);
          // The file-path variant writes board.json directly; tell the
          // renderer to reload or its next save would revert the change.
          if (res.ok && Object.keys(cfgOpts).length > 0) this.deps.onBoardChanged?.();
          return res;
        }
      }
    }

    if (command.kind === 'habit') {
      const ctx: habit.HabitCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
        ...(this.deps.cliDispatch ? { cliDispatch: this.deps.cliDispatch } : {}),
      };
      switch (command.sub) {
        case 'add':    return habit.cliAdd(ctx, command.name);
        case 'done':   return habit.cliDone(ctx, command.name, command.date);
        case 'undo':   return habit.cliUndo(ctx, command.name, command.date);
        case 'streak': return habit.cliStreak(ctx, command.name);
        case 'color':  return habit.cliColor(ctx, command.name, command.color);
        case 'remove': return habit.cliRemove(ctx, command.name);
        case 'view':   return habit.cliView(ctx, command.view);
        case 'list':   return habit.cliList(ctx, command.json);
        // Decision 29 — new habit subcommands
        case 'rename':     return habit.cliRename(ctx, command.ref, command.newName);
        case 'icon':       return habit.cliIcon(ctx, command.ref, command.icon, command.clear);
        case 'icons':      return habit.cliIcons(command.words);
        case 'note':       return habit.cliNote(ctx, command.ref, command.text, command.clear);
        case 'schedule':   return habit.cliSchedule(ctx, command.ref, command.scheduleKind, command.days, command.at, command.durationMin, command.invalidDays);
        case 'unschedule': return habit.cliUnschedule(ctx, command.ref);
        case 'archive':    return habit.cliArchive(ctx, command.ref);
        case 'unarchive':  return habit.cliUnarchive(ctx, command.ref);
        case 'target':     return habit.cliTarget(ctx, command.ref, command.value);
        case 'amount':     return habit.cliAmount(ctx, command.ref, command.value, command.unit);
        case 'count':      return habit.cliCount(ctx, command.ref, command.value, command.on);
        case 'rest':       return habit.cliRest(ctx, command.ref, command.on, command.to, command.off);
        case 'show':       return habit.cliShow(ctx, command.ref, command.json);
        case 'pin':        return habit.cliPin(ctx, command.ref);
        case 'unpin':      return habit.cliUnpin(ctx, command.ref);
        case 'kind':       return habit.cliKind(ctx, command.ref, command.habitKind);
      }
    }

    // Decision 39 — routines live on the habit mother.
    if (command.kind === 'routine') {
      const ctx: habit.HabitCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
        ...(this.deps.cliDispatch ? { cliDispatch: this.deps.cliDispatch } : {}),
      };
      switch (command.sub) {
        case 'add':     return habit.cliRoutineAdd(ctx, command.name, command.days, command.at, command.forMin, command.on, command.to);
        case 'dates':   return habit.cliRoutineDates(ctx, command.ref, command.on, command.to);
        case 'list':    return habit.cliRoutineList(ctx, command.json);
        case 'skip':    return habit.cliRoutineSkip(ctx, command.ref, command.on);
        case 'unskip':  return habit.cliRoutineUnskip(ctx, command.ref, command.on);
        case 'end':     return habit.cliRoutineEnd(ctx, command.ref, command.on);
        case 'move':    return habit.cliRoutineMove(ctx, command.ref, command.on, command.at);
        case 'restart': return habit.cliRoutineRestart(ctx, command.ref);
        case 'delete': return habit.cliRemove(ctx, command.ref, { onlyRoutine: true });
        case 'remind':  return habit.cliRoutineRemind(ctx, command.ref, command.value);
      }
    }

    if (command.kind === 'todo') {
      const ctx: todo.TodoCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      };
      switch (command.sub) {
        case 'add':   return todo.todoAdd(ctx, command.text, command.tag);
        case 'check': return todo.todoCheck(ctx, command.id);
        case 'list':  return todo.todoList(ctx, command.json, command.scope);
        case 'tag':   return todo.todoTag(ctx, command.ref, command.tag);
        case 'due':   return todo.todoDue(ctx, command.ref, command.when);
        case 'when':  return todo.todoWhen(ctx, command.ref, command.day, command.time);
        case 'drop':   return todo.todoDropCmd(ctx, command.ref, false);
        case 'undrop': return todo.todoDropCmd(ctx, command.ref, true);
        case 'tags': {
          const opts: Parameters<typeof todo.todoTags>[1] = { json: command.json };
          if (command.action !== undefined) opts.action = command.action;
          if (command.label !== undefined) opts.label = command.label;
          if (command.keywords !== undefined) opts.keywords = command.keywords;
          if (command.color !== undefined) opts.color = command.color;
          return todo.todoTags(ctx, opts);
        }
        case 'archive':       return todo.todoArchive(ctx);
        case 'clear-archive': return todo.todoClearArchive(ctx);
      }
    }

    if (command.kind === 'task') {
      const ctx: task.TaskCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      };
      switch (command.sub) {
        case 'list':    return task.taskList(ctx, command.todoId, command.json);
        case 'add':     return task.taskAdd(ctx, command.todoId, command.text, command.durationMin, command.frame);
        case 'edit':    return task.taskEdit(ctx, command.id, command.text);
        case 'toggle':  return task.taskToggle(ctx, command.id, command.at);
        case 'archive': return task.taskArchive(ctx, command.id, command.undo);
        case 'delete':  return task.taskDelete(ctx, command.id);
        case 'pomo':    return task.taskStartPomo(ctx, command.id);
        case 'subtask':    return task.taskSubtask(ctx, command.parentId, command.text);
        case 'duration':   return task.taskDuration(ctx, command.id, command.minutes);
        case 'sibling':    return task.taskSibling(ctx, command.id);
        case 'parallel':   return command.with !== undefined
          ? task.taskParallelWith(ctx, command.id, command.with)
          : task.taskParallel(ctx, command.id);
        case 'reset-pomo': return task.taskResetPomo(ctx, command.id);
        case 'chain':      return task.taskChain(ctx, command.refs);
        case 'schedule':   return task.taskSchedule(ctx, command.id, command.at, command.durationMin);
        case 'unschedule': return task.taskUnschedule(ctx, command.id);
        case 'remind':     return task.taskRemind(ctx, command.ref, command.value);
        case 'color':      return task.taskColor(ctx, command.ref, command.value);
        case 'addNext':    return task.taskAddNext(ctx, command.sourceRef, command.text, command.durationMin);
        // Decision 29 — kind + note
        case 'kind': return task.taskKind(ctx, command.ref, command.taskKind);
        case 'note': return task.taskNote(ctx, command.ref, command.text, command.clear);
      }
    }

    if (command.kind === 'cal') {
      const ctx: calCmd.CalCtx = { boardPath: this.deps.boardPath };
      if (command.sub === 'show') {
        return calCmd.calShow(ctx, command.from, command.to, command.json);
      }
      if (command.sub === 'search') {
        return calCmd.calSearch(ctx, command.query, command.json);
      }
      if (command.sub === 'goto') {
        return calCmd.calGoto(
          { ...ctx, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) },
          command.query,
        );
      }
      if (command.sub === 'zoom') {
        return calCmd.calZoom(
          { ...ctx, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) },
          command.zoom,
        );
      }
      if (command.sub === 'direction') {
        return calCmd.calDirection(
          { ...ctx, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) },
          command.direction,
          command.json,
        );
      }
      if (command.sub === 'lineup') {
        return calCmd.calLineup(
          { ...ctx, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) },
          command.refs,
          command.json,
        );
      }
      if (command.sub === 'layers') {
        return calCmd.calLayers(
          { ...ctx, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) },
          command.layer,
          command.on,
          command.json,
        );
      }
      // Decision 64 — other calendars.
      if (command.sub === 'link' || command.sub === 'links' || command.sub === 'unlink' || command.sub === 'sync' || command.sub === 'export' || command.sub === 'import' || command.sub === 'account' || command.sub === 'signout' || command.sub === 'accounts') {
        const lctx: calLinks.CalLinkCtx = {
          boardPath: this.deps.boardPath,
          ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
          ...(this.deps.calendars ? { calendars: this.deps.calendars } : {}),
        };
        switch (command.sub) {
          case 'link':
            if (command.mode === 'ics') return calLinks.calLinkAdd(lctx, command.target, command.name, command.color, command.json);
            if (command.mode === 'check') return calLinks.calLinkCheck(lctx, command.target, command.json);
            if (command.mode === 'set') return calLinks.calLinkSet(lctx, command.target, command.name, command.color, command.on);
            return { ok: false, message: 'cal link ics <address> | cal link check <address> | cal link set <calendar> …' };
          case 'account': return calLinks.calLinkAccount(lctx, command.mode, command.server, command.user, command.password, command.calendars, command.send, command.json);
          case 'signout': return calLinks.calSignOut(lctx, command.ref);
          case 'accounts': return calLinks.calAccounts(lctx, command.json);
          case 'links': return calLinks.calLinksList(lctx, command.json);
          case 'unlink': return calLinks.calUnlink(lctx, command.ref);
          case 'sync': return calLinks.calSync(lctx, command.ref);
          case 'export': return calLinks.calExport(lctx, command.out);
          case 'import': return calLinks.calImport(lctx, command.file, command.dryRun, command.json);
        }
      }
      if (command.sub === 'view') {
        return calCmd.calView(
          { ...ctx, ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}) },
          command.view,
          command.date,
        );
      }
    }

    if (command.kind === 'media' && (command.sub === 'resize' || command.sub === 'page')) {
      const res = command.sub === 'resize'
        ? mediaResize(command.id, command.w, command.h)
        : mediaPage(command.id, command.page);
      if (res.ok) this.deps.onBoardChanged?.();
      return res;
    }
    if (command.kind === 'media') {
      const res = command.sub === 'add' ? mediaAdd(command.url, command.at) : mediaList(command.json);
      if (command.sub === 'add' && res.ok) this.deps.onBoardChanged?.();
      return res;
    }

    if (command.kind === 'draw') {
      const dCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      };
      switch (command.sub) {
        case 'list':   return drawList(dCtx, command.json);
        case 'clear':  return drawClear(dCtx);
        case 'delete': return drawDelete(dCtx, command.id);
        case 'stroke': return drawStroke(dCtx, { points: command.points, tool: command.tool, color: command.color, size: command.size });
      }
    }

    // Decision 80 — the boards of the one plan, and cards on several boards.
    if (command.kind === 'boards' || command.kind === 'card') {
      const bsCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      };
      if (command.kind === 'card') {
        return command.sub === 'show' ? cardShow(bsCtx, command.ref, command.board) : cardHide(bsCtx, command.ref, command.board);
      }
      switch (command.sub) {
        case 'list':   return boardList(bsCtx, command.json);
        case 'new':    return boardNew(bsCtx, command.name);
        case 'switch': return boardSwitch(bsCtx, command.ref);
        case 'rename': return boardRename(bsCtx, command.ref, command.name);
        case 'delete': return boardDelete(bsCtx, command.ref);
      }
    }

    if (command.kind === 'canvas') {
      const cCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      };
      switch (command.sub) {
        case 'list':   return canvasList(cCtx, command.json);
        case 'add':    return canvasAdd(cCtx, command.name);
        case 'switch': return canvasSwitch(cCtx, command.ref);
        case 'rename': return canvasRename(cCtx, command.ref, command.name);
        case 'delete': return canvasDelete(cCtx, command.ref);
      }
    }

    // ── Decision 35 — durable time log reads (time-log F13) ──────────────────
    if (command.kind === 'time') {
      const tCtx = { boardPath: this.deps.boardPath };
      if (command.sub === 'rename') {
        return pomoRenameNameCmd({
          boardPath: this.deps.boardPath,
          ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
        }, command.from, command.to, command.tag);
      }
      return command.sub === 'log'
        ? timeLog(tCtx, { from: command.from, to: command.to, json: command.json })
        : timeReport(tCtx, { month: command.month, by: command.by, json: command.json });
    }

    if (command.kind === 'clock') {
      const ctx: clockCmd.ClockCtx = {
        boardPath: this.deps.boardPath,
        ...(this.deps.onBoardChanged ? { onBoardChanged: this.deps.onBoardChanged } : {}),
      };
      switch (command.sub) {
        case 'day':  return clockCmd.clockDay(ctx, command.arg);
        case 'show': return clockCmd.clockShow(ctx, command.json);
        case 'dial': return clockCmd.clockDial(ctx, command.arg);
        case 'half': return clockCmd.clockHalf(ctx, command.arg);
        case 'now':  return clockCmd.clockNow(ctx);
        case 'week': return clockCmd.clockWeek(ctx, command.arg);
      }
    }

    // text + image commands route through main/boardIo.ts directly via the
    // KRNL0_BOARD_DIR env (set by handlers.ts at module load). Convergence
    // with the habit/todo/task ctx-passing pattern is a future refactor.
    if (command.kind === 'text') {
      switch (command.sub) {
        case 'add':    return textAdd(command.text, command.at, command.near, command.look);
        case 'set':    return textSet(command.id, command.text);
        case 'resize': return textResize(command.id, command.w, command.h);
        case 'look':   return textLook(command.id, command.look);
        case 'rotate': return textRotate(command.id, command.deg);
        case 'format': return textFormatCli(command.id, command.args);
      }
    }

    if (command.kind === 'image') {
      switch (command.sub) {
        case 'add':     return imageAdd(command.path, command.at, command.near);
        case 'replace': return imageReplace(command.id, command.path);
        case 'resize':  return imageResize(command.id, command.w, command.h);
        case 'clear':   return imageClear(command.id);
      }
    }

    // Parsed but not wired to an implementation yet (e.g. node add, say,
    // hear). Report failure so scripts and Codex don't assume it ran.
    return {
      ok: false,
      message: `'${argv.slice(0, 2).join(' ')}' is not implemented yet.`,
      data: command,
    };
  }
}

