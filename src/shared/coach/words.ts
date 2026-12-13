// The coach's words (study-coach F23, R §5.1): plain sentences, and a list of
// what it may never say, checked by a test over every template. Pure.

/** Never in a suggestion's text or why (R §5.1, §5.2). */
export const NEVER_WORDS: ReadonlyArray<{ re: RegExp; why: string }> = [
  { re: /\b(burn-?out|depress\w*|anxi\w*|insomnia|apnoea|apnea|arrhythmia|overtrain\w*|adhd|illness|sick)\b/i, why: 'a condition' },
  { re: /\bstress(ed|ful)?\b/i, why: '"stress" as something measured' },
  { re: /\b(bpm|ms|hrv|rmssd|resting heart|spo2|heart rate)\b/i, why: 'a body number' },
  { re: /\b(rem|deep sleep|light sleep|sleep stage\w*|restless|sleep score)\b/i, why: 'sleep stages or scores' },
  { re: /\b(strained|you are tired|you're tired|you will do worse|you will perform worse|you are getting tired|you are worrying|ruminat\w*)\b/i, why: 'a prediction or verdict about the person' },
  { re: /\bbecause you (drank|are getting sick|were ill)\b/i, why: 'a cause' },
  { re: /\b(caffeine|coffee dose|melatonin|supplement\w*|medication|see a (doctor|cardiologist))\b/i, why: 'treatment or substance advice' },
  { re: /\b(broke your streak|you failed|failure)\b/i, why: 'guilt or streak pressure' },
  { re: /\bslept (badly|poorly)\b/i, why: 'a verdict on the night' },
  { re: /\b(than most people|than other people|normal range)\b/i, why: 'comparison with other people' },
];

export function neverWordsIn(text: string): string[] {
  return NEVER_WORDS.filter((w) => w.re.test(text)).map((w) => w.why);
}

/** "1 h 45", "50 min", "6 h". */
export function hm(min: number): string {
  const m = Math.round(min);
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`) : `${r} min`;
}

export const hhmm = (minuteOfDay: number): string => {
  const m = ((Math.round(minuteOfDay) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** "8 in 10" from a share. */
export const inTen = (share: number): string => `${Math.round(share * 10)} in 10`;

/** "about a third", "about half" for a ratio over 1. */
export function aboutMore(ratio: number): string {
  const extra = ratio - 1;
  if (extra >= 0.9) return 'about twice as long as';
  if (extra >= 0.45) return 'about half again as long as';
  if (extra >= 0.28) return 'about a third longer than';
  return 'about a quarter longer than';
}
