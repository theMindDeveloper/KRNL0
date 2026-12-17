export type SysCommand =
  | { kind: 'health'; sub: string | undefined; args: string[] }
  | { kind: 'coach'; sub: string | undefined; args: string[] }
  // Audit #52 — window actions that had no command (commands/window.ts).
  | { kind: 'window'; sub: 'list'; json: boolean }
  | { kind: 'window'; sub: 'show' | 'hide'; name: string | undefined }
  | { kind: 'window'; sub: 'swap'; a: string | undefined; b: string | undefined }
  | { kind: 'window'; sub: 'move'; name: string | undefined; side: string | undefined; target: string | undefined }
  | { kind: 'window'; sub: 'size'; name: string | undefined; width: number | undefined; height: number | undefined }
  | { kind: 'window'; sub: 'preset'; name: string | undefined }
  | { kind: 'pomoLabel'; text: string | undefined; tag: string | undefined }
  | { kind: 'analyticsSet'; view: string | undefined; range: number | undefined; metric: string | undefined; year: number | undefined; chapter?: string | undefined; chart?: string | undefined; compare?: string | undefined; offset?: number | undefined; emphasis?: string | undefined }
  | { kind: 'mediaTitle'; id: string | undefined; title: string | undefined }
  | { kind: 'imageAlt'; id: string | undefined; alt: string | undefined }
  | { kind: 'board'; sub: 'show' | 'summary' | 'stats'; json: boolean }
  | { kind: 'board'; sub: 'save' | 'load'; path: string | undefined }
  | { kind: 'node'; sub: 'list'; nodeKind: string | undefined; motherOnly: boolean; childOnly: boolean; json: boolean }
  | { kind: 'node'; sub: 'read'; id: string | undefined; json: boolean }
  | { kind: 'node'; sub: 'remove'; id: string | undefined; force: boolean }
  | { kind: 'node'; sub: 'set-position'; id: string | undefined; x: number | undefined; y: number | undefined }
  | { kind: 'node'; sub: 'add'; nodeKind: string | undefined; at: { x: number; y: number } | undefined }
  | { kind: 'pomo'; sub: 'stop' | 'status' | 'break' | 'extend' | 'pause' | 'resume' | 'discard'; at?: string }
  | { kind: 'pomo'; sub: 'start'; label: string | undefined; minutes: number | undefined }
  | { kind: 'pomo'; sub: 'tag'; ref: string | undefined }
  | { kind: 'pomo'; sub: 'retag'; segmentId: string | undefined; ref: string | undefined; text?: string | undefined; tag?: string | undefined }
  | { kind: 'pomo'; sub: 'delete-segment'; segmentId: string | undefined }
  | { kind: 'pomo'; sub: 'segment'; segmentId: string | undefined; start: string | undefined; end: string | undefined }
  | { kind: 'pomo'; sub: 'add'; start: string | undefined; end: string | undefined; ref: string | undefined; text: string | undefined; tag?: string | undefined }
  | { kind: 'pomo'; sub: 'segments'; date: string | undefined; json: boolean }
  | { kind: 'todo'; sub: 'list'; json: boolean; scope: 'today' | 'done' | 'archived' | 'all' }
  | { kind: 'todo'; sub: 'tag'; ref: string | undefined; tag: string | undefined }
  | { kind: 'todo'; sub: 'due'; ref: string | undefined; when: string | undefined }
  | { kind: 'todo'; sub: 'when'; ref: string | undefined; day: string | undefined; time: string | undefined }
  | { kind: 'todo'; sub: 'drop' | 'undrop'; ref: string | undefined }
  | { kind: 'todo'; sub: 'tags'; action: string | undefined; label: string | undefined; keywords: string | undefined; color: string | undefined; json: boolean }
  | { kind: 'todo'; sub: 'archive' | 'clear-archive' }
  | { kind: 'todo'; sub: 'check'; id: string | undefined }
  | { kind: 'todo'; sub: 'add'; text: string | undefined; tag: string | undefined }
  | { kind: 'task'; sub: 'list'; todoId: string | undefined; json: boolean }
  | { kind: 'task'; sub: 'add'; todoId: string | undefined; text: string | undefined; durationMin: number | undefined; frame?: string }
  | { kind: 'task'; sub: 'edit'; id: string | undefined; text: string | undefined }
  | { kind: 'task'; sub: 'toggle'; id: string | undefined; at?: string }
  | { kind: 'task'; sub: 'archive'; id: string | undefined; undo: boolean }
  | { kind: 'task'; sub: 'delete'; id: string | undefined }
  | { kind: 'task'; sub: 'pomo'; id: string | undefined }
  | { kind: 'task'; sub: 'subtask'; parentId: string | undefined; text: string | undefined }
  | { kind: 'task'; sub: 'duration'; id: string | undefined; minutes: number | undefined }
  | { kind: 'task'; sub: 'sibling'; id: string | undefined }
  | { kind: 'task'; sub: 'parallel'; id: string | undefined; with?: string | undefined }
  | { kind: 'task'; sub: 'reset-pomo'; id: string | undefined }
  | { kind: 'task'; sub: 'chain'; refs: string[] }
  | { kind: 'task'; sub: 'schedule'; id: string | undefined; at: string | undefined; durationMin: number | undefined }
  | { kind: 'task'; sub: 'unschedule'; id: string | undefined }
  | { kind: 'task'; sub: 'remind'; ref: string | undefined; value: string | undefined }
  | { kind: 'task'; sub: 'color'; ref: string | undefined; value: string | undefined }
  | { kind: 'task'; sub: 'addNext'; sourceRef: string | undefined; text: string | undefined; durationMin: number | undefined }
  | { kind: 'cal'; sub: 'show'; from: string | undefined; to: string | undefined; json: boolean }
  | { kind: 'cal'; sub: 'view'; view: string | undefined; date: string | undefined }
  | { kind: 'clock'; sub: 'day'; arg: string | undefined }
  | { kind: 'clock'; sub: 'show'; json: boolean }
  | { kind: 'clock'; sub: 'dial'; arg: string | undefined }
  | { kind: 'clock'; sub: 'half'; arg: string | undefined }
  | { kind: 'clock'; sub: 'now' }
  | { kind: 'clock'; sub: 'week'; arg: string | undefined }
  | { kind: 'cal'; sub: 'zoom'; zoom: number | undefined }
  | { kind: 'cal'; sub: 'direction'; direction: string | undefined; json: boolean }
  | { kind: 'cal'; sub: 'search'; query: string; json: boolean }
  | { kind: 'cal'; sub: 'goto'; query: string }
  | { kind: 'cal'; sub: 'layers'; layer: string | undefined; on: string | undefined; json: boolean }
  | { kind: 'cal'; sub: 'lineup'; refs: string[]; json: boolean }
  // Decision 64 — other calendars (calendar-sync F21)
  | { kind: 'cal'; sub: 'link'; mode: 'ics' | 'check' | 'set' | undefined; target: string | undefined; name: string | undefined; color: string | undefined; on: boolean | undefined; json: boolean }
  | { kind: 'cal'; sub: 'account'; mode: 'apple' | 'caldav' | 'google'; server: string | undefined; user: string | undefined; password: string | undefined; calendars: string | undefined; send: boolean; json: boolean }
  | { kind: 'cal'; sub: 'signout'; ref: string | undefined }
  | { kind: 'cal'; sub: 'accounts'; json: boolean }
  | { kind: 'cal'; sub: 'links'; json: boolean }
  | { kind: 'cal'; sub: 'unlink'; ref: string | undefined }
  | { kind: 'cal'; sub: 'sync'; ref: string | undefined }
  | { kind: 'cal'; sub: 'export'; out: string | undefined }
  | { kind: 'cal'; sub: 'import'; file: string | undefined; dryRun: boolean; json: boolean }
  // Decision 35 — durable time log reads (time-log F13)
  | { kind: 'time'; sub: 'log'; from: string | undefined; to: string | undefined; json: boolean }
  | { kind: 'time'; sub: 'report'; month: string | undefined; by: string | undefined; json: boolean }
  | { kind: 'time'; sub: 'rename'; from: string | undefined; to: string | undefined; tag?: string | undefined }
  | { kind: 'draw'; sub: 'list'; json: boolean }
  | { kind: 'media'; sub: 'add'; url: string | undefined; at: { x: number; y: number } | undefined }
  | { kind: 'media'; sub: 'list'; json: boolean }
  | { kind: 'media'; sub: 'resize'; id: string | undefined; w: number | undefined; h: number | undefined }
  | { kind: 'media'; sub: 'page'; id: string | undefined; page: number | undefined }
  | { kind: 'draw'; sub: 'stroke'; points: string | undefined; tool: string | undefined; color: string | undefined; size: number | undefined }
  | { kind: 'analytics'; sub: 'clear-history'; yes: boolean }
  | { kind: 'draw'; sub: 'clear' }
  | { kind: 'boards'; sub: 'list'; json: boolean }
  | { kind: 'boards'; sub: 'new'; name: string | undefined; copyHabits: boolean }
  | { kind: 'boards'; sub: 'switch' | 'delete'; ref: string | undefined }
  | { kind: 'boards'; sub: 'rename'; ref: string | undefined; name: string | undefined }
  | { kind: 'card'; sub: 'show' | 'hide'; ref: string | undefined; board: string | undefined }
  | { kind: 'canvas'; sub: 'list'; json: boolean }
  | { kind: 'canvas'; sub: 'add'; name: string | undefined }
  | { kind: 'canvas'; sub: 'switch' | 'delete'; ref: string | undefined }
  | { kind: 'canvas'; sub: 'rename'; ref: string | undefined; name: string | undefined }
  | { kind: 'draw'; sub: 'delete'; id: string | undefined }
  | { kind: 'habit'; sub: 'add' | 'streak' | 'remove'; name: string | undefined }
  | { kind: 'habit'; sub: 'done' | 'undo'; name: string | undefined; date: string | undefined }
  | { kind: 'habit'; sub: 'color'; name: string | undefined; color: string | undefined }
  | { kind: 'habit'; sub: 'view'; view: string | undefined }
  | { kind: 'habit'; sub: 'list'; json: boolean }
  | { kind: 'edge'; sub: 'list'; json: boolean }
  | { kind: 'edge'; sub: 'remove'; id: string | undefined }
  | { kind: 'edge'; sub: 'add'; from: string | undefined; to: string | undefined }
  | { kind: 'edge'; sub: 'enable' | 'disable'; id: string | undefined }
  | { kind: 'edge'; sub: 'label'; id: string | undefined; label: string }
  | { kind: 'info'; json: boolean }
  | { kind: 'update'; sub: 'status' | 'check'; json: boolean }
  | { kind: 'update'; sub: 'install' | 'open' }
  | { kind: 'update'; sub: 'skill'; check: boolean }
  | { kind: 'backup'; sub: 'list'; json: boolean }
  | { kind: 'backup'; sub: 'now' }
  | { kind: 'backup'; sub: 'restore'; id: string | undefined }
  | { kind: 'sync'; sub: 'status'; json: boolean }
  | { kind: 'sync'; sub: 'connect'; address: string | undefined }
  | { kind: 'sync'; sub: 'pair'; password: string | undefined; code: string | undefined }
  | { kind: 'sync'; sub: 'disconnect' | 'retry' }
  | { kind: 'sync'; sub: 'server'; json: boolean }
  | { kind: 'sync'; sub: 'history'; board: string | undefined; json: boolean }
  | { kind: 'sync'; sub: 'restore'; rev: number | undefined; board: string | undefined }
  // Decision 69 — the Views API
  | { kind: 'view'; view: string | undefined; board: string | undefined; json: boolean }
  | { kind: 'service-key'; sub: 'list'; json: boolean }
  | { kind: 'service-key'; sub: 'add'; name: string | undefined; views: string | undefined; board: string | undefined }
  | { kind: 'service-key'; sub: 'remove'; id: string | undefined }
  | { kind: 'mini'; sub: 'status'; json: boolean }
  | { kind: 'mini'; sub: 'show' | 'hide' | 'on' | 'off' }
  | { kind: 'mini'; sub: 'look'; look: string | undefined }
  // Decision 38 — launch experience
  | { kind: 'whatsnew'; sub: 'print'; json: boolean }
  | { kind: 'whatsnew'; sub: 'show' }
  | { kind: 'feedback'; title: string; feedbackKind: string | undefined; link: boolean }
  | { kind: 'catchup'; sub: 'print'; json: boolean }
  | { kind: 'catchup'; sub: 'show' }
  | { kind: 'share'; sub: 'streak'; habit: string | undefined }
  | { kind: 'share'; sub: 'sessions' }
  | { kind: 'share'; sub: 'list'; json: boolean }
  | { kind: 'app'; sub: 'status' | 'backups'; json: boolean }
  | { kind: 'app'; sub: 'celebrations'; on: boolean | undefined }
  | { kind: 'app'; sub: 'ai-tools'; on: boolean | undefined }
  | { kind: 'settings'; sub: 'show'; json: boolean }
  | { kind: 'settings'; sub: 'mode'; mode: string | undefined }
  | { kind: 'settings'; sub: 'layout'; layout: string | undefined }
  | { kind: 'settings'; sub: 'station-layout'; preset: string | undefined }
  | { kind: 'settings'; sub: 'grid'; value: string | undefined }
  | { kind: 'settings'; sub: 'clock-seconds'; value: string | undefined }
  | { kind: 'text'; sub: 'add'; text: string | undefined; at: { x: number; y: number } | undefined; near: string | undefined; look: { kind: string; color?: string } | undefined }
  | { kind: 'text'; sub: 'set'; id: string | undefined; text: string | undefined }
  | { kind: 'text'; sub: 'resize'; id: string | undefined; w: number | undefined; h: number | undefined }
  | { kind: 'text'; sub: 'look'; id: string | undefined; look: { kind: string; color?: string } | undefined }
  | { kind: 'text'; sub: 'rotate'; id: string | undefined; deg: number | undefined }
  | { kind: 'text'; sub: 'format'; id: string | undefined; args: string[] }
  | { kind: 'image'; sub: 'add'; path: string | undefined; at: { x: number; y: number } | undefined; near: string | undefined }
  | { kind: 'image'; sub: 'replace'; id: string | undefined; path: string | undefined }
  | { kind: 'image'; sub: 'resize'; id: string | undefined; w: number | undefined; h: number | undefined }
  | { kind: 'image'; sub: 'clear'; id: string | undefined }
  | { kind: 'term'; sub: 'setTitle'; title: string | undefined }
  | { kind: 'term'; sub: 'setFontSize'; fontSize: number | undefined }
  | { kind: 'term'; sub: 'clear' }
  | { kind: 'term'; sub: 'setShell'; shell: string | undefined }
  | { kind: 'term'; sub: 'claude'; bypass: boolean }
  | { kind: 'show'; sub: 'clear' }
  | { kind: 'show'; sub: 'target'; scope: 'auto' | 'plan' | 'node' | 'day' | 'ui'; ref: string; note: string | undefined; seconds: number | undefined }
  | { kind: 'tour'; sub: 'list' }
  | { kind: 'tour'; sub: 'start'; id: string | undefined }
  | { kind: 'node'; sub: 'move'; id: string | undefined; to: { x: number; y: number } | undefined }
  | { kind: 'viewport'; sub: 'pan'; dx: number | undefined; dy: number | undefined }
  | { kind: 'viewport'; sub: 'zoom'; factor: number | undefined }
  | { kind: 'viewport'; sub: 'show'; json: boolean }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'marquee'; rect: { x1: number; y1: number; x2: number; y2: number } | undefined; delete: boolean }
  | { kind: 'theme'; sub: 'set'; value: string | undefined }
  | { kind: 'version' }
  | { kind: 'whoami' }
  | { kind: 'say'; text: string }
  | { kind: 'hear' }
  | { kind: 'sfx'; sub: 'play'; clipId: string | undefined }
  | { kind: 'sfx'; sub: 'stop' }
  | { kind: 'sfx'; sub: 'list' }
  | { kind: 'finished'; sub: 'status' | 'show' | 'hide' }
  | { kind: 'finished'; sub: 'policy'; policy: string }
  | { kind: 'recap'; sub: 'today' | 'yesterday' | 'week' | 'show' }
  | { kind: 'sound'; sub: 'status' | 'list' | 'on' | 'off' }
  | { kind: 'sound'; sub: 'pack'; pack: string | undefined }
  | { kind: 'sound'; sub: 'volume' | 'voice'; volume: number | undefined }
  | { kind: 'sound'; sub: 'play'; moment: string | undefined }
  | { kind: 'radio'; sub: 'list' | 'status' | 'stop' }
  | { kind: 'radio'; sub: 'play'; preset: string | undefined }
  | { kind: 'radio'; sub: 'remove'; preset: string | undefined }
  | { kind: 'radio'; sub: 'volume'; volume: number | undefined }
  | { kind: 'help'; group: string | undefined; sub: string | undefined }
  // Decision 29 — new commands
  | { kind: 'task'; sub: 'kind'; ref: string | undefined; taskKind: 'focus' | 'event' | undefined }
  | { kind: 'task'; sub: 'note'; ref: string | undefined; text: string | undefined; clear: boolean }
  | { kind: 'habit'; sub: 'rename'; ref: string | undefined; newName: string | undefined }
  | { kind: 'habit'; sub: 'icon'; ref: string | undefined; icon: string | undefined; clear: boolean }
  | { kind: 'habit'; sub: 'icons'; words: string }
  | { kind: 'habit'; sub: 'note'; ref: string | undefined; text: string | undefined; clear: boolean }
  | {
      kind: 'habit';
      sub: 'schedule';
      ref: string | undefined;
      scheduleKind: 'daily' | 'weekly' | 'weekdays';
      days: number[] | undefined;
      /** Set to a non-empty string describing the invalid token when strict CSV parsing fails. */
      invalidDays: string | undefined;
      at: string | undefined;
      durationMin: number | undefined;
    }
  | { kind: 'habit'; sub: 'unschedule'; ref: string | undefined }
  | { kind: 'habit'; sub: 'archive'; ref: string | undefined }
  | { kind: 'habit'; sub: 'unarchive'; ref: string | undefined }
  | { kind: 'habit'; sub: 'target'; ref: string | undefined; value: string | undefined }
  | { kind: 'habit'; sub: 'amount'; ref: string | undefined; value: string | undefined; unit: string | undefined }
  | { kind: 'habit'; sub: 'count'; ref: string | undefined; value: string | undefined; on: string | undefined }
  | { kind: 'habit'; sub: 'rest'; ref: string | undefined; on: string | undefined; to: string | undefined; off: boolean }
  | { kind: 'habit'; sub: 'show'; ref: string | undefined; json: boolean }
  | { kind: 'habit'; sub: 'pin'; ref: string | undefined }
  | { kind: 'habit'; sub: 'unpin'; ref: string | undefined }
  | { kind: 'habit'; sub: 'kind'; ref: string | undefined; habitKind: string | undefined }
  | { kind: 'routine'; sub: 'add'; name: string | undefined; days: string | undefined; at: string | undefined; forMin: number | undefined; on?: string | undefined; to?: string | undefined }
  | { kind: 'routine'; sub: 'dates'; ref: string | undefined; on: string | undefined; to: string | undefined }
  | { kind: 'routine'; sub: 'list'; json: boolean }
  | { kind: 'routine'; sub: 'skip' | 'unskip' | 'end'; ref: string | undefined; on: string | undefined }
  | { kind: 'routine'; sub: 'move'; ref: string | undefined; on: string | undefined; at: string | undefined }
  | { kind: 'routine'; sub: 'restart' | 'delete'; ref: string | undefined }
  | { kind: 'routine'; sub: 'remind'; ref: string | undefined; value: string | undefined }
  | { kind: 'pomo'; sub: 'config'; session: number | undefined; short: number | undefined; long: number | undefined; every: number | undefined; face: string | undefined; countStopped: boolean | undefined; mode?: string | undefined }
  | {
      kind: 'frame';
      sub: 'add';
      label: string | undefined;
      at: { x: number; y: number } | undefined;
      w: number | undefined;
      h: number | undefined;
      tint: string | undefined;
      near: string | undefined;
    }
  | { kind: 'arrange'; sub: 'check'; board: string | undefined; json: boolean }
  | { kind: 'arrange'; sub: 'show'; positions: boolean; board: string | undefined; json: boolean }
  | { kind: 'arrange'; sub: 'picture'; frame: string | undefined; board: string | undefined; json: boolean }
  | { kind: 'arrange'; sub: 'plan'; plan: string | undefined; file: string | undefined; dry: boolean; board: string | undefined; json: boolean }
  | { kind: 'arrange'; sub: 'tidy'; frames: string[]; all: boolean; topics: boolean; dry: boolean; board: string | undefined; json: boolean }
  | { kind: 'arrange'; sub: 'put'; refs: string[]; frame: string | undefined; out: boolean; board: string | undefined; json: boolean }
  | { kind: 'frame'; sub: 'label'; ref: string | undefined; label: string | undefined }
  | { kind: 'frame'; sub: 'resize'; ref: string | undefined; w: number | undefined; h: number | undefined }
  | { kind: 'frame'; sub: 'tint'; ref: string | undefined; tint: string | undefined }
  | { kind: 'frame'; sub: 'list'; json: boolean }
  | { kind: 'frame'; sub: 'contents'; ref: string | undefined; json: boolean }
  | { kind: 'frame'; sub: 'fit'; ref: string | undefined; padding: number | undefined }
  | { kind: 'analytics'; sub: 'show'; view: string | undefined; range: number | undefined; metric: string | undefined; json: boolean }
  | { kind: 'analytics'; sub: 'totals'; range: number | undefined; json: boolean }
  | { kind: 'analytics'; sub: 'streaks'; json: boolean }
  | { kind: 'analytics'; sub: 'open' | 'close' | 'toggle' }
  | { kind: 'analytics'; sub: 'summary'; range: number | undefined; json: boolean }
  | { kind: 'analytics'; sub: 'cards'; json: boolean }
  | { kind: 'analytics'; sub: 'hide' | 'unhide'; card: string | undefined }
  | { kind: 'analytics'; sub: 'reset-cards' }
  // Decision 74 — the read standard (flags parsed in commands/analyticsReads.ts).
  | { kind: 'analytics'; sub: 'read'; read: string; args: string[] }
  | { kind: 'log'; sub: 'tail'; limit: number | undefined; json: boolean }
  | { kind: 'log'; sub: 'stats'; json: boolean }
  | { kind: 'theme'; sub: 'show'; json: boolean }
  // ADR 0009 — frame styles
  | { kind: 'theme'; sub: 'frames'; json: boolean }
  | { kind: 'theme'; sub: 'frame'; value: string | undefined }
  | { kind: 'theme'; sub: 'accent'; value: string | undefined }
  | { kind: 'theme'; sub: 'font'; value: string | undefined }
  | { kind: 'invalid'; message: string }
