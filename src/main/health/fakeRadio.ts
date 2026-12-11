// The fake heart-rate source (health-biometrics F68): a development build
// started with KRNL0_FAKE_HR=1 reads this instead of Bluetooth, so the setup,
// the Now view and `krnl health live` can be tried without a watch.
// KRNL0_FAKE_HR=drop also drops the link 45 s after each connect and refuses
// to reconnect for 10 s, to watch the quiet reconnect.

import { fakeBpm, type LiveDevice } from '../../shared/health/liveHr';
import type { Radio, RadioEvents } from './liveHr';

export const FAKE_DEVICE: LiveDevice = { id: 'FA:KE:00:00:00:01', name: 'Google Fitbit Air' };

export class FakeRadio implements Radio {
  readonly fake = true;
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private tick: ReturnType<typeof setInterval> | null = null;
  private from = 0;
  private blockedUntil = 0;

  constructor(private readonly ev: RadioEvents, private readonly opts: { drop?: boolean; now?: () => number } = {}) {}

  private now(): number { return this.opts.now?.() ?? Date.now(); }
  private later(fn: () => void, ms: number): void { this.timers.push(setTimeout(fn, ms)); }

  scan(): void {
    this.later(() => this.ev.onDevices([FAKE_DEVICE]), 1200);
  }

  connect(device: LiveDevice): void {
    this.stop();
    if (this.now() < this.blockedUntil) return; // out of range: the controller times out and retries
    this.later(() => {
      if (!this.from) this.from = this.now();
      this.ev.onLink(true, { ...FAKE_DEVICE, name: device.name || FAKE_DEVICE.name });
      this.tick = setInterval(() => { const t = this.now(); this.ev.onSample(fakeBpm(t, this.from), t); }, 1000);
      if (this.opts.drop) this.later(() => { this.stop(); this.blockedUntil = this.now() + 10_000; this.ev.onLink(false); }, 45_000);
    }, 900);
  }

  disconnect(): void { this.stop(); }

  private stop(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
  }
}
