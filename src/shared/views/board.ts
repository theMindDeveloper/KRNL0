// A board as the server stores it (a synced `board:<id>` document) turned into
// the shape the engine reads. Older KRNL0 versions upload older boards, so the
// same migrations the app runs on open run here first.

import type { Board } from '../types';
import { migrateBoard } from '../boardMigrate';

/** The board ready to draw, or null when the body is not a board. */
export function boardFromDoc(body: unknown): Board | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  if (!Array.isArray((body as { nodes?: unknown }).nodes)) return null;
  try {
    const migrated = migrateBoard(structuredClone(body)) as Board | null;
    return migrated && Array.isArray(migrated.nodes) ? migrated : null;
  } catch {
    return null;
  }
}