;

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  // `--label --minutes 5`: a flag with no value must not swallow the next flag.
  return v !== undefined && v.startsWith('--') ? undefined : v;
}

function numFlag(args: string[], name: string): number | undefined {
  const v = flag(args, name);
  if (v === undefined) return undefined;
  const n = Number(v);
  return isNaN(n) ? undefined : n;
}

/** Returns true iff `--<name>` appears anywhere in `args`. */
function hasFlag(args: string[], name: string): boolean {
  return args.includes(`--${name}`);
}

/** Thrown by strict value parsers; surfaced to the user as an `invalid` command. */
class SysParseError extends Error {}

/**
 * Strictly parse a positive number (minutes, ranges). `undefined` stays
 * undefined; anything else that is not a finite number > 0 is rejected
 * instead of being persisted as NaN / 0 / negative.
 */
function positiveNum(raw: string | undefined, what: string): number | undefined {
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n) || n <= 0) {
    throw new SysParseError(`${what} must be a positive number, got "${raw}"`);
  }
  return n;
}

/** Flags that never take a value — everything else consumes the next token. */
const BOOLEAN_FLAGS = new Set([
  'json', 'child', 'clear', 'daily', 'force', 'mother', 'weekdays', 'weekly', 'delete',
  'all', 'archived', 'done',
  // These swallowed the next word (`habit rest --off Run` read "--off" as the habit).
  // (--note takes a value in `show`; `text look --note` reads its id below.)
  'sticky', 'off', 'yes', 'link', 'bypass',
  // health setup --find / --prompt, health connect --wait
  'find', 'wait', 'prompt',
  // arrange plan --dry, arrange tidy --topics
  'dry', 'topics',
]);

