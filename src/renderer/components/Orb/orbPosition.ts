// Where the assistant orb sits, and where its panel opens (Decision 82).
//
// The orb has one home: low on the left, just right of the canvas zoom
// controls, level with their minus button (owner, 2026-12-13: "next to the
// plus/minus zoom buttons, on the minus sign level"). Home is the same screen
// spot in Free and every Station layout and is never stored: it is worked out
// from the window's size every time, so a resize, a hidden or minimised
// window, or a layout switch can never move it.
//
// Only the user moves it. A drag stores the new spot as offsets from the
// window corner it is nearest to, so it stays in that corner through resizes.
// Dropping it back near home clears the spot. Nothing else writes the spot.
//
// Older versions saved a position on every resize (and parked the orb in the
// Station's top bar), so a saved v1-v4 position may be one the app chose: they
// are dropped, and everyone starts at home once.

export interface OrbPos { x: number; y: number }
export interface WinSize { w: number; h: number }

/** The orb button's box (the cube mark is drawn inside it). */
export const ORB_SIZE = 44;
const MARGIN = 12;
/** The top bar (the window's drag strip): the orb never goes up there. */
const TOP_CLEAR = 44 + MARGIN;
/** Home: just right of the Free canvas's zoom controls (their box ends 55 px in) ... */
const HOME_LEFT = 60;
/** ... centred on their minus button, whose middle sits 97 px above the window's bottom edge. */
const HOME_CENTRE_FROM_BOTTOM = 97;
/** A drop this close to home counts as home. */
const SNAP = 40;
/** Below this the window is hidden or minimised: its size says nothing. */
const MIN_REAL = 200;

export const PLACE_KEY = 'krnl0-orb-place-v5';
export const LEGACY_KEYS = ['krnl0-orb-pos', 'krnl0-orb-pos-v2', 'krnl0-orb-pos-v3', 'krnl0-orb-pos-v4'];

/** The user's own spot, measured from the window corner it is nearest to. */
export interface UserPlace { h: 'left' | 'right'; dx: number; v: 'top' | 'bottom'; dy: number }
/** null = home (the bottom-left corner). */
export type OrbPlace = UserPlace | null;

/** A window size worth placing against (not a hidden or minimised one). */
export function isRealSize(win: WinSize): boolean {
  return win.w >= MIN_REAL && win.h >= MIN_REAL;
}

export function clampPos(p: OrbPos, win: WinSize): OrbPos {
  return {
    x: Math.max(MARGIN, Math.min(win.w - ORB_SIZE - MARGIN, p.x)),
    y: Math.max(TOP_CLEAR, Math.min(win.h - ORB_SIZE - MARGIN, p.y)),
  };
}

/** Home for this window size. `statusTop` (the status bar's top edge, when it is measured) keeps it clear of a taller bar. */
export function homePos(win: WinSize, statusTop?: number): OrbPos {
  let y = win.h - HOME_CENTRE_FROM_BOTTOM - ORB_SIZE / 2;
  if (statusTop !== undefined && statusTop > TOP_CLEAR && statusTop < win.h) y = Math.min(y, statusTop - ORB_SIZE - 8);
  return clampPos({ x: HOME_LEFT, y }, win);
}

/** Where the orb is drawn for a place in a window of this size. */
export function placeToPos(place: OrbPlace, win: WinSize, statusTop?: number): OrbPos {
  if (!place) return homePos(win, statusTop);
  const x = place.h === 'left' ? place.dx : win.w - ORB_SIZE - place.dx;
  const y = place.v === 'top' ? place.dy : win.h - ORB_SIZE - place.dy;
  return clampPos({ x, y }, win);
}

/** The place a drag ends at: home when it is dropped near home, else offsets from its nearest corner. */
export function posToPlace(p: OrbPos, win: WinSize, statusTop?: number): OrbPlace {
  const home = homePos(win, statusTop);
  if (Math.abs(p.x - home.x) <= SNAP && Math.abs(p.y - home.y) <= SNAP) return null;
  const right = win.w - ORB_SIZE - p.x;
  const bottom = win.h - ORB_SIZE - p.y;
  return {
    h: right < p.x ? 'right' : 'left', dx: Math.round(Math.max(0, right < p.x ? right : p.x)),
    v: bottom < p.y ? 'bottom' : 'top', dy: Math.round(Math.max(0, bottom < p.y ? bottom : p.y)),
  };
}

function isUserPlace(v: unknown): v is UserPlace {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (o.h === 'left' || o.h === 'right') && (o.v === 'top' || o.v === 'bottom')
    && typeof o.dx === 'number' && Number.isFinite(o.dx) && typeof o.dy === 'number' && Number.isFinite(o.dy);
}

/** The stored place (home when none). Drops the old position keys for good. */
export function loadPlace(store: Pick<Storage, 'getItem' | 'removeItem'>): OrbPlace {
  try {
    for (const k of LEGACY_KEYS) if (store.getItem(k) !== null) store.removeItem(k);
    const raw = store.getItem(PLACE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isUserPlace(parsed) ? parsed : null;
  } catch { return null; }
}

/** Only a drag calls this. */
export function savePlace(store: Pick<Storage, 'setItem' | 'removeItem'>, place: OrbPlace): void {
  try {
    if (place) store.setItem(PLACE_KEY, JSON.stringify(place));
    else store.removeItem(PLACE_KEY);
  } catch { /* no storage */ }
}

// ── The panel ────────────────────────────────────────────────────────────────
// One quiet card that opens from the orb: over it (under it, when the orb was
// dragged up high), on the side with room, sized to fit the window.

/** The gap between the orb and the card. */
export const PANEL_GAP = 8;
const PANEL_MAX_W = 340;
const PANEL_MIN_W = 220;
const PANEL_MAX_H = 460;
const STATUS_CLEAR = 28 + MARGIN;

export interface PanelLayout {
  /** Which way the card runs from the orb. */
  side: 'right' | 'left';
  /** The card stands over the orb (false: hangs under it). */
  up: boolean;
  /** The card's left edge and width, relative to the orb box. */
  left: number;
  width: number;
  /** The card's tallest size here. */
  maxH: number;
}

export function panelLayout(at: OrbPos, win: WinSize): PanelLayout {
  const roomRight = win.w - MARGIN - at.x;
  const roomLeft = at.x + ORB_SIZE - MARGIN;
  const side: 'right' | 'left' = roomRight >= Math.min(PANEL_MAX_W, roomLeft) ? 'right' : 'left';
  const width = Math.max(PANEL_MIN_W, Math.min(PANEL_MAX_W, side === 'right' ? roomRight : roomLeft));
  const left = side === 'right' ? 0 : ORB_SIZE - width;
  const roomUp = at.y - PANEL_GAP - TOP_CLEAR;
  const roomDown = win.h - (at.y + ORB_SIZE + PANEL_GAP) - STATUS_CLEAR;
  const up = roomUp >= Math.min(300, roomDown);
  return { side, up, left, width, maxH: Math.max(140, Math.min(PANEL_MAX_H, up ? roomUp : roomDown)) };
}
