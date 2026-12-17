// The Timer's stopwatch face (window-frame.md, "Timer"; owner pick A,
// 2026-11-19): the running time, large and centred; its state in words; then
// today as one quiet line over a day strip (work as rounded segments in its
// category / task colour, breaks as a thin line in the gap). The three total
// tiles are gone: they showed 0m, 0m, 0 most of the day, and Analytics has them.

import type { PomoState } from './types';
import type { TagDef } from '../../../../shared/tags/classify';
import { fmtMin, todaySpans } from './daySpans';
import { useTaskColors } from '../../../store/taskColors';
import { SegmentTime } from './SegmentTime';
import { PillTime } from './PillTime';
import { useFrameTheme } from '../../../themes/useFrameTheme';

export interface ObserveDashProps {
  state: PomoState;
  /** Elapsed ms of the in-flight span (work or break). */
  liveMs: number;
  library: readonly TagDef[];
  nowMs: number;
  /** Easy mode — all work in one colour. */
  plain?: boolean;
  /** Which part to draw: the clock, today's line, or both (the default). The
   *  Timer draws them apart so what you are on sits between them. */
  part?: 'clock' | 'today' | 'both';
}

/**
 * The size of the Timer's figures, from the window's own size in CSS only
 * (container units), so it follows every frame of a resize, the animated one
 * in My layout too. Nothing is measured: a ResizeObserver feeding the free
 * height back as a variable lagged a frame behind the window, and the face's
 * scale-to-fit then shrank and regrew the figures with a snap (0.21.2).
 *
 * `font`: the figures' font-size. The width part (cqw) is the clock's own
 * width (`pomo-timer-clock`, an inline-size container); the height part (cqh)
 * is the face row's height (FaceFit, a size container), which takes the room
 * the other rows leave. No height floor, so a short window never clips them.
 * `row`: the face row's max-height: the room the width-sized figures need, so
 * in a tall window the spare height stays outside the row (the figures and the
 * row under them sit together in the middle).
 */
export function clockFit(hours: boolean, pill: boolean): { font: string; row: string } {
  const [lo, w, hi, k] = pill
    ? (hours ? [40, 18, 180, 0.84] : [52, 25, 240, 0.84])
    : (hours ? [44, 20, 200, 0.9] : [60, 28, 260, 0.9]);
  const byWidth = `clamp(${lo}px, ${w}cqw, ${hi}px)`;
  return { font: `min(${byWidth}, ${Math.round(k * 100)}cqh)`, row: `calc(${byWidth} / ${k})` };
}

