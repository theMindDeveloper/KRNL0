// @vitest-environment jsdom
/** phone-web F3c — the phone's top: one system for every window. The name row
 *  says what you are looking at (a title and one line), and ends in the board
 *  and one gear; the gear opens the window's options or the app's Settings.
 *  Off the phone (no PhoneTopContext) every window keeps its own header. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { PhoneTopContext, type PhoneTop } from '../../../src/renderer/components/ui/PhoneTop';
import { TodoNode } from '../../../src/renderer/components/nodes/TodoNode';
import { defaultTodoConfig, defaultTodoState } from '../../../src/renderer/components/nodes/TodoNode/types';
import { todoAdd } from '../../../src/renderer/components/nodes/TodoNode/commands';
import { HabitNode } from '../../../src/renderer/components/nodes/HabitNode';
import { defaultHabitState } from '../../../src/renderer/components/nodes/HabitNode/types';
import { MonthView } from '../../../src/renderer/components/nodes/CalendarNode/MonthView';
import { CalPhoneContext } from '../../../src/renderer/components/nodes/CalendarNode/phoneTop';
import { defaultCalendarConfig, defaultCalendarState } from '../../../src/renderer/components/nodes/CalendarNode/types';
import type { Node } from '../../../src/shared/types/node';
import type { HabitState, HabitConfig } from '../../../src/renderer/components/nodes/HabitNode/types';

afterEach(cleanup);

const top = (openSettings = vi.fn()): PhoneTop => ({ board: <button type="button" data-testid="board-btn">Board</button>, openSettings });

function todo(phone: PhoneTop | null) {
  const state = todoAdd(todoAdd(defaultTodoState(), { text: 'One' }, { uuid: () => 'a', now: () => new Date().toISOString() }), { text: 'Two' }, { uuid: () => 'b', now: () => new Date().toISOString() });
  render(
    <PhoneTopContext.Provider value={phone}>
      <TodoNode node={{ id: 'todo-1', kind: 'todo', position: { x: 0, y: 0 }, isMother: true, state, config: defaultTodoConfig() }} selected={false} onCommand={vi.fn()} onSelect={vi.fn()} />
    </PhoneTopContext.Provider>,
  );
}
const habitNode = { id: 'mother-habit', kind: 'habit', isMother: true, position: { x: 0, y: 0 }, state: defaultHabitState(), config: {} } as unknown as Node<HabitState, HabitConfig>;
function habit(phone: PhoneTop | null) {
  render(<PhoneTopContext.Provider value={phone}><HabitNode node={habitNode} selected={false} onCommand={vi.fn()} onSelect={() => undefined} /></PhoneTopContext.Provider>);
}

describe('the phone top (phone-web F3c)', () => {
  it('Todos: the name row is the page title with what is open, then the board and the gear', () => {
    const openSettings = vi.fn();
    todo(top(openSettings));
    const title = document.querySelector('.kw-title--page')!;
    expect(title.querySelector('.kw-page-t')?.textContent).toBe('Todos');
    expect(title.querySelector('.kw-page-s')?.textContent).toBe('2 open');
    expect(screen.queryByTestId('todo-open-count')).toBeNull();
    expect(screen.getByTestId('board-btn')).toBeTruthy();
    // No options of its own: the gear opens Settings straight away.
    fireEvent.click(screen.getByTestId('m-settings'));
    expect(openSettings).toHaveBeenCalled();
  });

  it('Habits: the gear offers this window\'s options first, then Settings; the switch stays', () => {
    const openSettings = vi.fn();
    habit(top(openSettings));
    expect(document.querySelector('.kw-title--page .kw-page-s')?.textContent).toMatch(/done today$/);
    expect(screen.getByTestId('habit-view-switch')).toBeTruthy();
    expect(document.querySelector('[data-habit-gear]')).toBeNull();
    fireEvent.click(screen.getByTestId('m-settings'));
    expect(screen.getByTestId('m-window-options').textContent).toContain('Habits options');
    fireEvent.click(screen.getByTestId('m-app-settings'));
    expect(openSettings).toHaveBeenCalled();
  });

  it('Calendar: a view tells the top its title before the first paint, and its switch sits between the arrows', () => {
    const publish = vi.fn();
    const onCommand = vi.fn();
    const state = { ...defaultCalendarState(), anchorDate: '2020-03-15' };
    let atFirstPaint: unknown;
    const Probe = () => { React.useLayoutEffect(() => { atFirstPaint = publish.mock.calls.at(-1)?.[0]; }); return null; };
    render(
      <CalPhoneContext.Provider value={{ switcher: <span data-testid="cal-switch" />, publish }}>
        <MonthView state={state} config={defaultCalendarConfig()} onCommand={onCommand} />
        <Probe />
      </CalPhoneContext.Provider>,
    );
    expect(atFirstPaint).toMatchObject({ title: 'March 2020', away: true });
    expect(screen.getByTestId('cal-switch').closest('.kw-range')).toBeTruthy();
    expect(screen.queryByTestId('month-label')).toBeNull();
    (publish.mock.calls.at(-1)![0] as { toToday: () => void }).toToday();
    expect(onCommand).toHaveBeenCalledWith('calendar.setAnchor', expect.objectContaining({ date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }));
  });

  it('off the phone every window keeps its own header', () => {
    todo(null);
    expect(document.querySelector('.kw-title--page')).toBeNull();
    expect(screen.getByTestId('todo-open-count').textContent).toBe('2');
    expect(screen.queryByTestId('m-settings')).toBeNull();
    cleanup();
    habit(null);
    expect(document.querySelector('[data-habit-gear]')).toBeTruthy();
  });
});
