// A night's stages (health-biometrics F89), drawn two ways. On the Calendar and
// the Clock, where the place already says when, one band in the stages' colours
// at the edge of the night, wider the deeper the sleep (StageBand, StageDial). As a chart of its
// own, a lane per stage with its name and time, the way Apple Health draws a
// night (StageChart: the night's card, the Health window).

import { memo, useId, useMemo, useState } from 'react';
import { bandWidth, SOFT, decodeStages, stageBlocks, stageMinutes, STAGE_NAME, type SleepStage } from '../../../shared/health/stages';
import { pt } from '../nodes/ClockNode/dialGeometry';

export const STAGE_VAR: Record<SleepStage, string> = { a: 'var(--stage-awake)', r: 'var(--stage-rem)', l: 'var(--stage-light)', d: 'var(--stage-deep)' };
/** The lanes in order: awake first, deep last. */
export const LANES: readonly SleepStage[] = ['a', 'r', 'l', 'd'];
const laneOf = (s: SleepStage): number => LANES.indexOf(s);

export const hm = (min: number): string => {
  const m = Math.round(min);
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? `\u00a0${m % 60}m` : ''}` : `${m}m`;
};

/** "Deep 1h 10m, Light 4h, REM 1h 30m, Awake 22m" */
export function stageWords(seq: string): string {
  const m = stageMinutes(decodeStages(seq));
  return [...LANES].reverse().filter((s) => m[s] > 0).map((s) => `${STAGE_NAME[s]} ${hm(m[s])}`).join(', ');
}

/** Minutes at each end of a stage where its colour runs into the next. */
const BLEND = 1;

/**
 * The stages down the right side of a night on the Calendar: the Clock's ring,
 * unrolled. Each stage is a block of its own with sharp edges and a hair of
 * space to the next, drawn in real pixels, so it stays crisp at every zoom;
 * their left side is one wave, further out the deeper the sleep. `from`..`to`
 * are minutes after the night's start; `pxPerMin` is how tall a minute is.
 * `lying`: along the bottom instead, for hours that run to the right (the wave up).
 */
export const StageBand = memo(function StageBand({ seq, from, to, width, pxPerMin, lying = false }: { seq: string; from: number; to: number; width: number; pxPerMin: number; lying?: boolean }) {
  const id = useId().replace(/:/g, '');
  const { blocks, outline, height } = useMemo(() => {
    const spans = decodeStages(seq);
    const tall = (to - from) * pxPerMin;
    // Short hours: a shallow, slow wave instead of a row of spikes.
    const play = Math.min(1, (65 * pxPerMin) / (0.64 * width));
    const soft = Math.min(14, Math.max(SOFT, (0.64 * width * play) / (5 * pxPerMin)));
    // Every point is (how deep, when); lying, the two change places.
    const pt2 = (deep: number, when: number): string => (lying ? `${when.toFixed(2)} ${deep.toFixed(2)}` : `${deep.toFixed(2)} ${when.toFixed(2)}`);
    const x = (y: number): number => width * (1 - bandWidth(spans, from + y / pxPerMin, soft)) * play;
    const wave = (a: number, b: number, inset: number): string => {
      const n = Math.max(1, Math.ceil((b - a) / 2));
      let d = '';
      for (let k = 0; k <= n; k++) { const y = a + ((b - a) * k) / n; d += `L${pt2(x(y) + inset, y)}`; }
      return d;
    };
    const list = stageBlocks(spans, from, to, 0).map((b) => {
      const y0 = (b.from - from) * pxPerMin;
      const y1 = (b.to - from) * pxPerMin;
      // Short hours have no room for the space between: the blocks just touch.
      const gap = pxPerMin < 0.7 ? -0.15 : Math.min(0.75, (y1 - y0) * 0.12);
      // Rounded by a line of the same colour round a smaller shape.
      const r = Math.min(pxPerMin < 0.7 ? 0.6 : 2.5, (y1 - y0) / 4);
      const a = y0 + gap + r;
      const e = y1 - gap - r;
      return { key: b.from, stage: b.stage, r, d: `M${pt2(width + 4, a)}${wave(a, e, r)}L${pt2(width + 4, e)}Z` };
    });
    return { blocks: list, outline: `M${pt2(width, 0)}${wave(0, tall, 0)}L${pt2(width, tall)}Z`, height: tall };
  }, [seq, from, to, width, pxPerMin, lying]);
  if (!blocks.length) return null;
  return (
    <svg className={lying ? 'sb sb--lying' : 'sb'} data-testid="sleep-stages" style={lying ? { height: width } : { width }} viewBox={lying ? `0 0 ${height} ${width}` : `0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden>
      <defs><linearGradient id={id} x1="0" y1="0" x2={lying ? 0 : 1} y2={lying ? 1 : 0}><stop offset="0" stopColor="#fff" stopOpacity="0.2" /><stop offset="0.7" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
      {blocks.map((b) => <path key={b.key} d={b.d} style={{ fill: STAGE_VAR[b.stage], stroke: STAGE_VAR[b.stage] }} strokeWidth={2 * b.r} strokeLinejoin="round" />)}
      <path d={outline} fill={`url(#${id})`} />
    </svg>
  );
});

