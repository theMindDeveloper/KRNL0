// The sync engine (Decision 51; state machine: krnl0-server docs/architecture/sync.md).
//
// One reconcile per document at a time (a promise chain per name), nothing held
// across network calls, so two devices can never wait on each other. Every
// conflict is resolved with boardMerge — the merge main already uses for the CLI.

import { mergeBoards, type MergeOptions } from '../boardMerge';
import { restoreDevice, sameContent, stripDevice, withDeviceNodeKeys } from './shape';
import { latestWins, noteEdits, splitStamps, stampsFor, withStamps } from './stamps';
import { isBlankBoard } from './blank';
import { dataDocOrder, HEALTH_FORGOTTEN, isDataDoc, isForgettable, mergeDataDoc, sameData } from '../health/mirror';
import {
  DocUnreadableError,
  SyncError,
  type DocBase,
  type Json,
  type Notice,
  type Stamps,
  type SyncHost,
  type SyncStatus,
  type SyncStore,
  type SyncTransport,
} from './types';

export interface EngineOptions {
  transport: SyncTransport;
  host: SyncHost;
  store: SyncStore;
  debounceMs?: number;
  /** Decision 77: wait after the last write to a health or coach file before sending it (F6). */
  dataDebounceMs?: number;
  /** Merges in a row on one document before sync pauses it (NF4). */
  maxConflicts?: number;
  onStatus?: (s: SyncStatus) => void;
  /** Said when a board was saved by a newer KRNL0 than this one (the web says: update the server). */
  newerAppMessage?: string;
  log?: (msg: string, fields?: Record<string, unknown>) => void;
  now?: () => number;
}

const isObject = (v: Json): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v);
const schemaOf = (body: Json): number | null => (isObject(body) && typeof body.schemaVersion === 'number' ? body.schemaVersion : null);
const entryId = (e: Json): string | null => (isObject(e) && typeof e.id === 'string' ? e.id : null);
const TIMELOG_CHUNK = 1000;
const MAX_EAGER_ASSET_BYTES = 50 * 1024 * 1024;

export class SyncEngine {
  private readonly t: SyncTransport;
  private readonly host: SyncHost;
  private readonly store: SyncStore;
  private readonly debounceMs: number;
  private readonly dataDebounceMs: number;
  private readonly maxConflicts: number;
  private readonly now: () => number;

  private chains = new Map<string, Promise<void>>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private busy = 0;
  private conflictsInRow = new Map<string, number>();
  private paused = new Set<string>();
  /** Why a document is paused, when it is not "too many conflicts" (e.g. too large). */
  private pauseReasons = new Map<string, string>();
  /** Files the server will not take (too large): they stay on this device. */
  private refusedAssets = new Set<string>();
  private readOnly = new Set<string>();
  private connected = false;
  /** krnl0-server S16: the server keeps health and coach documents (null until it said). */
  private serverData: boolean | null = null;
  /** What the server said it offers in its last hello. */
  private features: readonly string[] = [];
  private running = false;
  private connectionId: string | null = null;
  private closeLive: (() => void) | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 1000;
  private hadNetworkError = false;
  private status: SyncStatus = { state: 'off', lastSyncedAt: null, clockOffsetMs: null, readOnly: [], message: null };

  constructor(private readonly opts: EngineOptions) {
    this.t = opts.transport;
    this.host = opts.host;
    this.store = opts.store;
    this.debounceMs = opts.debounceMs ?? 300;
    this.dataDebounceMs = opts.dataDebounceMs ?? 3000;
    this.maxConflicts = opts.maxConflicts ?? 8;
    this.now = opts.now ?? Date.now;
  }

