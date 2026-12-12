// @vitest-environment jsdom
// Decision 77 phase B: the Health window on the website, drawn from the
// browser's synced copy through the real web bridge.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { memoryKv } from '../../../src/web/sync/kv';
import { WebHost } from '../../../src/web/sync/host';
import { WebSyncStore } from '../../../src/web/sync/store';
import { MINUTES_PER_DAY, type MinuteDay } from '../../../src/shared/health/types';
import type { SyncEngine } from '../../../src/shared/sync/engine';
import type { WebTransport } from '../../../src/web/sync/transport';

(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class { observe(): void {} unobserve(): void {} disconnect(): void {} };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetModules(); });

const blank = (): Array<number | null> => new Array<number | null>(MINUTES_PER_DAY).fill(null);
function dayOf(date: string): MinuteDay {
  const d: MinuteDay = { v: 1, date, hr: blank(), hrMin: blank(), hrMax: blank(), hrN: blank(), steps: blank(), hrv: blank() };
  for (let i = 0; i < MINUTES_PER_DAY; i += 3) { d.hr[i] = 60 + (i % 20); d.hrMin[i] = d.hr[i]; d.hrMax[i] = d.hr[i]; d.hrN[i] = 3; }
  return d;
}

async function mount(seed: (host: WebHost) => void, view: 'today' | 'coach' = 'today'): Promise<{ text: string; container: HTMLElement }> {
  vi.stubGlobal('__KRNL_WEB__', true);
  const kv = memoryKv();
  const host = new WebHost(kv);
  host.startFresh('Main');
  seed(host);
  const { createWebBridge } = await import('../../../src/web/bridge');
  const engine = { getStatus: () => ({ state: 'synced', lastSyncedAt: null, clockOffsetMs: null, readOnly: [], message: null }), syncNow: async () => {}, idle: async () => {}, changed: () => {}, timelogAppended: () => {}, assetAdded: () => {} } as unknown as SyncEngine;
  (window as unknown as { krnl: unknown }).krnl = createWebBridge({ host, engine, store: new WebSyncStore(kv), transport: {} as WebTransport, appVersion: 'test', flush: async () => {}, reload: () => {}, logout: async () => {}, origin: 'https://home' });
  const { HealthWindow } = await import('../../../src/renderer/components/nodes/HealthNode/index');
  const node = { id: 'mother-health', kind: 'health', isMother: true, position: { x: 0, y: 0 }, state: { view, rangeDays: 30, stage: 'lime' }, config: {} };
  const Comp = HealthWindow as unknown as (p: Record<string, unknown>) => JSX.Element;
  const { container } = render(<div style={{ width: 520, height: 520 }}><Comp node={node} selected={false} onCommand={() => undefined} onSelect={() => undefined} /></div>);
  await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
  return { text: container.textContent ?? '', container };
}

describe('Health on the website (Decision 77 phase B)', () => {
  it('with nothing synced yet, says where the data comes from; no Google or watch buttons', async () => {
    const { text, container } = await mount(() => {});
    expect(text).toContain('once KRNL0 on your computer is connected to Google Health');
    expect(text).not.toContain('Health runs in the KRNL0 desktop app');
    expect(container.querySelector('[data-testid="health-connect"]')).toBeNull();
    expect(container.querySelector('[data-testid="health-device"]')).toBeNull();
  });

  it('with synced days, shows the views from them; no sync, device or watch controls', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const { text, container } = await mount((h) => {
      h.data.write(`health:day:${today}`, dayOf(today) as unknown as never);
      h.data.write(`health:day:${yesterday}`, dayOf(yesterday) as unknown as never);
      h.data.write('health:daily', { v: 1, days: { [today]: { restingHr: 58 } } } as unknown as never);
      h.data.write('health:status', { v: 1, lastSyncAt: new Date().toISOString(), devices: [{ id: 'd', model: 'Fitbit Air', battery: 80 }] } as unknown as never);
    });
    expect(container.querySelector('[data-testid="health-views"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="health-web-empty"]')).toBeNull();
    expect(container.querySelector('[data-testid="health-device"]')).toBeNull();
    expect(container.querySelector('[data-testid="health-watch"]')).toBeNull();
    expect(container.querySelector('.hw-syncbtn')).toBeNull();
    expect(text).not.toMatch(/NaN|undefined/);
    // every view opens without breaking
    for (const v of ['now', 'patterns', 'coach', 'today']) {
      const b = container.querySelector(`[data-view="${v}"]`);
      expect(b).not.toBeNull();
      await act(async () => { fireEvent.click(b!); await new Promise((r) => setTimeout(r, 30)); });
      expect(container.textContent ?? '').not.toMatch(/NaN|undefined/);
    }
  });
});
