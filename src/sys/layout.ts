// What `krnl frame add --near` and `krnl frame fit` size a frame by. Where cards
// go, and how far apart, is the arrange engine's (src/shared/arrange/constants.ts).

/** Default padding around a frame's contents (per side). */
export const FRAME_PADDING = 40;

/** Minimum useful frame size — frames smaller than this read as accidents. */
export const FRAME_MIN_W = 320;
export const FRAME_MIN_H = 200;
