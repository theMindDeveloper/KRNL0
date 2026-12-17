// What of a night fits where (health-biometrics F88/F89): how deep its stages
// reach in and which of its words show. `long` is the night along the hours,
// `thick` the day across them, in px. Pure. One answer per direction: down a
// column the words stand beside the stages, along a row they stand over them.

export interface SleepFit {
  /** How far the stages reach into the day (0: none drawn). */
  band: number;
  /** The same for the stages shown while you point at a night. */
  peekBand: number;
  /** The room beside the stages the words may use. */
  room: number;
  /** The stages' names and times. */
  withKey: boolean;
  /** The moon (and what stands with it). */
  named: boolean;
  /** The word "Sleep". */
  roomy: boolean;
  /** How long, beside the word, or under it. */
  lenBeside: boolean;
  lenUnder: boolean;
  /** When it began and ended. */
  withTimes: boolean;
  /** A tall night says when you got up where you got up. */
  upBelow: boolean;
}

interface Night { long: number; thick: number; graph: boolean; main: boolean; nap: boolean }

export function sleepFitColumns({ long, thick, rowHeight, graph, main, nap, ends, rail }: Night & { rowHeight: number; ends: boolean; rail: number }): SleepFit {
  // The graph takes about half the day's width; the words get what they need
  // beside it (never under it), and where they do not fit they step down. In
  // short hours it is slimmer: wide and low, its stages would be stripes.
  const withKey = graph && main && long >= 128 && thick >= 190;
  const band = !graph ? 0 : Math.round(Math.min(Math.max(26, 2.6 * rowHeight), withKey ? Math.min(260, Math.max(thick * 0.36, Math.min(thick * 0.48, thick - 122))) : Math.max(12, thick * 0.44)));
  const room = thick - band;
  const lenBeside = room >= 96;
  return {
    band,
    peekBand: Math.round(Math.max(12, Math.min(thick * 0.46, Math.max(26, 2.6 * rowHeight)))),
    room,
    withKey,
    named: main && long >= 13,
    // The same on every day of the week, with a track of recorded time or without.
    roomy: room - rail >= 50,
    lenBeside,
    lenUnder: !lenBeside && !nap && main && long >= 40 && room >= 30,
    withTimes: lenBeside && main && !nap && long >= 40,
    upBelow: withKey && long >= 200 && ends,
  };
}

/** A line of words (px), and two. */
const LINE = 18;

export function sleepFitRows({ long, thick, graph, main, nap, name }: Night & { name: string }): SleepFit {
  const withKey = graph && main && long >= 210 && thick >= 230;
  // A low wave along the bottom; the words keep two lines over it where they can.
  const reach = Math.round(Math.max(12, Math.min(withKey ? 220 : 120, thick * 0.46, Math.max(14, thick - 2 * LINE - 4))));
  const band = graph ? reach : 0;
  const over = thick - band;
  const named = main && long >= 18 && thick >= 13;
  const lenBeside = long >= 112;
  return {
    band,
    peekBand: reach,
    room: long,
    withKey,
    named,
    roomy: long >= 22 + name.length * 6.5,
    lenBeside,
    lenUnder: named && !lenBeside && !nap && long >= 40 && over >= 2 * LINE,
    withTimes: named && lenBeside && !nap && over >= 2 * LINE,
    upBelow: false,
  };
}
