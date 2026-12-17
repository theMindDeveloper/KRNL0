// Habit icons: one line set (Phosphor, bold) in currentColor, so they follow
// the theme like the rest of the app's icons. No emoji: they render in the OS
// emoji font and ignore the palette. What there is, with the words to find it
// by, is in shared/habitIcons.ts.
//
// A habit stores an icon's name ("barbell"). One without an icon gets the one
// its name suggests. Old names and glyphs map to the matching icon; any other
// text (set from the CLI) still shows as text.

import { HABIT_ICON_PATHS } from './habitIconPaths';
import { guessHabitIcon, habitIconId } from '../../../../shared/habitIcons';

/** For a habit whose name says nothing to us: one of these, the same one every time for its place. */
const PLAIN = ['star', 'target', 'flag', 'lightning', 'leaf', 'heart', 'sun'] as const;
const guessed = new Map<string, string | null>();

/** The icon a habit shows: its own, else the one its name suggests, else (with `place`) a plain one. */
export function iconOfHabit(habit: { name: string; icon?: string | undefined }, place?: number): string | undefined {
  if (habit.icon) return habit.icon;
  if (!guessed.has(habit.name)) guessed.set(habit.name, guessHabitIcon(habit.name));
  return guessed.get(habit.name) ?? (place === undefined ? undefined : PLAIN[place % PLAIN.length]);
}

/** A habit's icon at `size` px; falls back to `fallback` text when unset. */
export function HabitIcon({ icon, size = 14, fallback }: { icon: string | undefined; size?: number; fallback?: string }) {
  const id = habitIconId(icon);
  if (id) {
    return (
      <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden data-habit-icon={id} style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}>
        <path d={HABIT_ICON_PATHS[id]} />
      </svg>
    );
  }
  return <>{icon ?? fallback ?? ''}</>;
}
