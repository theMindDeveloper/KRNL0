// The app's dropdown with a long list (owner, 2026-12-17: sixteen tasks squeezed into tiny rows).
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { AppSelect } from '../../../src/renderer/components/ui/AppSelect';

afterEach(cleanup);
const many = Array.from({ length: 16 }, (_, i) => ({ value: `t${i}`, label: i === 9 ? 'Physics' : `Task ${i}` }));

describe('AppSelect', () => {
  it('a long list keeps every row its height, and a few letters and Enter pick one', () => {
    const onChange = vi.fn();
    render(<AppSelect value="t0" options={many} onChange={onChange} testId="pick" ariaLabel="Task" />);
    fireEvent.click(screen.getByTestId('pick'));
    expect(screen.getAllByRole('option')).toHaveLength(16);
    expect(readFileSync('src/renderer/components/ui/appSelect.css', 'utf8')).toMatch(/\.asl-list > button \{ flex: none;[^}]*min-height: 34px/);
    const find = screen.getByTestId('pick-find');
    fireEvent.change(find, { target: { value: 'phy' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Physics']);
    fireEvent.keyDown(find, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('t9');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
  it('a short list has no find field', () => {
    render(<AppSelect value="t0" options={many.slice(0, 4)} onChange={() => {}} testId="pick" />);
    fireEvent.click(screen.getByTestId('pick'));
    expect(screen.queryByTestId('pick-find')).toBeNull();
  });
});
