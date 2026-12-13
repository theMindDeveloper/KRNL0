/**
 * Live heart rate (health-biometrics F51): the newest bpm Google has, the last
 * hour as a sparkline, and how old it is. It is honest about the delay (the
 * watch syncs through the phone), so the age is always written next to it and
 * nothing pulses as if it were live.
 */

import type { Pulse } from '../../../../shared/health/pulse';
import { HIcon } from './icons';

/** F66: a Bluetooth reading says "live"; Google's reading says how old it is. */
export const pulseWhen = (p: Pulse): string => (p.live ? 'live' : pulseAge(p.ageMin));
export const pulseAge = (m: number): string => (m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} ago`);

/** The last hour as one thin line (gaps where the watch had nothing). */
export function PulseSpark({ spark, w = 64, h = 22 }: { spark: ReadonlyArray<number | null>; w?: number; h?: number }): JSX.Element | null {
  const vals = spark.filter((v): v is number => v !== null);
  if (vals.length < 2) return null;
  const lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(6, hi - lo);
  const mid = (lo + hi) / 2;
  const x = (i: number): number => (i / (spark.length - 1)) * (w - 3) + 1.5;
  const y = (v: number): number => h / 2 - ((v - mid) / span) * (h - 4);
  let d = '', pen = false;
  spark.forEach((v, i) => { if (v === null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; });
  const last = spark.length - 1, lv = spark[last];
  return (
    <svg className="hw-pspark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path d={d} />
      {lv !== null && lv !== undefined && <circle cx={x(last)} cy={y(lv)} r="2.2" />}
    </svg>
  );
}

/** One short line under a name, for narrow windows: "♥ 60 bpm · 1 min ago". */
export function PulseInline({ pulse }: { pulse: Pulse }): JSX.Element {
  return <span className={`hw-pulse-in${pulse.live ? ' hw-pulse-live' : ''}`} role="img" aria-label={`Heart rate ${pulse.bpm} beats a minute, ${pulseWhen(pulse)}`}><HIcon name="heart" size={12} /><b>{pulse.bpm}</b> bpm · {pulseWhen(pulse)}</span>;
}

export function PulseReadout({ pulse, className }: { pulse: Pulse; className?: string }): JSX.Element {
  const vals = pulse.spark.filter((v): v is number => v !== null);
  const range = vals.length ? `${Math.round(Math.min(...vals))}–${Math.round(Math.max(...vals))} bpm over the ${pulse.live ? 'last minute' : 'hour before'}` : '';
  const why = pulse.live ? 'live from your watch over Bluetooth, every second' : `${pulseAge(pulse.ageMin)} (Google gets it when your watch syncs through the phone)`;
  return (
    <span className={`hw-pulse${pulse.live ? ' hw-pulse-live' : ''}${className ? ` ${className}` : ''}`} data-testid="health-pulse" data-live={pulse.live ? 'true' : undefined} role="img"
      aria-label={`Heart rate ${pulse.bpm} beats a minute, ${pulseWhen(pulse)}${pulse.effort ? `, ${pulse.effort}` : ''}`}
      title={`Your heart rate, ${why}${range ? `. ${range}` : ''}`}>
      <PulseSpark spark={pulse.spark} />
      <span className="hw-pnum"><HIcon name="heart" size={13} /><b>{pulse.bpm}</b><small>bpm</small></span>
      <span className="hw-page">{pulse.live ? <><i className="hw-live-dot" aria-hidden />live</> : pulseAge(pulse.ageMin)}</span>
    </span>
  );
}