/** The text the Observe clock shows for `liveMs` (h:mm:ss past an hour). */
export function observeClockText(liveMs: number): string {
  const totalSec = Math.floor(Math.max(0, liveMs) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** The Timer's clock in both modes (window-frame.md, Timer A): the time,
 *  large and centred, always at full brightness, and nothing else. The state
 *  (Recording, Break, Paused) is said in the header beside the window's name,
 *  not under the time and not in the row with the task (owner, 2026-11-20). */
export function TimerClock({ text, blink = false, testId = 'pomo-clock' }: { text: string; /** The colon blinks while time is being recorded; it is still when paused or idle. */ blink?: boolean; testId?: string }): JSX.Element {
  // Every colon is the drawn one (owner, 2026-11-21: with hours, the first was
  // a typed ":" squeezed between "1" and "53" while the second was dots).
  // A theme may draw the figures as a seven-segment display (Cinema; theme-engine F28).
  const digits = useFrameTheme().manifest.components.pomo.digits;
  const segments = digits === 'segments';
  if (digits === 'pill') {
    return (
      <div data-testid="pomo-timer-clock" style={{ display: 'flex', justifyContent: 'center', width: '100%', containerType: 'inline-size' }}>
        <div data-testid={testId} style={{ display: 'flex', alignItems: 'center', fontVariantNumeric: 'tabular-nums lining-nums', lineHeight: 1, fontSize: clockFit(text.length > 5, true).font, color: 'var(--ink)' }}>
          <PillTime text={text} />
        </div>
      </div>
    );
  }
  const parts = text.split(':');
  const colon = (k: number) => (
    <span key={`c${k}`} data-testid={k === parts.length - 2 ? 'pomo-colon' : 'pomo-colon-h'} role="presentation" style={{ display: 'inline-flex', flexDirection: 'column', justifyContent: 'center', gap: '0.24em', margin: '0 0.13em' }}>
      <span style={{ width: '0.13em', height: '0.13em', borderRadius: '50%', background: 'var(--ink-4)' }} />
      <span style={{ width: '0.13em', height: '0.13em', borderRadius: '50%', background: 'var(--ink-4)' }} />
    </span>
  );
  return (
    <div data-testid="pomo-timer-clock" style={{ display: 'flex', justifyContent: 'center', width: '100%', containerType: 'inline-size' }}>
      {/* The clock font (--font-clock): monospaced like the app, with plain
          zeros. The colon is two drawn dots centred on the digits: a typed ":"
          sits low beside large numerals. */}
      <div data-testid={testId} style={{ display: 'flex', alignItems: 'center', fontFamily: 'var(--font-clock)', fontVariantNumeric: 'tabular-nums lining-nums', lineHeight: 1,
        // Grows with the window's width and its free height (owner, 2026-12-11), so a
        // large window is not mostly empty; smaller once it shows hours (clockFit).
        fontSize: clockFit(text.length > 5, false).font, fontWeight: 500, letterSpacing: '-0.05em', color: 'var(--ink)' }}>
        {segments ? <SegmentTime text={text} /> : parts.flatMap((p, k) => (k === 0 ? [<span key={`p${k}`}>{p}</span>] : [colon(k - 1), <span key={`p${k}`}>{p}</span>]))}
      </div>
    </div>
  );
}

export function ObserveDash({ state, liveMs, library, nowMs, plain = false, part = 'both' }: ObserveDashProps) {
  useTaskColors();
  const { d0, spans, workMs, breakMs, workSpans } = todaySpans(state, library, nowMs, plain);

  // Show the waking part of the day: 06–22 by default, widened to fit spans.
  const firstH = Math.min(6, ...spans.map((s) => Math.floor((s.start - d0) / 3_600_000)));
  const lastH = Math.max(22, Math.ceil((nowMs - d0) / 3_600_000), ...spans.map((s) => Math.ceil((s.end - d0) / 3_600_000)));
  const lo = d0 + Math.max(0, firstH) * 3_600_000;
  const hi = d0 + Math.min(24, lastH) * 3_600_000;
  const pct = (ms: number) => `${((ms - lo) / (hi - lo)) * 100}%`;
  const ticks: number[] = [];
  for (let h = Math.ceil((lo - d0) / 3_600_000); h <= (hi - d0) / 3_600_000; h += 3) ticks.push(h);

  const todayLine = workMs <= 0 ? 'nothing recorded yet' : `${fmtMin(workMs)} recorded`;
  const todayMore = `${fmtMin(workMs)} recorded in ${workSpans} span${workSpans === 1 ? '' : 's'}${breakMs > 0 ? `, ${fmtMin(breakMs)} of breaks` : ''}`;

  const mono: React.CSSProperties = { fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.1em' };

  return (
    <div data-testid={part === 'today' ? 'pomo-today-part' : 'pomo-observe-dash'} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {part !== 'today' && (
        <TimerClock
          testId="pomo-observe-clock"
          blink={state.status === 'running'}
          text={observeClockText(liveMs)}
        />
      )}

      {/* Today on a strip: where the time went. */}
      {part !== 'clock' && <div data-testid="pomo-today">
        <div title={todayMore} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 12, fontFamily: 'var(--font-read)', fontSize: 13.5 }}>
          <span style={{ color: 'var(--ink-2)', fontWeight: 500 }}>Today</span>
          <span data-testid="pomo-observe-today" style={{ color: 'var(--ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{todayLine}</span>
        </div>
        <div data-testid="pomo-observe-strip" style={{ position: 'relative', height: 10, background: 'var(--paper-2)', borderRadius: 999 }}>
          {spans.map((sp) => {
            const w = ((sp.end - sp.start) / (hi - lo)) * 100;
            // Work: a rounded segment, 1px clear of its neighbours so spans
            // read as separate pieces. Break: a thin line through the gap.
            return sp.break ? (
              <span
                key={sp.id}
                data-span="break"
                style={{
                  position: 'absolute', top: 4, height: 2, left: pct(sp.start),
                  width: `max(2px, ${w}%)`, borderRadius: 999, background: 'var(--ink-4)',
                }}
              />
            ) : (
              <span
                key={sp.id}
                data-span="work"
                style={{
                  position: 'absolute', top: 0, bottom: 0, left: `calc(${pct(sp.start)} + 1px)`,
                  width: `max(4px, calc(${w}% - 2px))`, borderRadius: 999, background: sp.color,
                }}
              />
            );
          })}
          <span aria-hidden style={{ position: 'absolute', top: -3, bottom: -3, left: pct(nowMs), width: 2, marginLeft: -1, borderRadius: 999, background: 'var(--ink)' }} />
        </div>
        <div style={{ position: 'relative', height: 14, marginTop: 8 }}>
          {ticks.map((t) => (
            <span key={t} style={{ ...mono, position: 'absolute', left: pct(d0 + t * 3_600_000), transform: 'translateX(-50%)', fontSize: 11, color: 'var(--ink-3)', letterSpacing: 0, textTransform: 'none' }}>
              {String(t).padStart(2, '0')}
            </span>
          ))}
        </div>
      </div>}

    </div>
  );
}
