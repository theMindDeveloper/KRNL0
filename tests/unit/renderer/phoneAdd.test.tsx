// @vitest-environment jsdom
/** phone-web F3b — on a phone the add rows of Todo and Habits wait behind a green
 *  + button; it opens the row as a sheet with the field focused, and the + comes
 *  back after an add, on Esc, or when the empty field is left. The desktop and
 *  the iPad keep the row (no PhoneAddContext). */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { PhoneAddContext } from '../../../src/renderer/components/ui/PhoneAdd';
import { TodoNode } from '../../../src/renderer/components/nodes/TodoNode';
import { defaultTodoConfig, defaultTodoState } from '../../../src/renderer/components/nodes/TodoNode/types';
import { HabitNode } from '../../../src/renderer/components/nodes/HabitNode';
import { defaultHabitState } from '../../../src/renderer/components/nodes/HabitNode/types';
import type { Node } from '../../../src/shared/types/node';
import type { HabitState, HabitConfig } from '../../../src/renderer/components/nodes/HabitNode/types';

afterEach(cleanup);

function todo(phone: boolean, onCommand = vi.fn()) {
  render(
    <PhoneAddContext.Provider value={phone}>
      <TodoNode node={{ id: 'todo-1', kind: 'todo', position: { x: 0, y: 0 }, isMother: true, state: defaultTodoState(), config: defaultTodoConfig() }} selected={false} onCommand={onCommand} onSelect={vi.fn()} />
    </PhoneAddContext.Provider>,
  );
  return onCommand;
}
const habitNode = { id: 'mother-habit', kind: 'habit', isMother: true, position: { x: 0, y: 0 }, state: defaultHabitState(), config: {} } as unknown as Node<HabitState, HabitConfig>;
function habit(phone: boolean, onCommand = vi.fn()) {
  render(<PhoneAddContext.Provider value={phone}><HabitNode node={habitNode} selected={false} onCommand={onCommand} onSelect={() => undefined} /></PhoneAddContext.Provider>);
  return onCommand;
}

describe('phone add button (phone-web F3b)', () => {
  it('Todo on a phone: a + in place of the "add a plan" row; it opens the field, focused, as a sheet', () => {
    todo(true);
    expect(screen.queryByTestId('add-task-placeholder')).toBeNull();
    fireEvent.click(screen.getByTestId('phone-add-plan'));
    const input = screen.getByPlaceholderText(/Add a plan/);
    expect(document.activeElement).toBe(input);
    expect(input.closest('.kw-foot')?.classList.contains('kw-foot--sheet')).toBe(true);
    expect(screen.queryByTestId('phone-add-plan')).toBeNull();
  });

  it('Todo on a phone: after an add the + comes back', () => {
    const onCommand = todo(true);
    fireEvent.click(screen.getByTestId('phone-add-plan'));
    const input = screen.getByPlaceholderText(/Add a plan/);
    fireEvent.change(input, { target: { value: 'Buy milk' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommand).toHaveBeenCalledWith('todo.add', { text: 'Buy milk' });
    expect(screen.getByTestId('phone-add-plan')).toBeTruthy();
  });

  it('Todo on a phone: Esc puts the + back without adding', () => {
    const onCommand = todo(true);
    fireEvent.click(screen.getByTestId('phone-add-plan'));
    fireEvent.keyDown(screen.getByPlaceholderText(/Add a plan/), { key: 'Escape' });
    expect(screen.getByTestId('phone-add-plan')).toBeTruthy();
    expect(onCommand).not.toHaveBeenCalled();
  });

  it('Todo on the desktop and iPad: the row stays, no + button', () => {
    todo(false);
    expect(screen.getByTestId('add-task-placeholder')).toBeTruthy();
    expect(screen.queryByTestId('phone-add-plan')).toBeNull();
  });

  it('Habits on a phone: a + opens the field; an add, or leaving it empty, puts the + back', () => {
    const onCommand = habit(true);
    expect(screen.queryByPlaceholderText('add a habit')).toBeNull();
    fireEvent.click(screen.getByTestId('phone-add-habit'));
    const input = screen.getByPlaceholderText('add a habit') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'Stretch' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommand).toHaveBeenCalledWith('habit.add', { name: 'Stretch', schedule: { kind: 'daily' } });
    expect(screen.getByTestId('phone-add-habit')).toBeTruthy();
    fireEvent.click(screen.getByTestId('phone-add-habit'));
    fireEvent.blur(screen.getByPlaceholderText('add a habit'));
    expect(screen.getByTestId('phone-add-habit')).toBeTruthy();
  });

  it('Habits on the desktop: the field is always there', () => {
    habit(false);
    expect(screen.getByPlaceholderText('add a habit')).toBeTruthy();
    expect(screen.queryByTestId('phone-add-habit')).toBeNull();
  });
});
