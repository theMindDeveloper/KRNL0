// Service keys for the KRNL0 server's Views API (Decision 69): what Settings ›
// Connected services and `krnl service-key` see. The desktop asks the server
// with its device token (main), the website with its session (web bridge);
// both hand the renderer these shapes, read here so neither side trusts raw
// JSON.

import { VIEW_NAMES, type ViewName } from '../views/build';

export interface ServiceKeyInfo {
  id: string;
  name: string;
  views: ViewName[];
  /** Board ids it may read; empty = the first board. */
  boards: string[];
  createdAt: number;
  lastUsedAt: number | null;
}

export interface ServiceBoard { id: string; name: string }

/** The server's side of Connected services. */
export type ServiceKeysState =
  | { kind: 'not-connected' }
  /** The server is too old for the Views API, or it is switched off there. */
  | { kind: 'off'; origin: string }
  | { kind: 'unreachable'; origin: string; message: string }
  | { kind: 'on'; origin: string; keys: ServiceKeyInfo[]; boards: ServiceBoard[] };

export type AddServiceKeyResult =
  | { ok: true; key: string; info: ServiceKeyInfo; origin: string }
  | { ok: false; message: string };

export interface RemoveServiceKeyResult { ok: boolean; message: string | null }

const isView = (v: unknown): v is ViewName => typeof v === 'string' && (VIEW_NAMES as readonly string[]).includes(v);

export function readServiceKey(raw: unknown): ServiceKeyInfo | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string') return null;
  const views = Array.isArray(r.views) ? r.views.filter(isView) : [];
  if (views.length === 0) return null;
  return {
    id: r.id,
    name: r.name,
    views,
    boards: Array.isArray(r.boards) ? r.boards.filter((b): b is string => typeof b === 'string') : [],
    createdAt: typeof r.createdAt === 'number' ? r.createdAt : 0,
    lastUsedAt: typeof r.lastUsedAt === 'number' ? r.lastUsedAt : null,
  };
}

export function readServiceBoards(raw: unknown): ServiceBoard[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((b) => {
    const r = (b ?? {}) as Record<string, unknown>;
    return typeof r.id === 'string' && typeof r.name === 'string' ? [{ id: r.id, name: r.name }] : [];
  });
}

/** The answer of GET /api/v1/service-keys as a state. */
export function serviceKeysFrom(origin: string, status: number, body: Record<string, unknown>): ServiceKeysState {
  if (status === 404) return { kind: 'off', origin };
  if (status !== 200) {
    const err = body.error as { message?: unknown } | undefined;
    return { kind: 'unreachable', origin, message: typeof err?.message === 'string' ? err.message : `The server answered ${status}.` };
  }
  const keys = Array.isArray(body.keys) ? body.keys.map(readServiceKey).filter((k): k is ServiceKeyInfo => k !== null) : [];
  return { kind: 'on', origin, keys, boards: readServiceBoards(body.boards) };
}

/** The answer of POST /api/v1/service-keys as a result. */
export function addedKeyFrom(origin: string, status: number, body: Record<string, unknown>): AddServiceKeyResult {
  const info = readServiceKey(body);
  if (status === 201 && info && typeof body.key === 'string') return { ok: true, key: body.key, info, origin };
  if (status === 404) return { ok: false, message: 'Sharing views is off on your server. Turn it on there: krnl0 config set viewsApi on, then restart it.' };
  const err = body.error as { message?: unknown } | undefined;
  return { ok: false, message: typeof err?.message === 'string' ? err.message : `The server answered ${status}.` };
}

export function readServiceKeysState(raw: unknown): ServiceKeysState {
  const r = (raw ?? {}) as Record<string, unknown>;
  const origin = typeof r.origin === 'string' ? r.origin : '';
  if (r.kind === 'off') return { kind: 'off', origin };
  if (r.kind === 'unreachable') return { kind: 'unreachable', origin, message: typeof r.message === 'string' ? r.message : '' };
  if (r.kind === 'on') {
    const keys = Array.isArray(r.keys) ? r.keys.map(readServiceKey).filter((k): k is ServiceKeyInfo => k !== null) : [];
    return { kind: 'on', origin, keys, boards: readServiceBoards(r.boards) };
  }
  return { kind: 'not-connected' };
}

/** The address a service fetches a view from. */
export const viewAddress = (origin: string, view: ViewName): string => `${origin.replace(/\/+$/, '')}/api/v1/views/${view}`;