/**
 * Move positional arguments in front of flags, preserving their order, so
 * `todo add --tag work "milk"` reads `rest[0] === "milk"` exactly like
 * `todo add "milk" --tag work`. Flag/value pairs keep their relative order.
 */
function hoistPositionals(args: string[]): string[] {
  const positionals: string[] = [];
  const flags: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a.startsWith('--') && a.length > 2) {
      flags.push(a);
      const next = args[i + 1];
      if (!BOOLEAN_FLAGS.has(a.slice(2)) && next !== undefined && !next.startsWith('--')) {
        flags.push(next);
        i++;
      }
    } else {
      positionals.push(a);
    }
  }
  return [...positionals, ...flags];
}

export class SysParser {
  static parse(argv: string[]): SysCommand | null {
    try {
      return SysParser.parseStrict(argv);
    } catch (err) {
      if (err instanceof SysParseError) return { kind: 'invalid', message: err.message };
      throw err;
    }
  }

  private static parseStrict(argv: string[]): SysCommand | null {
    const [cmd, first, ...afterFirst] = argv;
    // `krnl cal --from …`, `krnl clock --json`: a flag where the subcommand
    // goes means "the default subcommand with these flags".
    const flagFirst = first !== undefined && first.startsWith('--') && cmd !== 'say';
    const sub = flagFirst ? undefined : first;
    const rawRest = flagFirst ? [first, ...afterFirst] : afterFirst;
    const rest = hoistPositionals(rawRest);

    if (!cmd || cmd === 'help') return { kind: 'help', group: sub, sub: rest[0] };
    if (cmd === 'version') return { kind: 'version' };
    if (cmd === 'window') {
      if (sub === 'list' || sub === undefined) return { kind: 'window', sub: 'list', json: hasFlag(rest, 'json') };
      if (sub === 'show' || sub === 'hide') return { kind: 'window', sub, name: rest[0] };
      if (sub === 'swap') return { kind: 'window', sub: 'swap', a: rest[0], b: rest[1] };
      // Decision 79 — a ready-made layout.
      if (sub === 'preset') return { kind: 'window', sub: 'preset', name: rest.join(' ') || undefined };
      // Decision 70 — beside another window, or along the screen's edge.
      if (sub === 'move') return { kind: 'window', sub: 'move', name: rest[0], side: rest[1]?.toLowerCase(), target: rest[2]?.toLowerCase() };
      if (sub === 'size') {
        const n = (v: string | undefined) => (v === undefined || v.trim() === '' ? undefined : Number(v));
        return { kind: 'window', sub: 'size', name: rest[0], width: n(rest[1]), height: n(rest[2]) };
      }
    }
    if (cmd === 'pomo' && sub === 'label') return { kind: 'pomoLabel', text: rest[0] !== undefined && !rest[0].startsWith('--') ? rest[0] : undefined, tag: flag(rest, 'tag') };
    if (cmd === 'analytics' && sub === 'set') {
      const num = (v: string | undefined) => (v === undefined ? undefined : Number(v));
      return { kind: 'analyticsSet', view: flag(rest, 'view'), range: num(flag(rest, 'range')), metric: flag(rest, 'metric'), year: num(flag(rest, 'year')), chapter: flag(rest, 'chapter'), chart: flag(rest, 'chart'), compare: flag(rest, 'compare'), offset: num(flag(rest, 'offset')), emphasis: flag(rest, 'emphasis') };
    }
    if (cmd === 'media' && sub === 'title') return { kind: 'mediaTitle', id: rest[0], title: rest.slice(1).find((w) => !w.startsWith('--')) };
    if (cmd === 'image' && sub === 'alt') return { kind: 'imageAlt', id: rest[0], alt: rest.slice(1).find((w) => !w.startsWith('--')) };
    if (cmd === 'whoami')  return { kind: 'whoami' };
    if (cmd === 'say')  return { kind: 'say', text: [sub, ...rest].filter(Boolean).join(' ') };
    if (cmd === 'hear') return { kind: 'hear' };

    if (cmd === 'board') {
      if (sub === 'show' || sub === 'summary' || sub === 'stats') {
        return { kind: 'board', sub, json: hasFlag(rest, 'json') };
      }
      if (sub === 'save' || sub === 'load') {
        return { kind: 'board', sub, path: rest[0] };
      }
      // Boards of the one plan (Decision 80). Names may contain spaces.
      const bWords = rest.filter((w) => !w.startsWith('--'));
      const bJoin = (ws: string[]): string | undefined => (ws.length ? ws.join(' ') : undefined);
      if (sub === 'list') return { kind: 'boards', sub: 'list', json: hasFlag(rest, 'json') };
      if (sub === 'new' || sub === 'add') return { kind: 'boards', sub: 'new', name: bJoin(bWords), copyHabits: hasFlag(rest, 'copy-habits') };
      if (sub === 'switch' || sub === 'delete') return { kind: 'boards', sub, ref: bJoin(bWords) };
      if (sub === 'rename') return { kind: 'boards', sub: 'rename', ref: bWords[0], name: bJoin(bWords.slice(1)) };
    }

    // Decision 80 — a card on several boards: card show|hide <task|habit> [board].
    if (cmd === 'card' && (sub === 'show' || sub === 'hide')) {
      const cWords = rest.filter((w) => !w.startsWith('--'));
      return { kind: 'card', sub, ref: cWords[0], board: cWords.length > 1 ? cWords.slice(1).join(' ') : undefined };
    }

    if (cmd === 'node') {
      if (sub === 'list') {
        return {
          kind: 'node', sub: 'list',
          nodeKind: flag(rest, 'kind'),
          motherOnly: hasFlag(rest, 'mother'),
          childOnly: hasFlag(rest, 'child'),
          json: hasFlag(rest, 'json'),
        };
      }
      if (sub === 'read') {
        return { kind: 'node', sub: 'read', id: rest[0], json: hasFlag(rest, 'json') };
      }
      if (sub === 'remove') {
        return { kind: 'node', sub: 'remove', id: rest[0], force: hasFlag(rest, 'force') };
      }
      if (sub === 'set-position') {
        return {
          kind: 'node', sub: 'set-position',
          id: rest[0],
          x: numFlag(rest, 'x'),
          y: numFlag(rest, 'y'),
        };
      }
      if (sub === 'add') {
        const atStr = flag(rest, 'at');
        const at = atStr ? parseAt(atStr) : undefined;
        return { kind: 'node', sub: 'add', nodeKind: rest[0], at };
      }
      if (sub === 'move') {
        const toStr = flag(rest, 'to');
        const to = toStr ? parseAt(toStr) : undefined;
        return { kind: 'node', sub: 'move', id: rest[0], to };
      }
    }

    if (cmd === 'info') {
      return { kind: 'info', json: hasFlag([sub ?? '', ...rest], 'json') };
    }

    // Decision 36 — app updates. Bare `update` (or `update --json`) = status.
    if (cmd === 'update') {
      if (sub === undefined || sub.startsWith('--')) {
        return { kind: 'update', sub: 'status', json: hasFlag([sub ?? '', ...rest], 'json') };
      }
      if (sub === 'status' || sub === 'check') return { kind: 'update', sub, json: hasFlag(rest, 'json') };
      if (sub === 'install' || sub === 'open') return { kind: 'update', sub };
      if (sub === 'skill') return { kind: 'update', sub, check: hasFlag(rest, 'check') };
      return { kind: 'invalid', message: `Unknown subcommand: update ${sub}. Try: update status | check | install | open | skill` };
    }

    // Decision 51 — sync with the owner's KRNL0 server. Bare `sync` = status.
    // Settings › Backups (owner, 2026-12-08) — copies of the open board on this computer.
    if (cmd === 'backup' || cmd === 'backups') {
      if (sub === undefined || sub === 'list' || sub.startsWith('--')) return { kind: 'backup', sub: 'list', json: hasFlag([sub ?? '', ...rest], 'json') };
      if (sub === 'now') return { kind: 'backup', sub: 'now' };
      if (sub === 'restore' || sub === 'load') return { kind: 'backup', sub: 'restore', id: rest.find((a) => !a.startsWith('--')) };
      return { kind: 'invalid', message: `Unknown subcommand: backup ${sub}. Try: backup list | now | restore <id>` };
    }

    if (cmd === 'sync') {
      if (sub === undefined || sub.startsWith('--')) return { kind: 'sync', sub: 'status', json: hasFlag([sub ?? '', ...rest], 'json') };
      if (sub === 'status') return { kind: 'sync', sub: 'status', json: hasFlag(rest, 'json') };
      if (sub === 'connect') return { kind: 'sync', sub: 'connect', address: rest.find((a) => !a.startsWith('--')) };
      if (sub === 'pair') {
        const pw = rest.find((a) => a.startsWith('--password='))?.slice('--password='.length);
        const ci = rest.indexOf('--code');
        const code = ci >= 0 ? rest[ci + 1] : rest.find((a) => a.startsWith('--code='))?.slice('--code='.length);
        return { kind: 'sync', sub: 'pair', password: pw, code };
      }
      if (sub === 'disconnect' || sub === 'retry') return { kind: 'sync', sub };
      if (sub === 'server') return { kind: 'sync', sub: 'server', json: hasFlag(rest, 'json') };
      // Decision 71 F9 — the server's earlier versions of a board.
      if (sub === 'history') return { kind: 'sync', sub: 'history', board: rest.find((a) => !a.startsWith('--')), json: hasFlag(rest, 'json') };
      if (sub === 'restore') {
        const args = rest.filter((a) => !a.startsWith('--'));
        const rev = args[0] !== undefined && /^\d+$/.test(args[0]) ? Number(args[0]) : undefined;
        return { kind: 'sync', sub: 'restore', rev, board: args[1] };
      }
      return { kind: 'invalid', message: `Unknown subcommand: sync ${sub}. Try: sync status | connect <address> | pair --password-stdin | disconnect | retry | server | history [board] | restore <rev> [board]` };
    }

    // Decision 69 — what other services read (the server's Views API).
    if (cmd === 'view' || cmd === 'views') {
      return { kind: 'view', view: sub !== undefined && !sub.startsWith('--') ? sub : undefined, board: flag([sub ?? '', ...rest], 'board'), json: hasFlag([sub ?? '', ...rest], 'json') };
    }
    if (cmd === 'service-key' || cmd === 'service-keys') {
      if (sub === undefined || sub.startsWith('--') || sub === 'list') return { kind: 'service-key', sub: 'list', json: hasFlag([sub ?? '', ...rest], 'json') };
      if (sub === 'add') {
        const words: string[] = [];
        for (let i = 0; i < rest.length; i++) {
          const a = rest[i] ?? '';
          if (a === '--views' || a === '--board') { i++; continue; }
          if (!a.startsWith('--')) words.push(a);
        }
        const name = words.join(' ').replace(/^["']|["']$/g, '').trim();
        return { kind: 'service-key', sub: 'add', name: name || undefined, views: flag(rest, 'views'), board: flag(rest, 'board') };
      }
      if (sub === 'remove' || sub === 'delete') return { kind: 'service-key', sub: 'remove', id: rest.find((a) => !a.startsWith('--')) };
      return { kind: 'invalid', message: `Unknown subcommand: service-key ${sub}. Try: service-key list | add <name> [--views today,week,timer] [--board <name>] | remove <id>` };
    }

    // Decision 37 — the floating pocket timer. Bare `mini` (or `mini --json`) = status.
    if (cmd === 'mini') {
      if (sub === undefined || sub.startsWith('--')) {
        return { kind: 'mini', sub: 'status', json: hasFlag([sub ?? '', ...rest], 'json') };
      }
      if (sub === 'status') return { kind: 'mini', sub, json: hasFlag(rest, 'json') };
      if (sub === 'show' || sub === 'hide' || sub === 'on' || sub === 'off') return { kind: 'mini', sub };
      if (sub === 'look') return { kind: 'mini', sub: 'look', look: rest[0] };
      return { kind: 'invalid', message: `Unknown subcommand: mini ${sub}. Try: mini status | show | hide | on | off | look <dial|capsule|box>` };
    }

    // Decision 38 — launch experience (launch-experience.md F7, F15, F19, F23, F24).
    if (cmd === 'whatsnew') {
      if (sub === undefined || sub.startsWith('--')) return { kind: 'whatsnew', sub: 'print', json: hasFlag([sub ?? '', ...rest], 'json') };
      if (sub === 'show') return { kind: 'whatsnew', sub: 'show' };
      return { kind: 'invalid', message: `Unknown subcommand: whatsnew ${sub}. Try: whatsnew [--json] | whatsnew show` };
    }
    if (cmd === 'feedback') {
      const args = [sub ?? '', ...rest].filter((a) => a !== '');
      const words: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i]!;
        if (a === '--kind') { i++; continue; }
        if (a.startsWith('--')) continue;
        words.push(a);
      }
      return { kind: 'feedback', title: words.join(' '), feedbackKind: flag(args, 'kind'), link: hasFlag(args, 'link') };
    }
    if (cmd === 'catchup') {
      if (sub === undefined || sub.startsWith('--')) return { kind: 'catchup', sub: 'print', json: hasFlag([sub ?? '', ...rest], 'json') };
      if (sub === 'show') return { kind: 'catchup', sub: 'show' };
      return { kind: 'invalid', message: `Unknown subcommand: catchup ${sub}. Try: catchup [--json] | catchup show` };
    }
    if (cmd === 'share') {
      if (sub === undefined || sub === 'list' || sub.startsWith('--')) return { kind: 'share', sub: 'list', json: hasFlag([sub ?? '', ...rest], 'json') };
      if (sub === 'streak') return { kind: 'share', sub: 'streak', habit: rest.filter((a) => !a.startsWith('--')).join(' ') || undefined };
      if (sub === 'sessions') return { kind: 'share', sub: 'sessions' };
      return { kind: 'invalid', message: `Unknown subcommand: share ${sub}. Try: share list | share streak ["habit"] | share sessions` };
    }
    if (cmd === 'app') {
      if (sub === undefined || sub === 'status' || sub.startsWith('--')) return { kind: 'app', sub: 'status', json: hasFlag([sub ?? '', ...rest], 'json') };
      if (sub === 'backups') return { kind: 'app', sub: 'backups', json: hasFlag(rest, 'json') };
      if (sub === 'celebrations') {
        const v = rest[0];
        if (v !== undefined && v !== 'on' && v !== 'off') return { kind: 'invalid', message: 'Usage: app celebrations [on|off]' };
        return { kind: 'app', sub: 'celebrations', on: v === undefined ? undefined : v === 'on' };
      }
      if (sub === 'ai-tools') {
        const v = rest[0];
        if (v !== undefined && v !== 'on' && v !== 'off') return { kind: 'invalid', message: 'Usage: app ai-tools [on|off]' };
        return { kind: 'app', sub: 'ai-tools', on: v === undefined ? undefined : v === 'on' };
      }
      return { kind: 'invalid', message: `Unknown subcommand: app ${sub}. Try: app status | backups | celebrations [on|off] | ai-tools [on|off]` };
    }

    if (cmd === 'settings') {
      if (sub === 'show' || sub === undefined) {
        return { kind: 'settings', sub: 'show', json: hasFlag(rest, 'json') };
      }
      if (sub === 'mode') return { kind: 'settings', sub: 'mode', mode: rest[0] };
      if (sub === 'layout') return { kind: 'settings', sub: 'layout', layout: rest[0] };
      if (sub === 'station-layout') return { kind: 'settings', sub: 'station-layout', preset: rest[0] };
      if (sub === 'grid') return { kind: 'settings', sub: 'grid', value: rest[0] };
      if (sub === 'clock-seconds') return { kind: 'settings', sub: 'clock-seconds', value: rest[0] };
    }

    if (cmd === 'pomo') {
      if (sub === 'stop') {
        const at = flag(rest, 'at');
        return at !== undefined ? { kind: 'pomo', sub, at } : { kind: 'pomo', sub };
      }
      if (sub === 'status' || sub === 'break' || sub === 'extend'
        || sub === 'pause' || sub === 'resume' || sub === 'discard')
        return { kind: 'pomo', sub };
      if (sub === 'tag') return { kind: 'pomo', sub: 'tag', ref: rest[0] };
      // retag <seg> <taskRef|none> | retag <seg> --text "emails" [--tag admin]
      if (sub === 'retag') return { kind: 'pomo', sub: 'retag', segmentId: rest[0], ref: rest[1]?.startsWith('--') ? undefined : rest[1], text: flag(rest, 'text'), tag: flag(rest, 'tag') };
      if (sub === 'delete-segment') return { kind: 'pomo', sub: 'delete-segment', segmentId: rest[0] };
      if (sub === 'segment') return { kind: 'pomo', sub: 'segment', segmentId: rest[0]?.startsWith('--') ? undefined : rest[0], start: flag(rest, 'start'), end: flag(rest, 'end') };
      if (sub === 'add') return { kind: 'pomo', sub: 'add', start: flag(rest, 'start'), end: flag(rest, 'end'), ref: flag(rest, 'task'), text: flag(rest, 'text'), tag: flag(rest, 'tag') };
      if (sub === 'segments') return { kind: 'pomo', sub: 'segments', date: flag(rest, 'date'), json: hasFlag(rest, 'json') };
      if (sub === 'start') {
        const minutesRaw = flag(rest, 'minutes');
        return {
          kind: 'pomo', sub: 'start',
          label: flag(rest, 'label'),
          minutes: positiveNum(minutesRaw, '--minutes'),
        };
      }
      // Decision 29 — pomo config
      if (sub === 'config') {
        const allArgs = rest;
        return {
          kind: 'pomo', sub: 'config',
          session: positiveNum(flag(allArgs, 'session'), '--session'),
          short: positiveNum(flag(allArgs, 'short'), '--short'),
          long: positiveNum(flag(allArgs, 'long'), '--long'),
          every: positiveNum(flag(allArgs, 'every'), '--every'),
          face: flag(allArgs, 'face'),
          // --count-stopped on|off: does Stop record the session so far?
          countStopped: ((v) => (v === undefined ? undefined : !/^(off|no|false|0)$/i.test(v)))(flag(allArgs, 'count-stopped')),
          mode: flag(allArgs, 'mode'),
        };
      }
    }

    if (cmd === 'todo') {
      if (sub === 'list') {
        const scope = hasFlag(rest, 'all') ? 'all'
          : hasFlag(rest, 'archived') ? 'archived'
            : hasFlag(rest, 'done') ? 'done'
              : 'today';
        return { kind: 'todo', sub: 'list', json: hasFlag(rest, 'json'), scope };
      }
      // ADR 0016 — tags + archive.
      if (sub === 'tag') return { kind: 'todo', sub: 'tag', ref: rest[0], tag: rest[1] };
      if (sub === 'due' || sub === 'deadline') return { kind: 'todo', sub: 'due', ref: rest[0], when: rest[1] };
      if (sub === 'when') return { kind: 'todo', sub: 'when', ref: rest[0], day: rest[1], time: rest[2] };
      if (sub === 'drop' || sub === 'undrop') return { kind: 'todo', sub, ref: rest[0] };
      if (sub === 'tags') {
        return {
          kind: 'todo', sub: 'tags',
          action: rest[0] !== undefined && !rest[0].startsWith('--') ? rest[0] : undefined,
          label: rest[1] !== undefined && !rest[1].startsWith('--') ? rest[1] : undefined,
          keywords: flag(rest, 'keywords'),
          color: flag(rest, 'color') ?? (rest[0] === 'color' ? rest[2] : undefined),
          json: hasFlag(rest, 'json'),
        };
      }
      if (sub === 'archive') return { kind: 'todo', sub: 'archive' };
      if (sub === 'clear-archive') return { kind: 'todo', sub: 'clear-archive' };
      if (sub === 'check') return { kind: 'todo', sub: 'check', id: rest[0] };
      if (sub === 'add') {
        return { kind: 'todo', sub: 'add', text: rest[0], tag: flag(rest, 'tag') };
      }
    }

    if (cmd === 'task') {
      if (sub === 'list') {
        // Allow --todo flag or positional; --json optional.
        const todoFlag = flag(rest, 'todo');
        const positional = rest[0] && !rest[0].startsWith('--') ? rest[0] : undefined;
        return {
          kind: 'task', sub: 'list',
          todoId: todoFlag ?? positional,
          json: hasFlag(rest, 'json'),
        };
      }
      if (sub === 'chain') {
        const refs = rest.filter((a) => !a.startsWith('--'));
        return { kind: 'task', sub: 'chain', refs };
      }
      if (sub === 'add') {
        const durRaw = flag(rest, 'duration');
        return {
          kind: 'task',
          sub: 'add',
          todoId: flag(rest, 'todo'),
          text: rest[0],
          durationMin: positiveNum(durRaw, '--duration'),
          ...(hasFlag(rest, 'frame') ? { frame: flag(rest, 'frame') ?? '' } : {}),
        };
      }
      if (sub === 'edit') {
        return { kind: 'task', sub: 'edit', id: rest[0], text: rest[1] };
      }
      if (sub === 'toggle') {
        const at = flag(rest, 'at');
        return { kind: 'task', sub: 'toggle', id: rest[0], ...(at !== undefined ? { at } : {}) };
      }
      if (sub === 'archive') {
        return { kind: 'task', sub: 'archive', id: rest[0], undo: hasFlag(rest, 'undo') };
      }
      if (sub === 'delete') {
        return { kind: 'task', sub: 'delete', id: rest[0] };
      }
      if (sub === 'pomo') {
        return { kind: 'task', sub: 'pomo', id: rest[0] };
      }
      if (sub === 'subtask') {
        return { kind: 'task', sub: 'subtask', parentId: rest[0], text: rest[1] };
      }
      if (sub === 'duration') {
        return {
          kind: 'task',
          sub: 'duration',
          id: rest[0],
          // 0 = no set time (#207)
          minutes: rest[1] === '0' ? 0 : positiveNum(rest[1], 'minutes'),
        };
      }
      if (sub === 'sibling') {
        return { kind: 'task', sub: 'sibling', id: rest[0] };
      }
      if (sub === 'parallel') {
        const w = flag(rest, 'with');
        return w !== undefined ? { kind: 'task', sub: 'parallel', id: rest[0], with: w } : { kind: 'task', sub: 'parallel', id: rest[0] };
      }
      if (sub === 'reset-pomo') {
        return { kind: 'task', sub: 'reset-pomo', id: rest[0] };
      }
      if (sub === 'schedule') {
        const durRaw = flag(rest, 'duration');
        return {
          kind: 'task',
          sub: 'schedule',
          id: rest[0],
          // "2026-11-10 9:05" / "2026-11-10T9:05" → "2026-11-10T09:05".
          at: (() => { const a = flag(rest, 'at'); const m = a ? /^(\d{4}-\d{2}-\d{2})[T ](\d):(\d{2})$/.exec(a) : null; return m ? `${m[1]}T0${m[2]}:${m[3]}` : a; })(),
          durationMin: positiveNum(durRaw, '--duration'),
        };
      }
      if (sub === 'unschedule') {
        return { kind: 'task', sub: 'unschedule', id: rest[0] };
      }
      if (sub === 'color' || sub === 'colour') {
        return { kind: 'task', sub: 'color', ref: rest[0], value: rest[1] };
      }
      if (sub === 'remind') {
        return { kind: 'task', sub: 'remind', ref: rest[0], value: rest[1] };
      }
      if (sub === 'addNext') {
        const durRaw = flag(rest, 'duration');
        return {
          kind: 'task',
          sub: 'addNext',
          sourceRef: rest[0],
          text: rest[1],
          durationMin: positiveNum(durRaw, '--duration'),
        };
      }
      if (sub === 'kind') {
        const kv = rest[1] as string | undefined;
        const taskKind: 'focus' | 'event' | undefined =
          kv === 'focus' || kv === 'event' ? kv : undefined;
        return { kind: 'task', sub: 'kind', ref: rest[0], taskKind };
      }
      if (sub === 'note') {
        const clearFlag = hasFlag(rest, 'clear');
        // text is the first positional arg after ref (rest[0])
        return { kind: 'task', sub: 'note', ref: rest[0], text: rest[1], clear: clearFlag };
      }
    }

    if (cmd === 'cal') {
      if (sub === 'view') return { kind: 'cal', sub: 'view', view: rest[0], date: flag(rest, 'date') };
      if (sub === 'link' && (rest[0] === 'apple' || rest[0] === 'caldav' || rest[0] === 'google')) {
        return { kind: 'cal', sub: 'account', mode: rest[0], server: rest[0] === 'caldav' && rest[1] !== undefined && !rest[1].startsWith('--') ? rest[1] : undefined, user: flag(rest, 'user'), password: flag(rest, 'password'), calendars: flag(rest, 'calendars'), send: !hasFlag(rest, 'no-send'), json: hasFlag(rest, 'json') };
      }
      if (sub === 'signout') return { kind: 'cal', sub: 'signout', ref: rest[0] };
      if (sub === 'accounts') return { kind: 'cal', sub: 'accounts', json: hasFlag(rest, 'json') };
      if (sub === 'link') {
        const mode = rest[0] === 'ics' || rest[0] === 'check' || rest[0] === 'set' ? rest[0] : undefined;
        const on = hasFlag(rest, 'show') ? true : hasFlag(rest, 'hide') ? false : undefined;
        return { kind: 'cal', sub: 'link', mode, target: rest[1] !== undefined && !rest[1].startsWith('--') ? rest[1] : undefined, name: flag(rest, 'name'), color: flag(rest, 'color'), on, json: hasFlag(rest, 'json') };
      }
      if (sub === 'links') return { kind: 'cal', sub: 'links', json: hasFlag(rest, 'json') };
      if (sub === 'unlink') return { kind: 'cal', sub: 'unlink', ref: rest[0] };
      if (sub === 'sync') return { kind: 'cal', sub: 'sync', ref: rest[0] !== undefined && !rest[0].startsWith('--') ? rest[0] : undefined };
      if (sub === 'export') return { kind: 'cal', sub: 'export', out: flag(rest, 'out') };
      if (sub === 'import') return { kind: 'cal', sub: 'import', file: rest[0] !== undefined && !rest[0].startsWith('--') ? rest[0] : undefined, dryRun: hasFlag(rest, 'dry-run'), json: hasFlag(rest, 'json') };
      if (sub === 'lineup') return { kind: 'cal', sub: 'lineup', refs: rest.filter((r) => !r.startsWith('--')), json: hasFlag(rest, 'json') };
      if (sub === 'direction') return { kind: 'cal', sub: 'direction', direction: rest.find((r) => !r.startsWith('--')), json: hasFlag(rest, 'json') };
      if (sub === 'layers') return { kind: 'cal', sub: 'layers', layer: rest.find((r) => !r.startsWith('--')), on: rest.filter((r) => !r.startsWith('--'))[1], json: hasFlag(rest, 'json') };
      if (sub === 'search') return { kind: 'cal', sub: 'search', query: rest.filter((r) => !r.startsWith('--')).join(' '), json: hasFlag(rest, 'json') };
      if (sub === 'goto') return { kind: 'cal', sub: 'goto', query: rest.filter((r) => !r.startsWith('--')).join(' ') };
      if (sub === 'zoom') {
        const z = rest[0] !== undefined ? Number(rest[0]) : NaN;
        return { kind: 'cal', sub: 'zoom', zoom: Number.isFinite(z) ? z : undefined };
      }
      if (sub === 'show' || sub === undefined) {
        return {
          kind: 'cal',
          sub: 'show',
          from: flag(rest, 'from'),
          to: flag(rest, 'to'),
          json: hasFlag(rest, 'json'),
        };
      }
    }

    // Decision 35 — durable time log (time-log F13)
    if (cmd === 'time') {
      if (sub === 'log') {
        return { kind: 'time', sub: 'log', from: flag(rest, 'from'), to: flag(rest, 'to'), json: hasFlag(rest, 'json') };
      }
      if (sub === 'rename' || sub === 'merge') {
        const words = rest.filter((w, i) => !w.startsWith('--') && !(i > 0 && rest[i - 1] === '--tag'));
        return { kind: 'time', sub: 'rename', from: words[0], to: words[1], tag: flag(rest, 'tag') };
      }
      if (sub === 'report' || sub === undefined) {
        return { kind: 'time', sub: 'report', month: flag(rest, 'month'), by: flag(rest, 'by'), json: hasFlag(rest, 'json') };
      }
    }

    if (cmd === 'clock') {
      if (sub === 'day') {
        return { kind: 'clock', sub: 'day', arg: rest[0] };
      }
      if (sub === 'dial') return { kind: 'clock', sub: 'dial', arg: rest[0] };
      if (sub === 'half') return { kind: 'clock', sub: 'half', arg: rest[0] };
      if (sub === 'now') return { kind: 'clock', sub: 'now' };
      if (sub === 'week') return { kind: 'clock', sub: 'week', arg: rest[0] };
      if (sub === 'show' || sub === undefined) {
        return { kind: 'clock', sub: 'show', json: hasFlag(rest, 'json') };
      }
    }

    if (cmd === 'habit') {
      if (sub === 'add')    return { kind: 'habit', sub: 'add',    name: rest[0] };
      if (sub === 'streak') return { kind: 'habit', sub: 'streak', name: rest[0] };
      if (sub === 'remove') return { kind: 'habit', sub: 'remove', name: rest[0] };
      if (sub === 'list')   return { kind: 'habit', sub: 'list', json: hasFlag(rest, 'json') };
      if (sub === 'done' || sub === 'undo') {
        return { kind: 'habit', sub, name: rest[0], date: flag(rest, 'date') };
      }
      if (sub === 'color') {
        return { kind: 'habit', sub: 'color', name: rest[0], color: rest[1] };
      }
      if (sub === 'view') {
        return { kind: 'habit', sub: 'view', view: rest[0] };
      }
      // Decision 29 — new habit subcommands
      if (sub === 'rename') {
        return { kind: 'habit', sub: 'rename', ref: rest[0], newName: rest[1] };
      }
      if (sub === 'icons') {
        return { kind: 'habit', sub: 'icons', words: rest.filter((w) => !w.startsWith('--')).join(' ') };
      }
      if (sub === 'icon') {
        return { kind: 'habit', sub: 'icon', ref: rest[0], icon: rest[1], clear: hasFlag(rest, 'clear') };
      }
      if (sub === 'note') {
        return { kind: 'habit', sub: 'note', ref: rest[0], text: rest[1], clear: hasFlag(rest, 'clear') };
      }
      if (sub === 'schedule') {
        const ref = rest[0];
        const durRaw = flag(rest, 'duration');
        const durationMin = positiveNum(durRaw, '--duration');
        const atVal = padHM(flag(rest, 'at'));
        if (hasFlag(rest, 'daily')) {
          return { kind: 'habit', sub: 'schedule', ref, scheduleKind: 'daily', days: undefined, invalidDays: undefined, at: atVal, durationMin };
        }
        if (hasFlag(rest, 'weekdays')) {
          return { kind: 'habit', sub: 'schedule', ref, scheduleKind: 'weekdays', days: undefined, invalidDays: undefined, at: atVal, durationMin };
        }
        if (hasFlag(rest, 'weekly')) {
          const daysStr = flag(rest, 'days');
          if (!daysStr) {
            return { kind: 'habit', sub: 'schedule', ref, scheduleKind: 'weekly', days: undefined, invalidDays: 'missing --days', at: atVal, durationMin };
          }
          // Strict CSV parsing (Decision 29 §4): each token must match /^[1-7]$/
          const tokens = daysStr.split(',');
          const dayNums: number[] = [];
          let invalidToken: string | undefined;
          for (const tok of tokens) {
            if (!/^[1-7]$/.test(tok)) {
              invalidToken = tok;
              break;
            }
            dayNums.push(Number(tok));
          }
          if (invalidToken !== undefined) {
            return { kind: 'habit', sub: 'schedule', ref, scheduleKind: 'weekly', days: undefined, invalidDays: invalidToken, at: atVal, durationMin };
          }
          return { kind: 'habit', sub: 'schedule', ref, scheduleKind: 'weekly', days: dayNums, invalidDays: undefined, at: atVal, durationMin };
        }
        // Unknown schedule kind — let handler reject
        return { kind: 'habit', sub: 'schedule', ref, scheduleKind: 'daily', days: undefined, invalidDays: 'missing --daily/--weekly/--weekdays flag', at: atVal, durationMin };
      }
      if (sub === 'unschedule') {
        return { kind: 'habit', sub: 'unschedule', ref: rest[0] };
      }
      if (sub === 'archive') {
        return { kind: 'habit', sub: 'archive', ref: rest[0] };
      }
      if (sub === 'unarchive') {
        return { kind: 'habit', sub: 'unarchive', ref: rest[0] };
      }
      if (sub === 'target') {
        return { kind: 'habit', sub: 'target', ref: rest[0], value: rest[1] };
      }
      if (sub === 'amount') {
        const words = rest.slice(2).filter((w) => !w.startsWith('--'));
        return { kind: 'habit', sub: 'amount', ref: rest[0], value: rest[1], unit: words.length ? words.join(' ') : undefined };
      }
      if (sub === 'count') {
        return { kind: 'habit', sub: 'count', ref: rest[0], value: rest[1], on: flag(rest, 'on') };
      }
      if (sub === 'rest') {
        return { kind: 'habit', sub: 'rest', ref: rest[0], on: flag(rest, 'on'), to: flag(rest, 'to'), off: hasFlag(rest, 'off') };
      }
      if (sub === 'show') {
        return { kind: 'habit', sub: 'show', ref: rest[0], json: hasFlag(rest, 'json') };
      }
      if (sub === 'pin') {
        return { kind: 'habit', sub: 'pin', ref: rest[0] };
      }
      if (sub === 'unpin') {
        return { kind: 'habit', sub: 'unpin', ref: rest[0] };
      }
      // Decision 39 — habit kind <ref> routine|habit
      if (sub === 'kind') {
        return { kind: 'habit', sub: 'kind', ref: rest[0], habitKind: rest[1] };
      }
    }

    // Decision 39 / 40 — repeating events (stored as routines): never ticked.
    // `event` is the name people see; `routine` keeps working.
    if (cmd === 'routine' || cmd === 'event') {
      // Only a repeating event: a habit with the same name is not touched.
      if (sub === 'delete') return { kind: 'routine', sub: 'delete', ref: rest[0] };
      if (sub === 'add') {
        const forRaw = flag(rest, 'for');
        // "90", "90m", "2h", "1.5h", "1h30"; anything else is NaN, which the
        // command refuses (it used to become 60 minutes without a word).
        // Decision 62 — `--on YYYY-MM-DD`: an event that happens once.
        return { kind: 'routine', sub: 'add', name: rest[0], days: flag(rest, 'days'), at: padHM(flag(rest, 'at')), forMin: forRaw === undefined ? undefined : parseLengthMin(forRaw), on: flag(rest, 'on'), to: flag(rest, 'to') };
      }
      if (sub === 'dates') return { kind: 'routine', sub: 'dates', ref: rest[0], on: flag(rest, 'on'), to: flag(rest, 'to') };
      if (sub === 'list' || sub === undefined) return { kind: 'routine', sub: 'list', json: hasFlag(rest, 'json') };
      if (sub === 'skip' || sub === 'unskip' || sub === 'end') return { kind: 'routine', sub, ref: rest[0], on: flag(rest, 'on') };
      if (sub === 'move') return { kind: 'routine', sub: 'move', ref: rest[0], on: flag(rest, 'on'), at: padHM(flag(rest, 'at')) };
      if (sub === 'restart') return { kind: 'routine', sub: 'restart', ref: rest[0] };
      if (sub === 'remind') return { kind: 'routine', sub: 'remind', ref: rest[0], value: rest[1] };
    }

    if (cmd === 'edge') {
      if (sub === 'list')   return { kind: 'edge', sub: 'list', json: hasFlag(rest, 'json') };
      if (sub === 'remove') return { kind: 'edge', sub: 'remove', id: rest[0] };
      if (sub === 'enable') return { kind: 'edge', sub: 'enable', id: rest[0] };
      if (sub === 'disable') return { kind: 'edge', sub: 'disable', id: rest[0] };
      // The name shown on a connection; no text clears it.
      if (sub === 'label') return { kind: 'edge', sub: 'label', id: rest[0], label: rest.slice(1).join(' ') };
      if (sub === 'add') {
        return {
          kind: 'edge', sub: 'add',
          from: flag(rest, 'from'),
          to: flag(rest, 'to'),
        };
      }
    }

    // Media (drop anything) — links from the CLI
    if (cmd === 'media') {
      if (sub === 'add') {
        const atStr = flag(rest, 'at');
        return { kind: 'media', sub: 'add', url: rest[0], at: atStr ? parseAt(atStr) : undefined };
      }
      if (sub === 'list' || sub === undefined) return { kind: 'media', sub: 'list', json: hasFlag(rest, 'json') };
      if (sub === 'resize') return { kind: 'media', sub: 'resize', id: rest[0], w: numFlag(rest, 'w'), h: numFlag(rest, 'h') };
      if (sub === 'page') {
        const n = rest[1] !== undefined ? Number(rest[1]) : NaN;
        return { kind: 'media', sub: 'page', id: rest[0], page: Number.isInteger(n) ? n : undefined };
      }
    }

    // Pen tool drawings
    if (cmd === 'draw') {
      if (sub === 'list' || sub === undefined) return { kind: 'draw', sub: 'list', json: hasFlag(rest, 'json') };
      if (sub === 'clear') return { kind: 'draw', sub: 'clear' };
      if (sub === 'delete') return { kind: 'draw', sub: 'delete', id: rest[0] };
      if (sub === 'stroke') {
        return { kind: 'draw', sub: 'stroke', points: flag(rest, 'points'), tool: flag(rest, 'tool'), color: flag(rest, 'color'), size: numFlag(rest, 'size') };
      }
    }

    // Free-content canvases (Decision 33). Names may contain spaces.
    if (cmd === 'canvas') {
      const words = rest.filter((w) => !w.startsWith('--'));
      const join = (ws: string[]): string | undefined => (ws.length ? ws.join(' ') : undefined);
      if (sub === 'list' || sub === undefined) return { kind: 'canvas', sub: 'list', json: hasFlag(rest, 'json') };
      if (sub === 'add') return { kind: 'canvas', sub: 'add', name: join(words) };
      if (sub === 'switch' || sub === 'delete') return { kind: 'canvas', sub, ref: join(words) };
      if (sub === 'rename') return { kind: 'canvas', sub: 'rename', ref: words[0], name: join(words.slice(1)) };
    }

    if (cmd === 'text') {
      if (sub === 'add') {
        const atStr = flag(rest, 'at');
        return {
          kind: 'text', sub: 'add',
          // `text add "hello"` works like `--text "hello"` (it made an empty note).
          text: flag(rest, 'text') ?? (rest[0] !== undefined && !rest[0].startsWith('--') ? rest[0] : undefined),
          at: atStr ? parseAt(atStr) : undefined,
          near: flag(rest, 'near'),
          // Brainstorming looks: --sticky [color] | --shape rect|ellipse|diamond [--color c]
          look: hasFlag(rest, 'sticky')
            ? { kind: 'sticky', ...(flag(rest, 'color') ? { color: flag(rest, 'color')! } : {}) }
            : flag(rest, 'shape')
              ? { kind: flag(rest, 'shape')!, ...(flag(rest, 'color') ? { color: flag(rest, 'color')! } : {}) }
              : undefined,
        };
      }
      if (sub === 'set') {
        return { kind: 'text', sub: 'set', id: rest[0], text: flag(rest, 'text') };
      }
      // Change an existing node's look: --note | --sticky [--color c] | --shape … [--color c]
      if (sub === 'look') {
        const color = flag(rest, 'color');
        const withColor = color ? { color } : {};
        return {
          // The id is the word that isn't a flag or --color/--shape's value
          // (`text look --note abcd`: --note takes no value here).
          kind: 'text', sub: 'look', id: rawRest.find((a, i) => !a.startsWith('--') && !['--color', '--shape'].includes(rawRest[i - 1] ?? '')),
          look: hasFlag(rest, 'note')
            ? { kind: 'note', ...withColor }
            : hasFlag(rest, 'sticky')
              ? { kind: 'sticky', ...withColor }
              : flag(rest, 'shape')
                ? { kind: flag(rest, 'shape')!, ...withColor }
                : color ? { kind: '', color } : undefined,
        };
      }
      if (sub === 'resize') {
        return {
          kind: 'text', sub: 'resize',
          id: rest[0],
          w: numFlag(rest, 'w'),
          h: numFlag(rest, 'h'),
        };
      }
      // Flags parsed in commands/text.ts.
      if (sub === 'format') return { kind: 'text', sub: 'format', id: rest[0], args: rest.slice(1) };
      if (sub === 'rotate') {
        const raw = rest[1] ?? flag(rest, 'deg');
        return { kind: 'text', sub: 'rotate', id: rest[0], deg: raw === undefined || raw === '' ? undefined : Number(raw) };
      }
    }

    if (cmd === 'image') {
      if (sub === 'add') {
        const atStr = flag(rest, 'at');
        return {
          kind: 'image', sub: 'add',
          path: rest[0],
          at: atStr ? parseAt(atStr) : undefined,
          near: flag(rest, 'near'),
        };
      }
      if (sub === 'replace') {
        return { kind: 'image', sub: 'replace', id: rest[0], path: rest[1] };
      }
      if (sub === 'resize') {
        return {
          kind: 'image', sub: 'resize',
          id: rest[0],
          w: numFlag(rest, 'w'),
          h: numFlag(rest, 'h'),
        };
      }
      if (sub === 'clear') {
        return { kind: 'image', sub: 'clear', id: rest[0] };
      }
    }

    // `krnl show <thing>` (alias highlight): point at something in the window.
    if (cmd === 'show' || cmd === 'highlight') {
      if (sub === 'clear') return { kind: 'show', sub: 'clear' };
      const scoped = sub === 'plan' || sub === 'node' || sub === 'day' || sub === 'ui';
      const args = scoped ? rest : [...(sub !== undefined ? [sub] : []), ...rest];
      const firstFlag = args.findIndex((a) => a.startsWith('--'));
      const ref = (firstFlag < 0 ? args : args.slice(0, firstFlag)).join(' ').trim();
      if (!ref) return { kind: 'invalid', message: 'show needs something to show. Try: show "<plan name>" | show calendar | show today | show ui "<button label>" | show clear' };
      return {
        kind: 'show', sub: 'target',
        scope: scoped ? sub : 'auto',
        ref,
        note: flag(rest, 'note'),
        seconds: positiveNum(flag(rest, 'for'), '--for'),
      };
    }

    if (cmd === 'tour') {
      if (sub === 'start') return { kind: 'tour', sub: 'start', id: rest[0] };
      if (sub === 'list' || sub === undefined) return { kind: 'tour', sub: 'list' };
    }

    if (cmd === 'term') {
      if (sub === 'setTitle') return { kind: 'term', sub: 'setTitle', title: rest[0] };
      if (sub === 'setFontSize') {
        const n = rest[0] !== undefined ? Number(rest[0]) : undefined;
        return { kind: 'term', sub: 'setFontSize', fontSize: n !== undefined && !isNaN(n) ? n : undefined };
      }
      if (sub === 'clear') return { kind: 'term', sub: 'clear' };
      if (sub === 'setShell') return { kind: 'term', sub: 'setShell', shell: rest[0] };
      if (sub === 'claude') return { kind: 'term', sub: 'claude', bypass: rest.includes('--bypass') };
    }

    if (cmd === 'viewport') {
      if (sub === 'pan') {
        return { kind: 'viewport', sub: 'pan', dx: numFlag(rest, 'dx'), dy: numFlag(rest, 'dy') };
      }
      if (sub === 'zoom') {
        return { kind: 'viewport', sub: 'zoom', factor: numFlag(rest, 'factor') };
      }
      if (sub === 'show') {
        return { kind: 'viewport', sub: 'show', json: hasFlag(rest, 'json') };
      }
    }

    if (cmd === 'undo') return { kind: 'undo' };
    if (cmd === 'redo') return { kind: 'redo' };

    if (cmd === 'marquee') {
      const marqueeArgs: string[] = [...(sub !== undefined ? [sub] : []), ...rest];
      const rectStr = flag(marqueeArgs, 'rect');
      let rect: { x1: number; y1: number; x2: number; y2: number } | undefined;
      if (rectStr) {
        const parts = rectStr.split(',').map(Number);
        if (parts.length === 4 && parts.every((n) => !isNaN(n))) {
          const [x1, y1, x2, y2] = parts as [number, number, number, number];
          rect = { x1, y1, x2, y2 };
        }
      }
      const del = marqueeArgs.includes('--delete');
      return { kind: 'marquee', rect, delete: del };
    }

    if (cmd === 'theme') {
      if (sub === 'set') {
        return { kind: 'theme', sub: 'set', value: rest[0] };
      }
      // ADR 0009 — frame-style list / switch
      if (sub === 'frames') {
        return { kind: 'theme', sub: 'frames', json: hasFlag(rest, 'json') };
      }
      if (sub === 'frame') {
        return { kind: 'theme', sub: 'frame', value: rest[0] };
      }
      // The accent colour (Settings → Appearance): #rrggbb, a preset name, or reset.
      if (sub === 'font') {
        // A name can have spaces: everything after "font" is the name.
        return { kind: 'theme', sub: 'font', value: rest.length ? rest.join(' ') : undefined };
      }
      if (sub === 'accent') {
        return { kind: 'theme', sub: 'accent', value: rest[0] };
      }
      // Decision 29 — theme show (headless-capable read)
      if (sub === 'show' || sub === undefined) {
        return { kind: 'theme', sub: 'show', json: hasFlag(rest, 'json') };
      }
    }

    // Decision 86 — cards placed by the arrange engine (commands/arrange.ts).
    if (cmd === 'arrange') {
      const json = hasFlag(rest, 'json');
      const board = flag(rest, 'board');
      const words = rest.slice(0, rest.findIndex((w) => w.startsWith('--') && w.length > 2) < 0 ? rest.length : rest.findIndex((w) => w.startsWith('--') && w.length > 2));
      if (sub === undefined || sub === 'show') return { kind: 'arrange', sub: 'show', positions: hasFlag(rest, 'positions'), board, json };
      if (sub === 'picture') return { kind: 'arrange', sub: 'picture', frame: flag(rest, 'frame'), board, json };
      if (sub === 'check') return { kind: 'arrange', sub: 'check', board, json };
      if (sub === 'plan') return { kind: 'arrange', sub: 'plan', plan: words.length ? words.join(' ') : undefined, file: flag(rest, 'file'), dry: hasFlag(rest, 'dry'), board, json };
      if (sub === 'tidy') return { kind: 'arrange', sub: 'tidy', frames: words, all: hasFlag(rest, 'all'), topics: hasFlag(rest, 'topics'), dry: hasFlag(rest, 'dry'), board, json };
      if (sub === 'put') return { kind: 'arrange', sub: 'put', refs: words, frame: flag(rest, 'frame'), out: hasFlag(rest, 'out'), board, json };
      return { kind: 'invalid', message: `Unknown subcommand: arrange ${sub}. Try: arrange show | picture | plan | tidy | check | put` };
    }

    // Decision 29 — frame CRUD
    if (cmd === 'frame') {
      if (sub === 'add') {
        const atStr = flag(rest, 'at');
        return {
          kind: 'frame', sub: 'add',
          label: flag(rest, 'label'),
          at: atStr ? parseAt(atStr) : undefined,
          w: numFlag(rest, 'w'),
          h: numFlag(rest, 'h'),
          tint: flag(rest, 'tint'),
          near: flag(rest, 'near'),
        };
      }
      if (sub === 'label') {
        return { kind: 'frame', sub: 'label', ref: rest[0], label: rest[1] };
      }
      if (sub === 'resize') {
        return { kind: 'frame', sub: 'resize', ref: rest[0], w: numFlag(rest, 'w'), h: numFlag(rest, 'h') };
      }
      if (sub === 'tint') {
        return { kind: 'frame', sub: 'tint', ref: rest[0], tint: rest[1] };
      }
      if (sub === 'list') {
        return { kind: 'frame', sub: 'list', json: hasFlag(rest, 'json') };
      }
      if (sub === 'contents') {
        return { kind: 'frame', sub: 'contents', ref: rest[0], json: hasFlag(rest, 'json') };
      }
      if (sub === 'fit') {
        return { kind: 'frame', sub: 'fit', ref: rest[0], padding: numFlag(rest, 'padding') };
      }
    }

    // Decision 76 — Google Health × study sessions (flags parsed in commands/health.ts).
    if (cmd === 'health') return { kind: 'health', sub, args: rest };

    // Decision 75 — the study coach (flags parsed in commands/coach.ts).
    if (cmd === 'coach') return { kind: 'coach', sub, args: rest };

    // Decision 29 — analytics reads
    if (cmd === 'analytics') {
      // Decision 74 — the read standard (brief, days, sessions, …).
      if (sub !== undefined && ['brief', 'days', 'sessions', 'tasks', 'habits', 'tags', 'patterns', 'series', 'timeline', 'explain'].includes(sub)) {
        return { kind: 'analytics', sub: 'read', read: sub, args: rest };
      }
      if (sub === 'show') {
        const rangeRaw = flag(rest, 'range');
        return {
          kind: 'analytics', sub: 'show',
          view: flag(rest, 'view'),
          range: positiveNum(rangeRaw, '--range'),
          metric: flag(rest, 'metric'),
          json: hasFlag(rest, 'json'),
        };
      }
      if (sub === 'totals') {
        const rangeRaw = flag(rest, 'range');
        return {
          kind: 'analytics', sub: 'totals',
          range: positiveNum(rangeRaw, '--range'),
          json: hasFlag(rest, 'json'),
        };
      }
      if (sub === 'streaks') {
        return { kind: 'analytics', sub: 'streaks', json: hasFlag(rest, 'json') };
      }
      // Decision 32 — window visibility (Station mode: its panel beside the terminal).
      if (sub === 'open' || sub === 'close' || sub === 'toggle') {
        return { kind: 'analytics', sub };
      }
      if (sub === 'summary') {
        return { kind: 'analytics', sub: 'summary', range: positiveNum(flag(rest, 'range'), '--range'), json: hasFlag(rest, 'json') };
      }
      // The settings panel's card list, from the CLI.
      if (sub === 'cards') return { kind: 'analytics', sub: 'cards', json: hasFlag(rest, 'json') };
      if (sub === 'hide' || sub === 'unhide') return { kind: 'analytics', sub, card: rest[0] };
      if (sub === 'reset-cards') return { kind: 'analytics', sub: 'reset-cards' };
      // Wipes every pomo span and the completion ledger: needs --yes.
      if (sub === 'clear-history') return { kind: 'analytics', sub: 'clear-history', yes: hasFlag(rest, 'yes') };
    }

    // Decision 29 — log reads (renderer-required)
    if (cmd === 'log') {
      if (sub === 'tail') {
        return { kind: 'log', sub: 'tail', limit: numFlag(rest, 'limit'), json: hasFlag(rest, 'json') };
      }
      if (sub === 'stats') {
        return { kind: 'log', sub: 'stats', json: hasFlag(rest, 'json') };
      }
    }

    if (cmd === 'sfx') {
      if (sub === 'play') return { kind: 'sfx', sub: 'play', clipId: rest[0] };
      if (sub === 'stop') return { kind: 'sfx', sub: 'stop' };
      if (sub === 'list') return { kind: 'sfx', sub: 'list' };
    }

    // Finished task cards on the canvas (engagement.md F6).
    if (cmd === 'finished') {
      if (sub === undefined || sub === 'status') return { kind: 'finished', sub: 'status' };
      if (sub === 'show' || sub === 'hide') return { kind: 'finished', sub };
      return { kind: 'finished', sub: 'policy', policy: sub };
    }

    // Close the day (engagement.md F11).
    if (cmd === 'recap') {
      if (sub === undefined || sub === 'today') return { kind: 'recap', sub: 'today' };
      if (sub === 'yesterday' || sub === 'week' || sub === 'show') return { kind: 'recap', sub };
    }

    // UI sounds (docs/06-requirements/ui-sounds.md F7).
    if (cmd === 'sound') {
      if (sub === undefined || sub === 'status') return { kind: 'sound', sub: 'status' };
      if (sub === 'list' || sub === 'on' || sub === 'off') return { kind: 'sound', sub };
      if (sub === 'pack') return { kind: 'sound', sub: 'pack', pack: rest[0] };
      if (sub === 'play') return { kind: 'sound', sub: 'play', moment: rest[0] };
      if (sub === 'volume' || sub === 'voice') {
        const v = rest[0] !== undefined ? Number(rest[0]) : NaN;
        return { kind: 'sound', sub, volume: Number.isFinite(v) ? v : undefined };
      }
    }

    // Ambient Radio — the mix in the open window.
    if (cmd === 'radio') {
      if (sub === 'list' || sub === 'status' || sub === 'stop') return { kind: 'radio', sub };
      if (sub === undefined) return { kind: 'radio', sub: 'status' };
      if (sub === 'play') return { kind: 'radio', sub: 'play', preset: rest[0] };
      if (sub === 'remove') return { kind: 'radio', sub: 'remove', preset: rest[0] };
      if (sub === 'volume') {
        const v = rest[0] !== undefined ? Number(rest[0]) : NaN;
        return { kind: 'radio', sub: 'volume', volume: Number.isFinite(v) ? v : undefined };
      }
    }

    return null;
  }
}

function parseAt(s: string): { x: number; y: number } | undefined {
  const parts = s.split(',');
  if (parts.length !== 2) return undefined;
  const x = Number(parts[0]);
  const y = Number(parts[1]);
  if (isNaN(x) || isNaN(y)) return undefined;
  return { x, y };
}

/** A length in minutes: "90", "90m", "90 min", "2h", "1.5h", "1h30". NaN when it isn't one. */
export function parseLengthMin(raw: string): number {
  const t = raw.trim().toLowerCase();
  let m = /^(\d+)\s*(?:m|min|mins|minutes)?$/.exec(t);
  if (m) return Number(m[1]);
  m = /^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)$/.exec(t);
  if (m) return Math.round(Number(m[1]) * 60);
  m = /^(\d+)h\s*(\d{1,2})(?:m|min)?$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return NaN;
}

/** "9:05" → "09:05", the way `todo when` and `pomo stop --at` already read it. */
function padHM(v: string | undefined): string | undefined {
  return v !== undefined && /^\d:\d{2}$/.test(v) ? `0${v}` : v;
}
