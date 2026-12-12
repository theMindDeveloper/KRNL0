// health-biometrics F56: the watch light's state from the sync, first match wins.
import { describe, it, expect } from 'vitest';
import { ledStatusOf, type SyncView } from '../../../src/renderer/components/nodes/HealthNode/useSyncState';

const v = (p: Partial<SyncView>): SyncView => ({ running: false, since: 0, fresh: false, ...p });

describe('ledStatusOf', () => {
  it('nothing known: the normal light', () => { expect(ledStatusOf(null, false)).toBeNull(); });
  it('a running sync blinks', () => { expect(ledStatusOf(v({ running: true }), false)).toBe('sync'); });
  it('a good sync is green while fresh, then normal', () => {
    expect(ledStatusOf(v({ ok: true, fresh: true }), false)).toBe('saved');
    expect(ledStatusOf(v({ ok: true, fresh: false }), false)).toBeNull();
  });
  it('a failure holds red, fresh or not, until it is seen', () => {
    expect(ledStatusOf(v({ ok: false, fresh: true }), false)).toBe('error');
    expect(ledStatusOf(v({ ok: false, fresh: false }), false)).toBe('error');
    expect(ledStatusOf(v({ ok: false }), true)).toBeNull();
  });
  it('a new sync after a failure blinks', () => { expect(ledStatusOf(v({ running: true, ok: false }), false)).toBe('sync'); });
});