/** The lanes of a chart: a block where you were in each stage, thin links where you moved between them. */
const StageLanes = memo(function StageLanes({ spans, len, hot }: { spans: ReturnType<typeof decodeStages>; len: number; hot: SleepStage | null }) {
  const pc = (v: number): string => `${(v * 100).toFixed(3)}%`;
  return (
    <div className="sl" aria-hidden>
      {LANES.map((s, i) => <i key={s} className="sl-lane" style={{ top: pc(i / 4) }} />)}
      {spans.slice(1).map((s, i) => {
        const a = laneOf(spans[i]!.stage);
        const b = laneOf(s.stage);
        return <i key={`l${s.from}`} className="sl-link" style={{ left: pc(s.from / len), top: pc((Math.min(a, b) + 0.5) / 4), height: pc(Math.abs(a - b) / 4) }} />;
      })}
      {spans.map((s) => <b key={s.from} data-stage={s.stage} className={hot && hot !== s.stage ? 'is-dim' : undefined}
        style={{ background: STAGE_VAR[s.stage], left: pc(s.from / len), width: pc((s.to - s.from) / len), top: pc(laneOf(s.stage) / 4) }} />)}
    </div>
  );
});

/** The stages as a key with their times (in a night on the Calendar); with room, a bar shows each one's share. */
export function StageKey({ seq, bars = false }: { seq: string; bars?: boolean }) {
  const m = useMemo(() => stageMinutes(decodeStages(seq)), [seq]);
  const most = Math.max(1, ...LANES.map((s) => m[s]));
  return (
    <ul className={`sl-key${bars ? ' sl-key--bars' : ''}`}>
      {LANES.map((s) => <li key={s}><i aria-hidden style={{ background: STAGE_VAR[s] }} /><span>{STAGE_NAME[s]}</span>{bars && <em aria-hidden><i style={{ width: `${(m[s] / most) * 100}%`, background: STAGE_VAR[s] }} /></em>}<b>{hm(m[s])}</b></li>)}
    </ul>
  );
}

const clock = (ms: number): string => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/**
 * A whole night as a chart: each row is a stage with its name, its blocks and
 * its time. Pointing at a row (or pressing it) picks that stage out.
 */
