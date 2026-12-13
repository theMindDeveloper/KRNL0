// Sync with the owner's KRNL0 server (Decision 51, docs/06-requirements/server-sync.md).
// Shared by the desktop main process and the web build: no Node or Electron imports.
// Wire format: krnl0-server docs/architecture/protocol.md; states: sync.md.

export type Json = unknown;

/** [server-time ms, value fingerprint] or, before any clock measurement, [ms, fingerprint, 1] (stamps.ts). */
export type Stamps = Record<string, [number, string] | [number, string, 1]>;

export const PROTOCOL = 1;

/** A document as the server holds it. */
export interface RemoteDoc {
  rev: number;
  /** null when missing or deleted. */
  body: Json | null;
  deleted: boolean;
}

export interface DocListing {
  name: string;
  rev: number;
  deleted?: boolean;
}

export type PutResult =
  | { ok: true; rev: number }
  | { ok: false; reason: 'conflict'; rev: number; body: Json | null; deleted: boolean }
  | { ok: false; reason: 'schema'; storedSchemaVersion: number }
  /** Decision 71: the server refused to replace a board with content by an empty one. */
  | { ok: false; reason: 'wipe'; rev: number; body: Json | null };

/** What a document upload says about itself (Decision 71). */
export interface PutOptions {
  /** 'empty': this device emptied the board on purpose (a reset, or every item removed by hand). */
  intent?: 'empty';
  /** krnl0-server S16: keep no history of this document (data the app merges itself). */
  history?: 'latest';
}

/** krnl0-server S16: a delete that also removes the document's history and its copies in backups (the owner's forget). */
export interface DeleteOptions { purge?: boolean }

/** One stored revision of a document on the server (Decision 71 F9). */
export interface DocRevision {
  rev: number;
  updatedAt: string;
  size: number;
  deleted: boolean;
  /** Windows, plans and habits in that revision (boards only). */
  summary: { nodes: number; items: number } | null;
}

/**
 * Decision 71 F6: a document this device has but cannot read right now
 * (damaged or locked). It is neither missing nor deleted: sync leaves it alone.
 */
export class DocUnreadableError extends Error {
  constructor(readonly doc: string, message: string) {
    super(message);
    this.name = 'DocUnreadableError';
  }
}

export type DeleteResult =
  | { ok: true; rev: number }
  | { ok: false; reason: 'conflict'; rev: number; body: Json | null; deleted: boolean }
  | { ok: false; reason: 'missing' };

export type Notice =
  | { kind: 'doc'; name: string; rev: number; deleted: boolean; by: string | null }
  | { kind: 'timelog'; boardId: string; month: string; by: string | null }
  | { kind: 'asset'; id: string; deleted: boolean; by: string | null };

export interface TimelogItem {
  month: string;
  entry: Json;
}

/** Why the transport could not do something. */
/**
 * Why the transport could not do something.
 *   refused      the server will never take this (too large): stop retrying it, say why
 *   certificate  the server's certificate is not the one paired with: stop, connect again
 */
export type SyncErrorKind = 'network' | 'auth' | 'protocol' | 'server' | 'refused' | 'certificate';

export class SyncError extends Error {
  constructor(readonly kind: SyncErrorKind, message: string) {
    super(message);
  }
}

/** Talks to the server. Desktop: Node https + ws with the pinned CA. Web: fetch + WebSocket. */
export interface SyncTransport {
  listDocs(): Promise<DocListing[]>;
  getDoc(name: string): Promise<RemoteDoc>;
  putDoc(name: string, baseRev: number, body: Json, opts?: PutOptions): Promise<PutResult>;
  deleteDoc(name: string, baseRev: number, opts?: DeleteOptions): Promise<DeleteResult>;
  appendTimelog(boardId: string, items: TimelogItem[]): Promise<void>;
  queryTimelog(boardId: string, fromMonth: string, toMonth: string): Promise<Record<string, Json[]>>;
  listTimelog(): Promise<Array<{ id: string; months: string[] }>>;
  listAssets(): Promise<Array<{ id: string; ext: string; size: number }>>;
  putAsset(id: string, ext: string, bytes: Uint8Array): Promise<void>;
  getAsset(id: string): Promise<{ ext: string; bytes: Uint8Array } | null>;
  /** Opens the live channel; reconnects by itself. Returns a function that closes it for good. */
  connect(handlers: ConnectHandlers): () => void;
  /** Sent as X-KRNL0-Connection on writes, so this client's own notices can be ignored. */
  setConnectionId(id: string | null): void;
}

export interface ConnectHandlers {
  /** `serverTime` is NaN when the transport could not learn it. */
  /** `features`: what the server offers beyond protocol 1 (krnl0-server S16: 'data' = it keeps health and coach documents). */
  onOpen(info: { connectionId: string; serverTime: number; receivedAt: number; features?: readonly string[] }): void;
  onNotice(n: Notice): void;
  onPong?(info: { serverTime: number; sentAt: number; receivedAt: number }): void;
  /** `retrying`: the transport tries again by itself. Otherwise sync must stop (auth, protocol). */
  onClose(info: { retrying: boolean; kind: SyncErrorKind; message: string }): void;
}

