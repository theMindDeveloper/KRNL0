// The startup splash (launch-experience.md F1–F3, Decision 38). Pure: shared
// by the main process (which owns the splash window and its state), the
// splash page and tests.

/** What the splash shows: the current loading step and how far along it is. */
export interface SplashState {
  /** One line, the step that is running now ("Reading board.json…"). */
  step: string;
  /** 0–1. Never goes back. */
  progress: number;
}

export const SPLASH_START: SplashState = { step: 'Starting…', progress: 0.04 };

/**
 * The next state after a step report. Steps arrive from two processes and
 * may cross, so progress only ever moves forward, and a step that reports
 * less progress than is already shown does not replace the line either.
 */
export function advanceSplash(prev: SplashState, next: { step?: string | undefined; progress?: number | undefined }): SplashState {
  const raw = typeof next.progress === 'number' && Number.isFinite(next.progress) ? next.progress : prev.progress;
  const progress = Math.max(prev.progress, Math.min(1, Math.max(0, raw)));
  const behind = typeof next.progress === 'number' && next.progress < prev.progress;
  const step = typeof next.step === 'string' && next.step.trim() && !behind ? next.step.trim().slice(0, 80) : prev.step;
  return { step, progress };
}

/** One piece of art for the splash, shown from release `since` (major.minor) on. */
export interface SplashArtEntry<T = string> {
  since: string;
  art: T;
}

function minorParts(version: string): [number, number] | null {
  const m = /^v?(\d+)\.(\d+)/.exec(version.trim());
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * The art for a version: the entry with the highest `since` at or below the
 * version's major.minor. A version older than every entry (or not a version)
 * gets the newest art, so the splash is never empty.
 */
export function pickSplashArt<T>(version: string, table: ReadonlyArray<SplashArtEntry<T>>): SplashArtEntry<T> | null {
  if (table.length === 0) return null;
  const key = (e: SplashArtEntry<T>): number => {
    const p = minorParts(e.since);
    return p ? p[0] * 10_000 + p[1] : -1;
  };
  const sorted = [...table].sort((a, b) => key(b) - key(a));
  const v = minorParts(version);
  if (!v) return sorted[0] ?? null;
  const at = v[0] * 10_000 + v[1];
  return sorted.find((e) => key(e) >= 0 && key(e) <= at) ?? sorted[0] ?? null;
}