export function StageChart({ seq, start }: { seq: string; start: number }) {
  const spans = useMemo(() => decodeStages(seq), [seq]);
  const [hot, setHot] = useState<SleepStage | null>(null);
  const len = spans.length ? spans[spans.length - 1]!.to : 0;
  if (!len) return null;
  const minutes = stageMinutes(spans);
  // Bedtime and wake-up at the ends, whole hours between, every second one in a long night.
  const ticks: Array<{ at: number; label: string }> = [];
  const first = new Date(start); first.setMinutes(0, 0, 0);
  for (let t = first.getTime() + 3_600_000; t < start + len * 60_000; t += 3_600_000) {
    const at = (t - start) / 60_000 / len;
    if (new Date(t).getHours() % (len > 300 ? 2 : 1) === 0 && at > 0.2 && at < 0.8) ticks.push({ at: at * 100, label: clock(t) });
  }
  return (
    <div className="sg" data-testid="sleep-chart" onPointerLeave={() => setHot(null)}>
      <div className="sg-names">
        {LANES.map((s) => <button key={s} type="button" aria-pressed={hot === s} aria-label={`${STAGE_NAME[s]}, ${hm(minutes[s])}`} data-testid={`sleep-chart-${s}`}
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHot(s); }} onClick={(e) => { e.stopPropagation(); setHot((h) => (h === s ? null : s)); }} onMouseDown={(e) => e.stopPropagation()}>{STAGE_NAME[s]}</button>)}
      </div>
      <div className="sg-plot">
        {ticks.map((t) => <i key={t.at} className="sg-tick" style={{ left: `${t.at}%` }} />)}
        <StageLanes spans={spans} len={len} hot={hot} />
      </div>
      <div className="sg-times">{LANES.map((s) => <b key={s} data-on={hot === s || undefined}>{hm(minutes[s])}</b>)}</div>
      <div className="sg-hours" aria-hidden>
        <b style={{ left: 0 }}>{clock(start)}</b>
        {ticks.map((t) => <span key={t.at} style={{ left: `${t.at}%` }}>{t.label}</span>)}
        <b style={{ right: 0 }}>{clock(start + len * 60_000)}</b>
      </div>
    </div>
  );
}

/**
 * The same band as a ring at the edge of a 12-hour face of radius `r`, reaching
 * in to `inner` in deep sleep. `startH` is the hour of minute `from`. The edge
 * is one line that cuts the colours out, so no colour can leave a step in it.
 */
export const StageDial = memo(function StageDial({ seq, from, to, startH, r, inner, soft = SOFT }: { seq: string; from: number; to: number; startH: number; r: number; inner: number; soft?: number }) {
  const id = useId().replace(/:/g, '');
  const { edge, sectors } = useMemo(() => {
    const spans = decodeStages(seq);
    const at = (min: number, radius: number): string => { const p = pt(startH + (min - from) / 60, radius); return `${p.x.toFixed(3)} ${p.y.toFixed(3)}`; };
    const arc = (a: number, b: number, radius: number, way: 0 | 1): string => `A${radius} ${radius} 0 ${Math.abs(b - a) > 360 ? 1 : 0} ${way} ${at(b, radius)}`;
    let line = '';
    for (let m = to; m > from; m--) line += `L${at(m, r - (r - inner) * bandWidth(spans, m, soft))}`;
    line += `L${at(from, r - (r - inner) * bandWidth(spans, from, soft))}`;
    const blocks = stageBlocks(spans, from, to, BLEND);
    const list: Array<{ d: string; fill: string }> = [];
    // Each runs under the one after it, so no gap shows between them.
    const add = (a: number, b: number, fill: string): void => { const e = Math.min(to, b + 0.5); list.push({ d: `M${at(a, r + 1)}${arc(a, e, r + 1, 1)}L${at(e, inner - 1)}${arc(e, a, inner - 1, 0)}Z`, fill }); };
    blocks.forEach((b, i) => {
      add(b.from, b.to, STAGE_VAR[b.stage]);
      const n = blocks[i + 1];
      if (!n) return;
      for (let k = 0; k < 3; k++) {
        const step = (n.from - b.to) / 3;
        add(b.to + k * step, b.to + (k + 1) * step, `color-mix(in oklab, ${STAGE_VAR[n.stage]} ${25 * (k + 1)}%, ${STAGE_VAR[b.stage]})`);
      }
    });
    return { edge: `M${at(from, r)}${arc(from, to, r, 1)}${line}Z`, sectors: list };
  }, [seq, from, to, startH, r, inner, soft]);
  if (!sectors.length) return null;
  return (
    <g className="sleep-dial" data-testid="sleep-stages-dial">
      <clipPath id={id}><path d={edge} /></clipPath>
      <g clipPath={`url(#${id})`}>{sectors.map((s, i) => <path key={i} d={s.d} style={{ fill: s.fill }} />)}</g>
    </g>
  );
});
