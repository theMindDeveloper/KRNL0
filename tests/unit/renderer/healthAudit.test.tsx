// @vitest-environment jsdom
/**
 * Window audit (2026-12-12), kept as tests (health-biometrics F17, F82, F83):
 * the live store on a reload, the web build's header, the assistant's cards.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { HealthNodeState } from '../../../src/renderer/components/nodes/HealthNode/types';

afterEach(() => { cleanup(); delete (window as { krnl?: unknown }).krnl; vi.resetModules(); });
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe(): void {} unobserve(): void {} disconnect(): void {} };

type Api = Record<string, unknown>;
function bridge(extra: Api = {}): { api: Api; sent: Array<[string, unknown]> } {
  const sent: Array<[string, unknown]> = [];
  const api: Api = {
    healthLive: async (op: string) => { sent.push(['healthLive', op]); return op === 'samples' ? [] : { on: false, device: null, status: 'off', bpm: null, at: null, testing: false, samples: 0, fake: false }; },
    healthLiveSession: (r: boolean) => { sent.push(['session', r]); },
    healthLiveReport: () => undefined,
    onHealthLive: () => () => undefined, onHealthLiveSample: () => () => undefined, onHealthLiveFound: () => () => undefined,
    ...extra,
  };
  return { api, sent };
}

describe('F83 the live store on a reload', () => {
  it('ends an open setup and says nothing about the timer until a board is loaded', async () => {
    const { api, sent } = bridge();
    (window as { krnl?: unknown }).krnl = api;
    const { useBoardStore } = await import('../../../src/renderer/store/boardStore');
    useBoardStore.setState({ board: null });
    const { installHealthLive } = await import('../../../src/renderer/store/healthLive');
    const off = installHealthLive();
    await act(async () => { await Promise.resolve(); });
    expect(sent).toContainEqual(['healthLive', 'endTest']);
    expect(sent.filter(([k]) => k === 'session')).toEqual([]);
    useBoardStore.setState({ board: { nodes: [], edges: [] } as never });
    expect(sent.filter(([k]) => k === 'session')).toEqual([['session', false]]);
    off();
  });
});

const node = { id: 'mother-health', kind: 'health', isMother: true, position: { x: 0, y: 0 }, state: { view: 'coach', rangeDays: 30, stage: 'lime' } as HealthNodeState, config: {} };

describe('F83 the web build', () => {
  it('shows no watch or device button that could do nothing', async () => {
    const { HealthWindow } = await import('../../../src/renderer/components/nodes/HealthNode/index');
    const { container } = render(<div style={{ width: 430, height: 474 }}><HealthWindow node={node as never} selected={false} onCommand={() => undefined} onSelect={() => undefined} /></div>);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(container.textContent).toMatch(/runs in the KRNL0 desktop app/);
    expect(container.querySelector('[data-testid="health-watch"]')).toBeNull();
    expect(container.querySelector('[data-testid="health-device"]')).toBeNull();
  });
});

describe('F17 F82 the assistant\'s cards', () => {
  async function open(extra: Api): Promise<{ container: HTMLElement; fire: Record<string, (v?: unknown) => void> }> {
    const fire: Record<string, (v?: unknown) => void> = {};
    const { api } = bridge({
      healthData: async () => null, coachGet: async () => null, healthTrigger: async () => undefined,
      onHealthChanged: () => () => undefined, healthSyncState: async () => null, onHealthSyncState: () => () => undefined,
      onHealthAssistantConsentRequested: (cb: () => void) => { fire['consent'] = cb; return () => undefined; },
      onHealthConfirmRequested: (cb: (r: unknown) => void) => { fire['confirm'] = cb; return () => undefined; },
      ...extra,
    });
    (window as { krnl?: unknown }).krnl = api;
    const { HealthWindow } = await import('../../../src/renderer/components/nodes/HealthNode/index');
    const { container } = render(<div style={{ width: 430, height: 474 }}><HealthWindow node={node as never} selected={false} onCommand={() => undefined} onSelect={() => undefined} /></div>);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    return { container, fire };
  }
  const button = (c: HTMLElement, text: string): HTMLButtonElement => [...c.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

  it('"Not now" only closes the consent card; "Don\'t allow" is the lasting no', async () => {
    const answers: boolean[] = [];
    const { container, fire } = await open({ healthAssistantConsent: async (a: boolean) => { answers.push(a); return true; } });
    await act(async () => { fire['consent']!(); });
    fireEvent.click(button(container, 'Not now'));
    expect(answers).toEqual([]);
    await act(async () => { fire['consent']!(); });
    await act(async () => { fireEvent.click(button(container, 'Don\'t allow')); });
    expect(answers).toEqual([false]);
  });

  it('the confirm card runs the assistant\'s request only on yes', async () => {
    const calls: Array<[string, boolean]> = [];
    const { container, fire } = await open({ healthConfirm: async (id: string, yes: boolean) => { calls.push([id, yes]); return { ok: true, message: '' }; } });
    await act(async () => { fire['confirm']!({ id: 'c1', what: 'delete your stored health data' }); });
    expect(container.textContent).toMatch(/The assistant asks to delete your stored health data/);
    await act(async () => { fireEvent.click(button(container, 'No')); });
    await act(async () => { fire['confirm']!({ id: 'c2', what: 'reset the coach' }); });
    await act(async () => { fireEvent.click(button(container, 'Yes, do it')); });
    expect(calls).toEqual([['c1', false], ['c2', true]]);
  });
});

describe('the away question', () => {
  it('until it is answered, the running session starts at the return, not hours before', async () => {
    const { renderHook } = await import('@testing-library/react');
    const { useBoardStore } = await import('../../../src/renderer/store/boardStore');
    const { useAwayPending } = await import('../../../src/renderer/components/nodes/PomoNode/useAwayGap');
    const { useLiveSession } = await import('../../../src/renderer/components/nodes/HealthNode/useLiveSession');
    const started = Date.parse('2026-12-11T17:00:00Z'), back = Date.parse('2026-12-12T08:00:00Z');
    useBoardStore.setState({ board: { nodes: [{ id: 'mother-pomo', kind: 'pomo', isMother: true, position: { x: 0, y: 0 }, state: { status: 'running', startedAt: new Date(started).toISOString(), label: 'Thesis', tag: null } }], edges: [] } as never });
    useAwayPending.setState({ gap: { fromMs: started + 10 * 60_000, toMs: back } });
    const { result, rerender } = renderHook(() => useLiveSession());
    expect(result.current?.start).toBe(back);
    act(() => { useAwayPending.setState({ gap: null }); });
    rerender();
    expect(result.current?.start).toBe(started);
  });
});