/** The device's own copy of everything (board.json files, or IndexedDB on the web). */
export interface SyncHost {
  /** Names of synced documents this device has: 'boards' and 'board:<id>'. */
  localDocs(): string[];
  /**
   * The full local body (with per-device keys), or null when this device has
   * none (no file). Throws DocUnreadableError when it has one but cannot read it.
   */
  read(name: string): Json | null;
  /** Apply a body from the server or a merge. Per-device keys are already restored. */
  write(name: string, body: Json): void;
  /** The server deleted it: keep a copy aside, never destroy (requirement F7). */
  remove(name: string): void;
  /** Bring a body to the shape this app version writes (board migrations). */
  normalize(name: string, body: Json): Json;
  /** The highest board schemaVersion this app understands. */
  readonly schemaVersion: number;
  /** True for an untouched new board/list: on a first sync the server's version is taken instead. */
  isPristine?(name: string): boolean;
  /**
   * Decision 71 F4: the body this device recovered the document to after it
   * was damaged (the base for merging with the server's copy), or null.
   */
  recovered?(name: string): Json | null;
  /** The recovered body was merged: forget it. */
  clearRecovered?(name: string): void;
  // Time log
  timelogBoards(): string[];
  /** Every local entry of a board (for the first upload). */
  timelogAll(boardId: string): Json[];
  /** Adds entries whose id is not yet in that month. */
  timelogMerge(boardId: string, month: string, entries: Json[]): void;
  monthOf(entry: Json): string;
  // Assets
  assets(): Array<{ id: string; ext: string }>;
  readAsset(id: string): { ext: string; bytes: Uint8Array } | null;
  writeAsset(id: string, ext: string, bytes: Uint8Array): void;
  /** Decision 77: health and the coach's log (absent: this device does not sync them). */
  data?: DataHost;
}

/**
 * Decision 77: the device's health and coach files as documents
 * (`shared/health/mirror.ts` names them and merges them). Writes from sync
 * are silent (no echo upload) and tell open windows the data changed.
 */
export interface DataHost {
  /** Names of the data documents this device has. */
  list(): string[];
  /** A cheap marker that changes when the local copy changes (size and time); null when there is none. */
  version(name: string): string | null;
  /** The local body; null when there is none. Throws DocUnreadableError when it cannot be read. */
  read(name: string): Json | null;
  write(name: string, body: Json): void;
  remove(name: string): void;
  /** The newest forget known on this device (ISO), or null. */
  forgottenAt(): string | null;
  /**
   * A forget on another device (F9): remove what this device holds from
   * before `at` (minutes before that moment, nights up to that day, and the
   * coach log's health words). Returns the documents removed whole.
   */
  dropBefore(at: string): string[];
  /** True while the local copy must not travel (demo data): sync leaves data documents alone. */
  paused?(): boolean;
  /** False for a document this device does not keep (the website keeps only recent days). Default: every one. */
  wants?(name: string): boolean;
}

/** What this device last agreed with the server about a data document: the revision and the local file's version then. */
export interface DataAgreed { rev: number; ver: string | null }

export interface DocBase {
  rev: number;
  /** The synced body (per-device keys removed), or null for a tombstone. */
  body: Json | null;
}

/** Remembers what the device last agreed with the server (survives restarts). */
export interface SyncStore {
  getBase(name: string): DocBase | null;
  setBase(name: string, base: DocBase | null): void;
  pendingTimelog(): Array<{ boardId: string; month: string; entry: Json }>;
  addPendingTimelog(items: Array<{ boardId: string; month: string; entry: Json }>): void;
  dropPendingTimelog(ids: Set<string>): void;
  flag(key: string): boolean;
  setFlag(key: string, on: boolean): void;
  /** When this device's values of a document were last changed (stamps.ts, Decision 53). */
  getStamps(name: string): Stamps | null;
  setStamps(name: string, stamps: Stamps | null): void;
  /** The last measured offset to the server's clock, for a start without the server. */
  clockOffset(): number | null;
  setClockOffset(ms: number): void;
  /** Decision 77: data documents (no base body is kept for them). */
  dataAgreed?(name: string): DataAgreed | null;
  setDataAgreed?(name: string, agreed: DataAgreed | null): void;
}

export type SyncState =
  | 'off'
  | 'connecting'
  | 'synced'
  | 'syncing'
  | 'offline'
  | 'paused'
  | 'update'
  | 'signed-out';

export interface SyncStatus {
  state: SyncState;
  /** Epoch ms of the last moment everything was in sync. */
  lastSyncedAt: number | null;
  /** Server clock minus this device's clock, in ms (null until measured). */
  clockOffsetMs: number | null;
  /** Documents this device will not upload because a newer KRNL0 wrote them. */
  readOnly: string[];
  message: string | null;
}
