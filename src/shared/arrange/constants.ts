// Every distance the engine uses, in one place (docs/06-requirements/canvas-arrange.md).
//
// They are chosen together: a bar of the smallest width holds a chain of three
// steps with room for the next one, or four steps, without growing.

import { CARD_SIZE } from '../spawnPlace';

export const CARD_W = CARD_SIZE.w;
export const CARD_H = CARD_SIZE.h;

/** Between a step and the next one: the room a wire needs to be seen. */
export const STEP_GAP = 80;
/** Between cards beside each other that no wire joins. */
export const CARD_GAP = 40;
/** Between steps at the same time (under each other), and between rows. */
export const ROW_GAP = 40;
/** This many steps at the same time stand under each other; more with the same job stand as a block of rows. */
export const FAN_MAX = 4;
/** Between a wired group and what stands beside it in the same row. */
export const GROUP_GAP = 80;

/** A frame's inside edges. Its name is drawn inside, at the top. */
export const FRAME_PAD = 24;
export const FRAME_HEAD = 48;

/** A topic's bar: never narrower, so the bars read as one list. */
export const BAR_MIN_W = 1240;
/** Left free at the right end of a bar: one more step with its wire. */
export const BAR_FREE = CARD_W + STEP_GAP;
/** Between bars (the same as between the windows). */
export const BAR_GAP = 20;
/** The height of a bar with one row of cards, also of an empty one. */
export const BAR_ROW_H = FRAME_HEAD + CARD_H + FRAME_PAD;

/** Under the windows. */
export const WINDOW_GAP = 60;
/** Nothing the engine places is closer to something else than this. */
export const CLEAR = 20;
/** Between a wire and a card it passes. */
export const WIRE_CLEAR = 14;
/** Habit cards under each other. */
export const HABIT_GAP = 20;

/** A note a plan puts in a bar. */
export const NOTE_W = 240;

/** New things are made this far away from everything, and then put in their place. */
export const FAR = 10_000_000;
