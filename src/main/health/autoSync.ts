// health-biometrics F57: syncs after what you do, on top of the 15-minute one
// (5 while a session runs). The phone sends the watch's minutes late, so the
// moments that matter (a session starting, a session ending, coming back to
// KRNL0) get a sync of their own, and the end of a session one more 10 minutes
// later. Every sync goes through HealthService.sync, which shares a running one
// and tells the window (the sync button and the watch light show these too).

/** Nothing starts within this long of the last sync's start (a running one is shared). */
export const MIN_GAP_MS = 2 * 60_000;
/** After a session ends, one more sync this much later. */
export const FOLLOW_UP_MS = 10 * 60_000;
/** Focus and opening the Health window sync only when the last sync is older than this. */
export const STALE_ON_RETURN_MS = 5 * 60_000;

/** F71: while a session runs, a sync this often, whether or not the Health window is open. */
export const SESSION_SYNC_MS = 5 * 60_000;

export type AutoSyncReason = 'start' | 'end' | 'focus' | 'open' | 'followUp' | 'session';
export type AutoSyncOutcome = 'ran' | 'notConnected' | 'tooSoon' | 'fresh' | 'alreadySynced';

export interface AutoSyncDeps {
  now(): number;
  /** Connected to Google, and not demo data. */
  canSync(): boolean;
  /** When the newest sync started (ms), running or done; null when none this run. */
  lastStart(): number | null;
  /** When the newest sync finished well (ms), from the stored state; null when never. */
  lastDone(): number | null;
  run(reason: AutoSyncReason): void;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

export class AutoSync {
  private followUp: unknown = null;
  /** The start of the sync the session's end ran (or found running); the follow-up skips if a later one ran. */
  private endSync: number | null = null;

  constructor(private readonly deps: AutoSyncDeps) {}

  trigger(reason: AutoSyncReason): AutoSyncOutcome {
    const { deps } = this;
    if (reason === 'start') this.cancelFollowUp();
    if (!deps.canSync()) { if (reason === 'end') this.cancelFollowUp(); return 'notConnected'; }
    const now = deps.now();
    if (reason === 'focus' || reason === 'open' || reason === 'session') {
      const newest = Math.max(deps.lastStart() ?? 0, deps.lastDone() ?? 0);
      if (now - newest <= (reason === 'session' ? SESSION_SYNC_MS - 5_000 : STALE_ON_RETURN_MS)) return 'fresh';
    }
    if (reason === 'followUp') {
      this.followUp = null;
      const last = deps.lastStart();
      if (last !== null && this.endSync !== null && last > this.endSync) return 'alreadySynced';
    }
    let outcome: AutoSyncOutcome = 'ran';
    const last = deps.lastStart();
    if (last !== null && now - last < MIN_GAP_MS) outcome = 'tooSoon';
    else deps.run(reason);
    if (reason === 'end') {
      this.cancelFollowUp();
      this.endSync = deps.lastStart() ?? now;
      this.followUp = deps.setTimer(() => { this.trigger('followUp'); }, FOLLOW_UP_MS);
    }
    return outcome;
  }

  private sessionTimer: unknown = null;
  private running = false;

  /**
   * F71: the timer runs (true) or not. While it runs, a sync every 5 minutes
   * (skipped when one ran in that time), wherever the person is in the app.
   */
  setRunning(running: boolean): void {
    if (running === this.running) return;
    this.running = running;
    if (this.sessionTimer !== null) this.deps.clearTimer(this.sessionTimer);
    this.sessionTimer = null;
    if (running) this.armSession();
  }

  private armSession(): void {
    this.sessionTimer = this.deps.setTimer(() => {
      this.sessionTimer = null;
      if (!this.running) return;
      this.trigger('session');
      this.armSession();
    }, SESSION_SYNC_MS);
  }

  /** A follow-up is waiting (tests and the status line). */
  get pendingFollowUp(): boolean { return this.followUp !== null; }

  cancelFollowUp(): void {
    if (this.followUp !== null) this.deps.clearTimer(this.followUp);
    this.followUp = null;
  }
}
