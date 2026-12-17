// The habit icon panel. Left: what there is, in words. Right: the icons, big
// enough to tell apart. It opens on what suits the habit; a field finds any
// other by what it is for ("teeth", "piano"). One fixed size, no scrolling.

import { useMemo, useState } from 'react';
import { HABIT_ICON_GROUPS, habitIconId, searchHabitIcons } from '../../../../shared/habitIcons';
import { HabitIcon, iconOfHabit } from './HabitIcon';
import './habitIconPicker.css';

/** What the panel holds at once (7 x 7, on a phone 6 x 8). */
const MOST = 48;
/** For a habit whose name tells us nothing: what people track most. */
const COMMON = ['drop', 'barbell', 'person-simple-run', 'book-open', 'flower-lotus', 'bed', 'tooth', 'pill', 'person-simple-walk', 'notebook', 'bowl-food', 'alarm', 'device-mobile-slash', 'broom', 'graduation-cap', 'translate', 'music-notes', 'hands-praying', 'phone-call', 'piggy-bank', 'plant', 'dog', 'person-simple-tai-chi', 'shower', 'code', 'pencil', 'coffee', 'star'];
/** Icons shown for the habit itself: the ones its name asks for, then their neighbours. */
function suitsOf(name: string): string[] {
  const fits = searchHabitIcons(name, 14);
  const near = fits[0] ? Object.keys(HABIT_ICON_GROUPS.find((g) => fits[0]! in g.icons)?.icons ?? {}) : COMMON;
  return [...new Set([...fits, ...near])].slice(0, 28);
}

export function HabitIconPicker({ habit, onPick, onBack }: {
  habit: { name: string; icon?: string | undefined };
  /** '' : automatic again. */
  onPick: (icon: string) => void;
  onBack: () => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('suits');
  const shown = habitIconId(iconOfHabit(habit, 0));
  const suits = useMemo(() => suitsOf(habit.name), [habit.name]);
  const typed = query.trim();
  const list = typed ? searchHabitIcons(typed, MOST) : group === 'suits' ? suits : Object.keys(HABIT_ICON_GROUPS.find((g) => g.id === group)!.icons);
  // On a touch screen the keyboard would cover the icons: it comes when the field is tapped.
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

  return (
    <div className="hip" data-testid="habit-icon-picker">
      <div className="hip-top">
        <span className="hip-now" aria-hidden><HabitIcon icon={shown ?? undefined} size={20} /></span>
        <label className="hip-find">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
          <input
            autoFocus={!touch} value={query} placeholder={`Icon for ${habit.name}`} aria-label="Search icons" data-testid="habit-icon-search"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter' && typed && list[0]) onPick(list[0]);
              if (e.key === 'Escape') { if (query) setQuery(''); else onBack(); }
            }}
          />
        </label>
        {habit.icon && <button type="button" className="hip-auto" data-icon="" title="Let the habit's name choose its icon" onClick={() => onPick('')}>Reset</button>}
      </div>
      <div className="hip-body">
        <div className="hip-groups" role="tablist" aria-label="Icon groups" aria-orientation="vertical">
          {[{ id: 'suits', label: 'Suggested' }, ...HABIT_ICON_GROUPS].map((g) => (
            <button key={g.id} type="button" role="tab" className="hip-group" aria-selected={!typed && g.id === group} onClick={() => { setQuery(''); setGroup(g.id); }}>{g.label}</button>
          ))}
        </div>
        {list.length > 0 ? (
          <div className="hip-grid" data-icon-grid>
            {list.slice(0, MOST).map((id) => (
              <button key={id} type="button" className="hip-key" data-icon={id} aria-label={`icon ${id.replace(/-/g, ' ')}`} title={id.replace(/-/g, ' ')} aria-pressed={id === shown} onClick={() => onPick(id)}>
                <HabitIcon icon={id} size={22} />
              </button>
            ))}
          </div>
        ) : <p className="hip-none">No icon for “{typed}”. Try a simpler word, like “music” or “food”.</p>}
      </div>
    </div>
  );
}