  getStatus(): SyncStatus { return this.status; }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.setState('connecting');
    this.closeLive = this.t.connect({
      onOpen: ({ connectionId, serverTime, features }) => {
        this.connectionId = connectionId;
        this.t.setConnectionId(connectionId);
        this.connected = true;
        this.serverData = features?.includes('data') === true;
        this.features = features ?? [];
        this.retryDelay = 1000;
        // The engine's own clock, the one its stamps use (F10, F21).
        if (Number.isFinite(serverTime)) this.measured(serverTime - this.now());
        void this.catchUp();
      },
      onNotice: (n) => this.onNotice(n),
      onPong: ({ serverTime, sentAt, receivedAt }) => {
        // Half the round trip (measured by the transport) is the way back.
        if (Number.isFinite(serverTime)) this.measured(Math.round(serverTime + (receivedAt - sentAt) / 2 - this.now()));
      },
      onClose: ({ retrying, kind, message }) => {
        this.connected = false;
        this.connectionId = null;
        this.t.setConnectionId(null);
        if (!retrying) {
          this.stopTimers();
          this.setState(kind === 'auth' || kind === 'certificate' ? 'signed-out' : 'update', message);
          return;
        }
        this.refresh();
      },
    });
  }

  stop(): void {
    this.running = false;
    this.connected = false;
    this.stopTimers();
    this.closeLive?.();
    this.closeLive = null;
    this.setState('off');
  }

  private measured(offsetMs: number): void {
    this.status = { ...this.status, clockOffsetMs: offsetMs };
    this.store.setClockOffset(offsetMs);
  }

  // ── Edit stamps (Decision 53) ───────────────────────────────────────────

  /** Server time now, and whether this device has ever measured its clock. */
  private serverNow(): { at: number; trusted: boolean } {
    const offset = this.status.clockOffsetMs ?? this.store.clockOffset();
    return { at: this.now() + (offset ?? 0), trusted: offset !== null };
  }

  /** Stamps what this device changed since the base. Nothing before a document's first agreement. */
  private noteEdits(name: string, local: Json, base: DocBase | null): Stamps {
    const stamps = this.store.getStamps(name) ?? {};
    if (!base || base.body === null) return stamps;
    const { at, trusted } = this.serverNow();
    const next = noteEdits(stamps, this.host.normalize(name, base.body), local, at, trusted);
    if (next !== stamps) this.store.setStamps(name, next);
    return next;
  }

  /** How sync settles what the merge cannot: the later edit, and an edited item over a delete. */
  private mergeOptions(mine: { stamps: Stamps; body: Json }, theirs: { stamps: Stamps; body: Json }): MergeOptions {
    return { resolve: latestWins(mine, theirs), keepEdited: true };
  }

  /** The server's body without its stamp table, migrated and without per-device keys, and the table. */
  private fromServer(name: string, body: Json): { body: Json; stamps: Stamps } {
    const s = splitStamps(body);
    return { body: stripDevice(name, this.host.normalize(name, s.body)), stamps: s.stamps };
  }

  /** The local body as sync compares it (a stamp table an older KRNL0 left in the file is not content). */
  private fromHost(name: string, full: Json): Json {
    return stripDevice(name, this.host.normalize(name, splitStamps(full).body));
  }

  private stopTimers(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  /** The device changed a document (board save, CLI, board list). Debounced. */
  changed(name: string): void {
    if (!this.running) return;
    if (isDataDoc(name)) {
      if (!this.syncsData()) return;
      this.debounce(`data:${name}`, () => this.enqueue('data', async () => {
        if (name === HEALTH_FORGOTTEN) {
          // A forget made here (F9): the marker goes up, then every health document is purged.
          this.noticeOwnForget();
          if (this.store.flag('health-forget-pending')) return this.purgeRemoteHealth();
        }
        return this.reconcileData(name);
      }), this.dataDebounceMs);
      return;
    }
    this.paused.delete(name);
    this.pauseReasons.delete(name);
    this.conflictsInRow.delete(name);
    this.debounce(`doc:${name}`, () => this.enqueue(name, () => this.reconcile(name)));
  }

  /** New local time-log entries (already written to the device's own log). */
  timelogAppended(boardId: string, entries: Json[]): void {
    if (entries.length === 0) return;
    this.store.addPendingTimelog(entries.map((entry) => ({ boardId, month: this.host.monthOf(entry), entry })));
    if (!this.running) return;
    this.debounce('timelog', () => this.enqueue('timelog', () => this.flushTimelog()));
  }

  /** A new local image or media file. */
  assetAdded(id: string): void {
    if (!this.running) return;
    this.enqueue(`asset:${id}`, () => this.uploadAsset(id));
  }

  /** Resolves when every queued job and debounce has finished (tests, shutdown). */
  async idle(): Promise<void> {
    for (;;) {
      const pending = [...this.chains.values()];
      if (pending.length === 0 && this.timers.size === 0) return;
      if (pending.length === 0) await new Promise((r) => setTimeout(r, this.debounceMs + 5));
      else await Promise.allSettled(pending);
    }
  }

  /** Everything again: after a reconnect, or from "tap to retry". */
  async syncNow(): Promise<void> {
    this.paused.clear();
    this.pauseReasons.clear();
    this.conflictsInRow.clear();
    await this.catchUp();
  }

  // ── Scheduling ──────────────────────────────────────────────────────────

  private debounce(key: string, fn: () => void, ms = this.debounceMs): void {
    const prev = this.timers.get(key);
    if (prev) clearTimeout(prev);
    this.timers.set(key, setTimeout(() => { this.timers.delete(key); fn(); }, ms));
    this.refresh();
  }

  /** Runs jobs for one key one after another; different keys run independently. */
  private enqueue(key: string, job: () => Promise<void>): Promise<void> {
    const prev = this.chains.get(key) ?? Promise.resolve();
    this.busy++;
    this.refresh();
    const next = prev.then(job).catch((err: unknown) => this.onJobError(key, err)).finally(() => {
      this.busy--;
      if (this.chains.get(key) === next) this.chains.delete(key);
      this.refresh();
    });
    this.chains.set(key, next);
    return next;
  }

  private onJobError(key: string, err: unknown): void {
    if (err instanceof DocUnreadableError) {
      // Decision 71 F6: damaged or locked here is not deleted. Leave it, look again later.
      this.opts.log?.('sync skipped an unreadable document', { key, error: err.message });
      this.scheduleRetry();
      return;
    }
    if (err instanceof SyncError && err.kind === 'certificate') {
      this.stop();
      this.setState('signed-out', err.message);
      return;
    }
    if (err instanceof SyncError && err.kind === 'refused') {
      // The server will never take it: no retry storm. A document pauses with
      // the reason; the rest keeps syncing.
      if (key === 'boards' || key.startsWith('board:')) { this.pause(key, err.message); return; }
      this.opts.log?.('sync refused', { key, error: err.message });
      this.refresh();
      return;
    }
    if (err instanceof SyncError && err.kind === 'auth') {
      this.stop();
      this.setState('signed-out', 'This device is no longer paired. Connect again.');
      return;
    }
    if (err instanceof SyncError && err.kind === 'network') {
      this.hadNetworkError = true;
      this.scheduleRetry();
      return;
    }
    this.opts.log?.('sync job failed', { key, error: err instanceof Error ? err.message : String(err) });
    this.hadNetworkError = true;
    this.scheduleRetry();
  }

  private scheduleRetry(): void {
    if (!this.running || this.retryTimer) return;
    const jitter = 0.8 + Math.random() * 0.4;
    const delay = Math.round(this.retryDelay * jitter);
    this.retryDelay = Math.min(60_000, this.retryDelay * 2);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.connected) void this.catchUp();
    }, delay);
  }

  // ── Notices and catch-up ────────────────────────────────────────────────

  private onNotice(n: Notice): void {
    if (n.by !== null && n.by === this.connectionId) return; // our own write (NF4)
    if (n.kind === 'doc' && isDataDoc(n.name)) {
      if (!this.syncsData() || this.host.data!.wants?.(n.name) === false) return;
      const agreed = this.store.dataAgreed?.(n.name) ?? null;
      if (agreed && agreed.rev >= n.rev) return;
      void this.enqueue('data', () => this.reconcileData(n.name, { rev: n.rev, deleted: n.deleted }));
    } else if (n.kind === 'doc') {
      const base = this.store.getBase(n.name);
      if (base && base.rev >= n.rev) return;
      void this.enqueue(n.name, () => this.reconcile(n.name, { rev: n.rev, deleted: n.deleted }));
    } else if (n.kind === 'timelog') {
      void this.enqueue(`tl:${n.boardId}`, () => this.pullTimelog(n.boardId, [n.month]));
    } else if (!n.deleted) {
      void this.enqueue(`asset:${n.id}`, () => this.downloadAsset(n.id));
    }
  }

  private async catchUp(): Promise<void> {
    if (!this.connected) return;
    this.hadNetworkError = false;
    let listing: Awaited<ReturnType<SyncTransport['listDocs']>>;
    try {
      listing = await this.t.listDocs();
    } catch (err) {
      this.onJobError('catch-up', err);
      return;
    }
    const remote = new Map(listing.map((d) => [d.name, d]));
    const names = new Set<string>([...remote.keys(), ...this.host.localDocs()]);
    // The board list first: it decides which boards this device has.
    const ordered = [...names].sort((a, b) => (a === 'boards' ? -1 : b === 'boards' ? 1 : a.localeCompare(b)));
    const jobs: Promise<void>[] = [];
    for (const name of ordered) {
      if (name !== 'boards' && !name.startsWith('board:')) continue;
      const r = remote.get(name);
      const base = this.store.getBase(name);
      const hint = r ? { rev: r.rev, deleted: !!r.deleted } : { rev: 0, deleted: false };
      const job = this.enqueue(name, () => this.reconcile(name, hint, base === null && r === undefined));
      if (name === 'boards') await job; else jobs.push(job);
    }
    jobs.push(this.enqueue('timelog', () => this.seedAndFlushTimelog()));
    jobs.push(this.enqueue('timelog-pull', () => this.pullAllTimelog()));
    jobs.push(this.enqueue('assets', () => this.syncAssets()));
    if (this.syncsData()) jobs.push(this.enqueue('data', () => this.syncAllData(listing)));
    await Promise.allSettled(jobs);
    if (!this.hadNetworkError) {
      this.status = { ...this.status, lastSyncedAt: this.now() };
      this.refresh();
    }
  }

  // ── Documents ───────────────────────────────────────────────────────────

  /**
   * Brings one document into agreement with the server. `hint` is what a
   * notice or the listing said the server has; `newOnServer` means the server
   * has never seen it (skip the download).
   */
  private async reconcile(name: string, hint?: { rev: number; deleted: boolean }, newOnServer = false): Promise<void> {
    if (this.readOnly.has(name) || this.paused.has(name)) return;
    for (let round = 0; ; round++) {
      const localFull = this.host.read(name);
      const base = this.store.getBase(name);
      const local = localFull === null ? null : this.fromHost(name, localFull);

      // Decision 71 F4: this device recovered the board after it was damaged.
      // The recovered copy is not an edit: take the server's board and keep
      // only what changed here since the recovery.
      const recovered = local !== null ? this.host.recovered?.(name) ?? null : null;
      if (recovered !== null && local !== null) {
        if (await this.mergeRecovered(name, local, recovered)) continue;
      }

      // Deleted on this device since the last agreement.
      if (local === null) {
        if (base && base.body !== null) {
          const r = await this.t.deleteDoc(name, base.rev);
          if (r.ok) { this.store.setBase(name, { rev: r.rev, body: null }); this.store.setStamps(name, null); return; }
          if (r.reason === 'missing') { this.store.setBase(name, null); this.store.setStamps(name, null); return; }
          // Changed elsewhere after our base: the delete still wins (the other device keeps its copy aside).
          this.store.setBase(name, { rev: r.rev, body: r.deleted ? null : this.fromServer(name, r.body).body });
          if (r.deleted) { this.store.setStamps(name, null); return; }
          if (round > this.maxConflicts) return this.pause(name);
          continue;
        }
        if (hint && hint.rev > 0 && !hint.deleted) return this.download(name, localFull);
        return;
      }

      const localChanged = !base || base.body === null || !sameContent(local, base.body);
      if (!localChanged) {
        if (hint && base && hint.rev === base.rev) return;
        return this.download(name, localFull);
      }

      // A device that never synced, holding only an untouched new board, takes the server's.
      if (!base && !newOnServer && this.host.isPristine?.(name) && hint && hint.rev > 0 && !hint.deleted) {
        return this.download(name, localFull);
      }

      // What changed here gets its time, and travels with the upload (F21).
      const stamps = stampsFor(local, this.serverNow().at, this.noteEdits(name, local, base));
      this.store.setStamps(name, stamps);
      // Decision 71 F7: an empty board from this device is meant (a reset, or
      // every item removed by hand); a recovered one never gets here.
      const intent = name.startsWith('board:') && isBlankBoard(local) ? { intent: 'empty' as const } : undefined;
      // Decision 61 — the upload keeps this device's window places for older versions.
      const r = await this.t.putDoc(name, base?.rev ?? 0, withStamps(withDeviceNodeKeys(name, local, this.host.read(name)), stamps), intent);
      if (r.ok) {
        this.store.setBase(name, { rev: r.rev, body: local });
        this.conflictsInRow.delete(name);
        return;
      }
      if (r.reason === 'wipe') {
        // The server would not let an empty board replace its board: take its copy.
        this.opts.log?.('server kept its board over an empty one', { doc: name, rev: r.rev });
        if (r.body !== null) this.adopt(name, r.rev, r.body);
        return;
      }
      if (r.reason === 'schema') {
        this.readOnly.add(name);
        this.status = { ...this.status, readOnly: [...this.readOnly] };
        this.setState('update', this.opts.newerAppMessage ?? 'A newer KRNL0 saved this board. Update KRNL0 to keep syncing it.');
        return;
      }
      // Conflict: someone else wrote since our base.
      if (r.deleted || r.body === null) {
        if (r.deleted) {
          this.host.remove(name);
          this.store.setBase(name, { rev: r.rev, body: null });
          this.store.setStamps(name, null);
          return;
        }
        // The server lost it (restored from an older backup): upload ours as new.
        this.store.setBase(name, null);
        if (round > this.maxConflicts) return this.pause(name);
        continue;
      }
      const server = this.fromServer(name, r.body);
      const theirs = server.body as Record<string, Json>;
      const baseBody = (base?.body !== null && base?.body !== undefined ? this.host.normalize(name, base.body) : {}) as Record<string, Json>;
      const merged = mergeBoards(baseBody, local as Record<string, Json>, theirs, this.mergeOptions({ stamps, body: local }, server));
      this.store.setBase(name, { rev: r.rev, body: theirs });
      this.store.setStamps(name, stampsFor(merged, this.serverNow().at, stamps, server.stamps));
      if (!sameContent(merged, local)) this.host.write(name, restoreDevice(name, merged, this.host.read(name)));
      const n = (this.conflictsInRow.get(name) ?? 0) + 1;
      this.conflictsInRow.set(name, n);
      if (n > this.maxConflicts) return this.pause(name);
      // Loop: upload the merge on top of the server's revision.
    }
  }

  /** Take the server's body as this device's board and agreed base. */
  private adopt(name: string, rev: number, body: Json): void {
    const server = this.fromServer(name, body);
    const current = this.host.read(name);
    const currentSynced = current === null ? null : this.fromHost(name, current);
    if (currentSynced === null || !sameContent(server.body, currentSynced)) this.host.write(name, restoreDevice(name, server.body, current));
    this.store.setBase(name, { rev, body: server.body });
    this.store.setStamps(name, stampsFor(server.body, this.serverNow().at, this.store.getStamps(name) ?? {}, server.stamps));
  }

  /**
   * Decision 71 F4 — merge the server's board into a board recovered from a
   * copy: mergeBoards(recovered, local, server). True when it merged (the
   * caller loops to upload what changed here since the recovery); false when
   * the server has no copy (the recovered board uploads as usual).
   */
  private async mergeRecovered(name: string, local: Json, recoveredFull: Json): Promise<boolean> {
    const r = await this.t.getDoc(name);
    if (r.deleted || r.body === null) {
      this.host.clearRecovered?.(name);
      return false;
    }
    const sv = schemaOf(r.body);
    if (sv !== null && sv > this.host.schemaVersion) {
      this.host.clearRecovered?.(name);
      return false; // the normal path makes it read-only
    }
    const server = this.fromServer(name, r.body);
    const recovered = this.fromHost(name, recoveredFull);
    const stamps = this.noteEdits(name, local, { rev: r.rev, body: recovered });
    const merged = mergeBoards(recovered as Record<string, Json>, local as Record<string, Json>, server.body as Record<string, Json>, this.mergeOptions({ stamps, body: local }, server));
    this.store.setBase(name, { rev: r.rev, body: server.body });
    this.store.setStamps(name, stampsFor(merged, this.serverNow().at, stamps, server.stamps));
    if (!sameContent(merged, local)) this.host.write(name, restoreDevice(name, merged, this.host.read(name)));
    this.host.clearRecovered?.(name);
    this.opts.log?.('recovered board merged with the server', { doc: name, rev: r.rev });
    return true;
  }

  private async download(name: string, localFull: Json | null): Promise<void> {
    const r = await this.t.getDoc(name);
    if (r.deleted) {
      if (localFull !== null) this.host.remove(name);
      this.store.setBase(name, { rev: r.rev, body: null });
      this.store.setStamps(name, null);
      return;
    }
    if (r.body === null) {
      // Not on the server (yet): nothing to take.
      return;
    }
    const sv = schemaOf(r.body);
    if (sv !== null && sv > this.host.schemaVersion) {
      this.readOnly.add(name);
      this.status = { ...this.status, readOnly: [...this.readOnly] };
      this.setState('update', this.opts.newerAppMessage ?? 'A newer KRNL0 saved this board. Update KRNL0 to keep syncing it.');
      return;
    }
    const server = this.fromServer(name, r.body);
    const theirs = server.body;
    const current = this.host.read(name);
    const currentSynced = current === null ? null : this.fromHost(name, current);
    const base = this.store.getBase(name);
    // A local edit landed while we were downloading: merge rather than overwrite.
    if (currentSynced !== null && base && base.body !== null && !sameContent(currentSynced, base.body)) {
      const stamps = this.noteEdits(name, currentSynced, base);
      const merged = mergeBoards(this.host.normalize(name, base.body) as Record<string, Json>, currentSynced as Record<string, Json>, theirs as Record<string, Json>, this.mergeOptions({ stamps, body: currentSynced }, server));
      this.store.setBase(name, { rev: r.rev, body: theirs });
      this.store.setStamps(name, stampsFor(merged, this.serverNow().at, stamps, server.stamps));
      if (!sameContent(merged, currentSynced)) this.host.write(name, restoreDevice(name, merged, current));
      this.changed(name);
      return;
    }
    if (currentSynced === null || !sameContent(theirs, currentSynced)) this.host.write(name, restoreDevice(name, theirs, current));
    this.store.setBase(name, { rev: r.rev, body: theirs });
    this.store.setStamps(name, stampsFor(theirs, this.serverNow().at, this.store.getStamps(name) ?? {}, server.stamps));
  }

  private pause(name: string, reason?: string): void {
    this.paused.add(name);
    if (reason) this.pauseReasons.set(name, reason);
    this.opts.log?.(reason ? 'sync paused' : 'sync paused after repeated conflicts', { doc: name, ...(reason ? { reason } : {}) });
    this.setState('paused', reason ?? 'Sync paused — tap to retry.');
  }

  // ── Health and the coach's log (Decision 77) ───────────────────────────
  //
  // Merged by content (shared/health/mirror.ts), so no base body is kept:
  // only the agreed revision and the local file's version then. Every data
  // job runs on one chain ('data'), one document at a time: a year of days
  // goes up in the background without crowding the boards.

  private syncsData(): boolean {
    // F12: only with a server that keeps health (an older one would hand it to older apps); else it stays here
    return this.serverData === true && !!this.host.data && !!this.store.dataAgreed && !!this.store.setDataAgreed && !this.host.data.paused?.();
  }

  /** F12: whether the server keeps health and coach documents; null until it said. */
  serverKeepsData(): boolean | null { return this.serverData; }

  /** krnl0-server S16/S17: the server said it offers this ('healthSync': it syncs Google Health). */
  serverHasFeature(name: string): boolean { return this.features.includes(name); }

  /**
   * F5: compares every local data document with what was last agreed and
   * sends what changed. Catches writes no observer saw (the krnl CLI in
   * another process: a forget, a sync) and is cheap (file size and time).
   */
  scanData(): void {
    if (!this.running || !this.connected || !this.syncsData()) return;
    void this.enqueue('data', async () => {
      this.noticeOwnForget();
      if (this.store.flag('health-forget-pending')) await this.purgeRemoteHealth();
      const data = this.host.data!;
      for (const name of data.list().sort(dataDocOrder)) {
        if (!this.connected) return;
        const a = this.store.dataAgreed!(name);
        if (!a || a.ver !== data.version(name)) await this.reconcileDataSafely(name);
      }
    });
  }

  /** F9: a forget made on this device (the window, or the CLI in another process) shows as a new local marker. */
  private noticeOwnForget(): void {
    const data = this.host.data!;
    const at = data.forgottenAt();
    if (!at || this.store.flag(`health-forgotten:${at}`)) return;
    const ver = data.version(HEALTH_FORGOTTEN);
    const agreed = this.store.dataAgreed!(HEALTH_FORGOTTEN);
    if (ver !== null && agreed?.ver !== ver) {
      this.store.setFlag('health-forget-pending', true);
      this.store.setFlag(`health-forgotten:${at}`, true); // this device's own files are already gone
    }
  }

  /** The owner forgot their health data on this device (F9): purge the server's copies, now or when it is back. */
  forgetHealth(): void {
    if (!this.syncsData()) return;
    this.store.setFlag('health-forget-pending', true);
    if (!this.running) return;
    void this.enqueue('data', () => this.purgeRemoteHealth());
  }

  /** F9: the marker first (other devices drop their copies before the deletes reach them), then every health document with its history and backups. */
  private async purgeRemoteHealth(): Promise<void> {
    if (!this.store.flag('health-forget-pending')) return;
    await this.reconcileData(HEALTH_FORGOTTEN);
    const listing = await this.t.listDocs();
    for (const d of listing) {
      if (!isForgettable(d.name) || d.deleted) continue;
      let rev = d.rev;
      for (let round = 0; round < 3; round++) {
        const r = await this.t.deleteDoc(d.name, rev, { purge: true });
        if (r.ok) { this.store.setDataAgreed!(d.name, { rev: r.rev, ver: null }); break; }
        if (r.reason === 'missing') { this.store.setDataAgreed!(d.name, null); break; }
        if (r.deleted) { this.store.setDataAgreed!(d.name, { rev: r.rev, ver: null }); break; }
        rev = r.rev; // written since the listing: delete that revision
      }
    }
    this.store.setFlag('health-forget-pending', false);
  }

  /** Catch-up for data documents (F5): the forget marker first, then today, then the rest. */
  private async syncAllData(listing: Array<{ name: string; rev: number; deleted?: boolean }>): Promise<void> {
    const data = this.host.data!;
    this.noticeOwnForget();
    if (this.store.flag('health-forget-pending')) await this.purgeRemoteHealth();
    const remote = new Map(listing.filter((d) => isDataDoc(d.name)).map((d) => [d.name, d]));
    const hintOf = (name: string): { rev: number; deleted: boolean } => {
      const r = remote.get(name);
      return r ? { rev: r.rev, deleted: !!r.deleted } : { rev: 0, deleted: false };
    };
    await this.reconcileData(HEALTH_FORGOTTEN, hintOf(HEALTH_FORGOTTEN));
    this.applyForget();
    const names = [...new Set([...remote.keys(), ...data.list()])].filter((n) => n !== HEALTH_FORGOTTEN && data.wants?.(n) !== false).sort(dataDocOrder);
    for (const name of names) {
      if (!this.connected) return;
      await this.reconcileDataSafely(name, hintOf(name));
    }
  }

  /** One document of a pass: a damaged file is left alone (Decision 71 F6) and the pass goes on. */
  private async reconcileDataSafely(name: string, hint?: { rev: number; deleted: boolean }): Promise<void> {
    try {
      await this.reconcileData(name, hint);
    } catch (err) {
      if (!(err instanceof DocUnreadableError)) throw err;
      this.opts.log?.('sync skipped an unreadable health file', { doc: name, error: err.message });
    }
  }

  /** F9: a forget seen from another device: drop what this device wrote before it (once per forget). */
  private applyForget(): void {
    const at = this.host.data!.forgottenAt();
    if (!at || this.store.flag(`health-forgotten:${at}`)) return;
    const dropped = this.host.data!.dropBefore(at);
    for (const name of dropped) {
      const agreed = this.store.dataAgreed!(name);
      // Already gone on the server (the forgetting device purged it): nothing to delete there.
      if (agreed && agreed.ver !== null) this.store.setDataAgreed!(name, { rev: agreed.rev, ver: null });
    }
    this.store.setFlag(`health-forgotten:${at}`, true);
    if (dropped.length) this.opts.log?.('health dropped after a forget on another device', { at, files: dropped.length });
  }

  /**
   * Brings one data document into agreement (F2–F5): send what changed here,
   * fetch what changed there, merge when both did. Never pauses: a document
   * that keeps conflicting is left for the next catch-up.
   */
  private async reconcileData(name: string, hint?: { rev: number; deleted: boolean }): Promise<void> {
    const data = this.host.data!;
    const getAgreed = (): ReturnType<NonNullable<SyncStore['dataAgreed']>> => this.store.dataAgreed!(name);
    const setAgreed = (a: { rev: number; ver: string | null } | null): void => this.store.setDataAgreed!(name, a);
    const forgottenAt = (): string | null => data.forgottenAt();
    let fetch = false;
    for (let round = 0; ; round++) {
      if (round > this.maxConflicts) { this.opts.log?.('health sync gave up for now', { doc: name }); return; }
      const agreed = getAgreed();
      const ver = data.version(name);

      if (fetch || (ver !== null && agreed && agreed.ver === ver && hint && hint.rev > agreed.rev)) {
        // The server has something newer: take it, merged with ours.
        fetch = false;
        const r = await this.t.getDoc(name);
        if (r.deleted) {
          // A delete alone never removes health data here: only the forget marker does (F9).
          // What this device still has is newer than the forget, or an older app's mistake: it goes back up.
          if (data.version(name) !== null) { setAgreed({ rev: r.rev, ver: '' }); continue; }
          setAgreed({ rev: r.rev, ver: null });
          return;
        }
        if (r.body === null) { if (ver === null) setAgreed(null); else { setAgreed(null); continue; } return; }
        const local = data.read(name);
        const merged = local === null ? r.body : mergeDataDoc(name, local, r.body, { forgottenAt: forgottenAt() });
        // Read and write with no wait in between: a minute the app wrote meanwhile is never overwritten.
        if (local === null || !sameData(merged, local)) data.write(name, merged);
        if (sameData(merged, r.body)) { setAgreed({ rev: r.rev, ver: data.version(name) }); if (name === HEALTH_FORGOTTEN) this.applyForget(); return; }
        setAgreed({ rev: r.rev, ver: '' }); // our part of the merge goes up next round
        continue;
      }

      if (ver === null) {
        if (agreed && agreed.ver !== null) {
          // Gone here, but not forgotten (only a forget deletes on the server, F9):
          // a lost or moved-aside file is fetched back.
          setAgreed({ rev: agreed.rev, ver: null });
          fetch = true;
          continue;
        }
        const remoteRev = hint ? hint.rev : agreed ? agreed.rev + 1 : 1;
        if (hint?.deleted) { setAgreed({ rev: hint.rev, ver: null }); return; }
        if (remoteRev > (agreed?.rev ?? 0)) { fetch = true; continue; }
        return;
      }

      if (agreed && agreed.ver === ver) {
        if (hint?.deleted && hint.rev > agreed.rev) {
          // Deleted there but still here (not forgotten): it goes back up (F9).
          setAgreed({ rev: hint.rev, ver: '' });
          continue;
        }
        return; // nothing changed on either side
      }

      // Changed here: send it on top of what we last agreed.
      const sent = data.read(name);
      if (sent === null) continue;
      const r = await this.t.putDoc(name, agreed?.rev ?? 0, sent, { history: 'latest' });
      // `ver` is the version read before sending: a write meanwhile shows as changed and goes up next.
      if (r.ok) { setAgreed({ rev: r.rev, ver }); if (name === HEALTH_FORGOTTEN) this.applyForget(); return; }
      if (r.reason !== 'conflict') { this.opts.log?.('health sync refused', { doc: name, reason: r.reason }); return; }
      if (r.deleted || r.body === null) {
        // Deleted there (a forget elsewhere, or gone): ours is newer than our last agreement, so it goes up as new.
        setAgreed({ rev: r.rev, ver: '' });
        continue;
      }
      // Merge with the file as it is now (the app may have written a minute while we waited).
      const local = data.read(name);
      if (local === null) { setAgreed({ rev: r.rev, ver: '' }); continue; }
      const merged = mergeDataDoc(name, local, r.body, { forgottenAt: forgottenAt() });
      if (!sameData(merged, local)) data.write(name, merged);
      if (sameData(merged, r.body)) { setAgreed({ rev: r.rev, ver: data.version(name) }); return; }
      setAgreed({ rev: r.rev, ver: '' });
    }
  }

  // ── Time log ────────────────────────────────────────────────────────────

  private async seedAndFlushTimelog(): Promise<void> {
    for (const boardId of this.host.timelogBoards()) {
      const key = `timelog-seeded:${boardId}`;
      if (this.store.flag(key)) continue;
      const all = this.host.timelogAll(boardId);
      this.store.addPendingTimelog(all.map((entry) => ({ boardId, month: this.host.monthOf(entry), entry })));
      await this.flushTimelog();
      this.store.setFlag(key, true);
    }
    await this.flushTimelog();
  }

  private async flushTimelog(): Promise<void> {
    const pending = this.store.pendingTimelog();
    if (pending.length === 0) return;
    const byBoard = new Map<string, typeof pending>();
    for (const p of pending) byBoard.set(p.boardId, [...(byBoard.get(p.boardId) ?? []), p]);
    for (const [boardId, items] of byBoard) {
      for (let i = 0; i < items.length; i += TIMELOG_CHUNK) {
        const chunk = items.slice(i, i + TIMELOG_CHUNK);
        await this.t.appendTimelog(boardId, chunk.map((c) => ({ month: c.month, entry: c.entry })));
        this.store.dropPendingTimelog(new Set(chunk.map((c) => entryId(c.entry)).filter((x): x is string => x !== null)));
      }
    }
  }

  private async pullAllTimelog(): Promise<void> {
    const boards = await this.t.listTimelog();
    for (const b of boards) await this.pullTimelog(b.id, b.months);
  }

  private async pullTimelog(boardId: string, months: string[]): Promise<void> {
    if (months.length === 0) return;
    const sorted = [...months].sort();
    // Months come in contiguous ranges of at most 60 (server limit).
    for (let i = 0; i < sorted.length; i += 60) {
      const part = sorted.slice(i, i + 60);
      const got = await this.t.queryTimelog(boardId, part[0] as string, part[part.length - 1] as string);
      for (const [month, entries] of Object.entries(got)) this.host.timelogMerge(boardId, month, entries);
    }
  }

  // ── Assets ──────────────────────────────────────────────────────────────

  private async syncAssets(): Promise<void> {
    const remote = await this.t.listAssets();
    const remoteIds = new Set(remote.map((a) => a.id));
    const local = this.host.assets();
    const localIds = new Set(local.map((a) => a.id));
    for (const a of local) if (!remoteIds.has(a.id) && !this.store.flag(`asset-refused:${a.id}`)) await this.uploadAsset(a.id);
    for (const a of remote) if (!localIds.has(a.id) && a.size <= MAX_EAGER_ASSET_BYTES) await this.downloadAsset(a.id);
  }

  private async uploadAsset(id: string): Promise<void> {
    if (this.store.flag(`asset-refused:${id}`)) { this.refusedAssets.add(id); return; }
    const a = this.host.readAsset(id);
    if (!a) return;
    try {
      await this.t.putAsset(id, a.ext, a.bytes);
    } catch (err) {
      if (!(err instanceof SyncError && err.kind === 'refused')) throw err;
      // Too large for the server: it stays here, and is not tried again.
      this.store.setFlag(`asset-refused:${id}`, true);
      this.refusedAssets.add(id);
      this.opts.log?.('asset refused', { id, error: err.message });
    }
  }

  private async downloadAsset(id: string): Promise<void> {
    if (this.host.assets().some((a) => a.id === id)) return;
    const got = await this.t.getAsset(id);
    if (got) this.host.writeAsset(id, got.ext, got.bytes);
  }

  // ── Status ──────────────────────────────────────────────────────────────

  private setState(state: SyncStatus['state'], message: string | null = null): void {
    this.status = { ...this.status, state, message };
    this.opts.onStatus?.(this.status);
  }

  private refresh(): void {
    if (!this.running) return;
    const s = this.status.state;
    if (s === 'signed-out') return;
    let next: SyncStatus['state'];
    let message: string | null = null;
    if (this.readOnly.size > 0) { next = 'update'; message = this.opts.newerAppMessage ?? 'A newer KRNL0 saved a board. Update KRNL0 to keep syncing it.'; }
    else if (this.paused.size > 0) { next = 'paused'; message = [...this.pauseReasons.values()][0] ?? 'Sync paused — tap to retry.'; }
    else if (!this.connected) next = s === 'connecting' ? 'connecting' : 'offline';
    else if (this.busy > 0 || this.timers.size > 0) next = 'syncing';
    else next = this.hadNetworkError ? 'offline' : 'synced';
    if (next === 'synced' && this.refusedAssets.size > 0) {
      const n = this.refusedAssets.size;
      message = `${n === 1 ? 'A file is' : `${n} files are`} too large for the server (images 25 MB, other files 500 MB) and stay${n === 1 ? 's' : ''} on this device.`;
    }
    if (next === 'synced' && s !== 'synced') this.status = { ...this.status, lastSyncedAt: this.now() };
    if (next !== s || message !== this.status.message) this.setState(next, message);
  }
}

export type { DocBase };
