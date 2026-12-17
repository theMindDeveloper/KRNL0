import { describe, it, expect } from 'vitest';
import { HABIT_ICON_GROUPS, HABIT_ICON_IDS, guessHabitIcon, habitIconId, searchHabitIcons } from '../../../src/shared/habitIcons';
import { HABIT_ICON_PATHS } from '../../../src/renderer/components/nodes/HabitNode/habitIconPaths';
import { iconOfHabit } from '../../../src/renderer/components/nodes/HabitNode/HabitIcon';

describe('habit icons are app drawings, not emoji', () => {
  it('every icon has a drawing and words, once, and a group fits the picker (9 x 5)', () => {
    expect(Object.keys(HABIT_ICON_PATHS).sort()).toEqual([...HABIT_ICON_IDS].sort());
    expect(HABIT_ICON_IDS.length).toBeGreaterThan(350);
    for (const g of HABIT_ICON_GROUPS) {
      expect(Object.keys(g.icons).length, g.id).toBeLessThanOrEqual(45);
      for (const [id, words] of Object.entries(g.icons)) expect(words.length, id).toBeGreaterThan(0);
    }
  });
  it('old names, glyphs and emoji map to an icon', () => {
    for (const old of ['pen', 'trend', 'target', 'code', 'meditate', 'run', 'book', 'water', 'sleep', 'food', 'brain', 'strength', 'coffee', 'goal', 'plant', 'music', 'clean', 'write', 'sun', 'moon', 'heart', 'walk', 'study', 'phone', '🧘', '🏃', '📖', '💧', '☀️', '🌙', '✎', '◆']) {
      expect(HABIT_ICON_PATHS[habitIconId(old) ?? ''], old).toBeTruthy();
    }
    expect(habitIconId('xyz')).toBeNull();
    expect(habitIconId(undefined)).toBeNull();
  });
});

describe('finding one', () => {
  it('by what it is for, also half typed', () => {
    expect(searchHabitIcons('teeth')[0]).toBe('tooth');
    expect(searchHabitIcons('pian')[0]).toBe('piano-keys');
    expect(searchHabitIcons('walk dog')[0]).toBe('dog');
    expect(searchHabitIcons('water')[0]).toBe('drop');
    // Not the "read" in "bread".
    expect(searchHabitIcons('read')).not.toContain('bread');
    expect(searchHabitIcons('qqq')).toEqual([]);
    expect(searchHabitIcons('  ')).toEqual([]);
  });
  it('a name suggests its own', () => {
    const says: Record<string, string> = { 'Morning run': 'person-simple-run', 'Read 20 pages': 'book-open', 'Drink water': 'drop', 'Brush teeth': 'tooth', Meditate: 'flower-lotus', 'Learn Spanish': 'translate', 'No phone after 10pm': 'device-mobile-slash', 'Walk the dog': 'dog', 'Wake up early': 'alarm' };
    for (const [name, id] of Object.entries(says)) expect(guessHabitIcon(name), name).toBe(id);
    expect(guessHabitIcon('Xyz')).toBeNull();
  });
  it('its own icon wins; one we cannot read gets a plain sign that stays', () => {
    expect(iconOfHabit({ name: 'Morning run', icon: 'star' })).toBe('star');
    expect(iconOfHabit({ name: 'Xyz' })).toBeUndefined();
    expect(iconOfHabit({ name: 'Xyz' }, 1)).toBe(iconOfHabit({ name: 'Xyz' }, 1));
  });
});
