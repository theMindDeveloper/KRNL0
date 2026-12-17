// The habit icon picker: what fits the habit's name, a field to find any other
// by what it is for ("teeth", "piano"), and the whole set in groups. It never
// scrolls: a group fills one fixed grid, so nothing jumps while you look.

import { useMemo, useRef, useState } from 'react';
import { HABIT_ICON_GROUPS, habitIconId, searchHabitIcons } from '../../../../shared/habitIcons';
import { HabitIcon, iconOfHabit } from './HabitIcon';
import './habitIconPicker.css';

const COLS = 9;
const ROWS = 5;
const CELLS = COLS * ROWS;
/** The sign of each group: one of its own icons. */
const GROUP_SIGN: Readonly<Record<string, string>> = { move: 'person-simple-run', body: 'heart-straight', food: 'fork-knife', mind: 'moon', learn: 'book-open', create: 'palette', home: 'house', people: 'users', outside: 'tree', fun: 'star' };

export function HabitIconPicker({ habit, onPick, onBack }: {
  habit: { name: string; icon?: string | undefined };
  /** '' : automatic again. */
  onPick: (icon: string) => void;
  onBack: () => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const own = habitIconId(habit.icon);
  const shown = habitIconId(iconOfHabit(habit));
  const fits = useMemo(() => searchHabitIcons(habit.name, COLS), [habit.name]);
  const [group, setGroup] = useState(() => HABIT_ICON_GROUPS.find((g) => shown !== null && shown in g.icons)?.id ?? HABIT_ICON_GROUPS[0]!.id);
  const found = query.trim() ? searchHabitIcons(query, CELLS) : null;
  const list = found ?? Object.keys(HABIT_ICON_GROUPS.find((g) => g.id === group)!.icons);
  const field = useRef<HTMLInputElement>(null);
  // On a touch screen the keyboard would cover the icons: it comes when the field is tapped.
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

  const key = (id: string, from: string): JSX.Element => (
    <button key={`${from}-${id}`} type="button" className="hip-key" data-icon={id} aria-label={`icon ${id.replace(/-/g, ' ')}`} title={id.replace(/-/g, ' ')} aria-pressed={id === shown} onClick={() => onPick(id)}>
      <HabitIcon icon={id} size={18} />
    </button>
  );

  return (
    <div className="hip" data-testid="habit-icon-picker">
      <div className="hip-top">
        <button type="button" className="hip-back" aria-label="Back to the menu" onClick={onBack}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <label className="hip-find">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
          <input
            ref={field} autoFocus={!touch} value={query} placeholder="Find an icon: teeth, piano, dog" aria-label="Find an icon" data-testid="habit-icon-search"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter' && found?.[0]) onPick(found[0]);
              if (e.key === 'Escape') { if (query) setQuery(''); else onBack(); }
            }}
          />
        </label>
      </div>
      {/* (Its room stays while you search: the panel never changes its height.) */}
      {!found && fits.length > 0 && (
        <>
          <div className="hip-word">Fits “{habit.name}”</div>
          <div className="hip-grid hip-grid--one" data-testid="habit-icon-fits">{fits.map((id) => key(id, 'fits'))}</div>
        </>
      )}
      <div className="hip-groups" role="tablist" aria-label="Icon groups" data-off={found ? 'true' : undefined}>
        {HABIT_ICON_GROUPS.map((g) => (
          <button key={g.id} type="button" role="tab" className="hip-group" aria-selected={!found && g.id === group} aria-label={g.label} title={g.label} onClick={() => { setQuery(''); setGroup(g.id); }}>
            <HabitIcon icon={GROUP_SIGN[g.id]} size={16} />
          </button>
        ))}
      </div>
      <div className="hip-word">{found ? (found.length > 0 ? 'Found' : `Nothing for “${query.trim()}”. Try a simpler word`) : HABIT_ICON_GROUPS.find((g) => g.id === group)!.label}</div>
      <div className="hip-grid" data-icon-grid data-tall={found && fits.length > 0 ? 'true' : undefined}>{list.slice(0, CELLS).map((id) => key(id, 'list'))}</div>
      {own !== null && <button type="button" className="hip-auto" data-icon="" onClick={() => onPick('')}>Automatic, from its name</button>}
    </div>
  );
}
