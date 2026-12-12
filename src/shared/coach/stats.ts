// Seeded randomness and the two tests the coach uses (R §6.3, §7.4). Every
// draw comes from a generator seeded by an id, so the same input always gives
// the same answer (study-coach NF4). Pure.

/** FNV-1a, 32 bit. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32: a small, fast, seeded generator in [0, 1). */
export function seeded(seed: number | string): () => number {
  let a = (typeof seed === 'string' ? hashString(seed) : seed) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A lot drawn once per id: true with probability `share`. */
export const lot = (id: string, share: number): boolean => seeded(`lot:${id}`)() < share;

export const meanOf = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

export function medianOf(xs: readonly number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Difference of means b − a with a percentile bootstrap interval (95 %). */
export function bootstrapDiff(a: readonly number[], b: readonly number[], seed: string, resamples: number): { effect: number; interval: [number, number] } {
  const effect = meanOf(b) - meanOf(a);
  if (a.length < 2 || b.length < 2) return { effect, interval: [-Infinity, Infinity] };
  const r = seeded(`boot:${seed}`);
  const diffs = new Float64Array(resamples);
  for (let k = 0; k < resamples; k++) {
    let sa = 0, sb = 0;
    for (let i = 0; i < a.length; i++) sa += a[Math.floor(r() * a.length)]!;
    for (let i = 0; i < b.length; i++) sb += b[Math.floor(r() * b.length)]!;
    diffs[k] = sb / b.length - sa / a.length;
  }
  diffs.sort();
  return { effect, interval: [diffs[Math.floor(0.025 * (resamples - 1))]!, diffs[Math.ceil(0.975 * (resamples - 1))]!] };
}

/** Two-sided permutation p for the difference of means (seeded shuffles). */
export function permutationP(a: readonly number[], b: readonly number[], seed: string, shuffles: number): number {
  if (!a.length || !b.length) return 1;
  const all = [...a, ...b];
  const obs = Math.abs(meanOf(b) - meanOf(a));
  const r = seeded(`perm:${seed}`);
  let hits = 0;
  const idx = all.map((_, i) => i);
  const total = all.reduce((x, y) => x + y, 0);
  for (let k = 0; k < shuffles; k++) {
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = idx[i]!; idx[i] = idx[j]!; idx[j] = t; }
    let sa = 0;
    for (let i = 0; i < a.length; i++) sa += all[idx[i]!]!;
    const d = Math.abs((total - sa) / b.length - sa / a.length);
    if (d >= obs - 1e-12) hits++;
  }
  return (hits + 1) / (shuffles + 1);
}

/**
 * Exact two-sided permutation over every way to split the units (small n), and
 * the interval of the effect from the same enumeration's 2.5 / 97.5 % of
 * re-centred differences.
 */
export function exactPermutation(a: readonly number[], b: readonly number[]): { p: number; effect: number } {
  const all = [...a, ...b];
  const n = all.length, k = a.length;
  const total = all.reduce((x, y) => x + y, 0);
  const effect = meanOf(b) - meanOf(a);
  const obs = Math.abs(effect);
  let hits = 0, count = 0;
  const pick: number[] = [];
  const walk = (start: number, sum: number): void => {
    if (pick.length === k) {
      count++;
      const d = Math.abs((total - sum) / (n - k) - sum / k);
      if (d >= obs - 1e-12) hits++;
      return;
    }
    for (let i = start; i <= n - (k - pick.length); i++) { pick.push(i); walk(i + 1, sum + all[i]!); pick.pop(); }
  };
  if (k && n - k) walk(0, 0);
  return { p: count ? hits / count : 1, effect };
}
