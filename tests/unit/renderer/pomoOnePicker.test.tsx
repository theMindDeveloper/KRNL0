// pomo-node F25: a session asks what the time is for with the stopwatch's picker.
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PomoNode } from '../../../src/renderer/components/nodes/PomoNode';
import { defaultPomoConfig, defaultPomoState } from '../../../src/renderer/components/nodes/PomoNode/types';
import { useBoardStore } from '../../../src/renderer/store/boardStore';

afterEach(() => { cleanup(); useBoardStore.setState({ board: null }); });

describe('what the time is for', () => {
  it.each(['pomodoro', 'observe'] as const)('%s: a name that is no task can be typed and is sent as a name', (mode) => {
    const node = { id: 'pomo', kind: 'pomo', position: { x: 0, y: 0 }, state: defaultPomoState(), config: { ...defaultPomoConfig(), mode }, isMother: false };
    useBoardStore.setState({ board: { version: 1, nodes: [node], edges: [] } as never });
    const onCommand = vi.fn();
    render(<PomoNode node={node as never} selected={false} onCommand={onCommand} onSelect={() => {}} />);
    fireEvent.click(screen.getByTestId('pomo-now-pick'));
    fireEvent.change(screen.getByTestId('pomo-now-type'), { target: { value: 'Guitar practice' } });
    fireEvent.click(screen.getByTestId('pomo-now-new'));
    expect(onCommand).toHaveBeenCalledWith('pomo.setLiveLabel', expect.objectContaining({ label: 'Guitar practice' }));
  });
});
