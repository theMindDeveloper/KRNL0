// Calendar task popup — opened by clicking a task block.
// Header (colour dot, name, when), a start → end editor with a segmented
// length picker and fine stepper, one save button, and a row of actions.
// Stays on screen; Esc closes, Enter saves.

import { useEffect, useRef } from 'react';
import { useFollowAnchor } from '../../ui/followAnchor';
import { createPortal } from 'react-dom';
import { toneVarForTask } from '../../../utils/taskColor';
import { TimeField } from '../../ui/TimeField';
import { CloseButton } from '../../ui/CloseButton';
import { Z } from '../../ui/layers';
import { LineGlyph } from '../../ui/LineGlyph';
import { ROW, SURFACE, ctlRadius, floatingSurface } from '../../ui/surface';

export interface TaskPopupTask {
  id: string;
  text: string;
  startISO: string;
  scheduledDurationMin: number;
  timeOpen: boolean;
  done: boolean;
}

interface Props {
  task: TaskPopupTask;
  x: number;
  y: number;
  time: string;
  duration: string;
  onTime: (v: string) => void;
  onDuration: (v: string) => void;
  /** Save the edited time; `time` overrides the draft when the caller has a
   *  fresher value than the last render (Enter in the time field). */
  onApply: (time?: string) => void;
  /** Absent in Easy (D9/D10: no timer actions on plans). */
  onActivate?: () => void;
  onJump: () => void;
  onUnschedule: () => void;
  /** The timer item's words: "Focus on it" (Pomo) or "Track it now" (Observe). */
  timerLabel?: string;
  /** Delete the plan everywhere (Todo, Calendar, canvas), with UNDO. */
  onDelete?: () => void;
  onClose: () => void;
}

const W = 340;
const QUICK = [15, 30, 45, 60, 90, 120];

const hm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const fmtLen = (m: number) => (m < 60 ? `${m}m` : m % 60 === 0 ? `${m / 60}h` : `${Math.floor(m / 60)}h${m % 60}`);
const addMin = (hhmm: string, min: number): string => {
  const [h, m] = hhmm.split(':').map(Number);
  if (h === undefined || m === undefined || !Number.isFinite(h) || !Number.isFinite(m)) return '--:--';
  const t = (((h * 60 + m + min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

export function TaskPopup(p: Props) {
  const { task } = p;
  const tone = toneVarForTask(task.id);
  const start = new Date(task.startISO);
  const startMs = start.getTime();
  const endMs = startMs + task.scheduledDurationMin * 60_000;
  const day = start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const dur = Number(p.duration) || 0;
  const startChanged = p.time !== hm(startMs);
  const durChanged = dur !== task.scheduledDurationMin || task.timeOpen;
  const dirty = (startChanged || (durChanged && dur > 0)) && dur > 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.onClose();
      if (e.key === 'Enter' && dirty) p.onApply();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p, dirty]);

  // The card stays on its block while the canvas pans and zooms (ui/followAnchor.ts).
  const cardRef = useRef<HTMLDivElement>(null);
  useFollowAnchor(cardRef, true, { onGone: p.onClose });

  const left = Math.max(8, Math.min(p.x + 6, window.innerWidth - W - 8));
  const top = Math.max(8, Math.min(p.y + 8, window.innerHeight - 340));

  return createPortal(
    <>
      <div onClick={p.onClose} style={{ position: 'fixed', inset: 0, zIndex: Z.popupBackdrop }} />
      <div
        ref={cardRef}
        data-testid="calendar-task-popup"
        role="dialog"
        data-owns-keys="true"
        aria-label={task.text}
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: 'fixed', left, top, width: W, zIndex: Z.popup, boxSizing: 'border-box',
          // Same shell as every floating surface (ui/surface.ts).
          ...floatingSurface('var(--k-pop-radius, var(--radius-lg))'),
          overflow: 'hidden', fontFamily: 'var(--font-sans)',
          animation: 'krnl-pop-in 140ms ease-out',
        }}
      >
        <style>{'@keyframes krnl-pop-in { from { --m-in: 0; } to { --m-in: 1; } }'}</style>

        {/* Header: colour dot, name, when */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '14px 12px 12px 16px' }}>
          <span aria-hidden style={{ width: 10, height: 10, borderRadius: 999, background: tone, marginTop: 5, flexShrink: 0, boxShadow: `0 0 0 3px color-mix(in srgb, ${tone} 22%, transparent)` }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 650, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', textDecoration: task.done ? 'line-through' : 'none', opacity: task.done ? 0.6 : 1 }}>
              {task.text || 'Untitled task'}
            </div>
            <div style={{ marginTop: 4, fontSize: 12, color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
              {day} · {task.timeOpen ? `${hm(startMs)} · no set length` : `${hm(startMs)}–${hm(endMs)} · ${fmtLen(task.scheduledDurationMin)}`}
            </div>
          </div>
          <CloseButton onClick={p.onClose} />
        </div>

        {/* Editor */}
        <div style={{ padding: '0 16px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'end', gap: 8 }}>
            <div style={field}>
              <span style={fieldLabel}>Start</span>
              <TimeField
                testId="task-popup-time"
                value={p.time}
                onChange={p.onTime}
                // "Esc closes, Enter saves" also while typing in the field.
                onEnter={(t) => { if ((t !== hm(startMs) || durChanged) && dur > 0) p.onApply(t); else p.onClose(); }}
                onEscape={p.onClose}
              />
            </div>
            <span aria-hidden style={{ color: 'var(--ink-3)', paddingBottom: 9, display: 'inline-flex' }}><LineGlyph name="chevron" size={12} /></span>
            <div style={field}>
              <span style={fieldLabel}>End</span>
              <div style={{ ...input, color: dur > 0 ? 'var(--ink-2)' : 'var(--ink-4)', background: 'transparent' }}>{dur > 0 ? addMin(p.time, dur) : '—'}</div>
            </div>
          </div>

          <div style={field}>
            <span style={fieldLabel}>Length</span>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${QUICK.length}, 1fr)`, gap: 2, padding: 2, borderRadius: 9, background: SURFACE.fill, border: '1px solid transparent' }}>
              {QUICK.map((m) => (
                <button key={m} type="button" onClick={() => p.onDuration(String(m))} style={seg(dur === m)}>{fmtLen(m)}</button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <button type="button" aria-label="5 minutes less" onClick={() => p.onDuration(String(Math.max(5, dur - 5)))} style={stepBtn}>−</button>
              <div style={{ ...input, flex: 1, justifyContent: 'center', gap: 4, padding: '0 8px' }}>
                <input data-testid="task-popup-duration" type="text" inputMode="numeric" value={p.duration} placeholder="—" onChange={(e) => p.onDuration(e.target.value.replace(/[^0-9]/g, ''))}
                  style={{ width: 48, border: 'none', background: 'transparent', color: 'var(--ink)', font: 'inherit', textAlign: 'right', outline: 'none', padding: '6px 0' }} />
                <span style={{ color: 'var(--ink-4)', fontSize: 12 }}>min</span>
              </div>
              <button type="button" aria-label="5 minutes more" onClick={() => p.onDuration(String(dur + 5))} style={stepBtn}>+</button>
            </div>
          </div>

          <button
            type="button"
            data-testid="task-popup-apply-time"
            disabled={!dirty}
            onClick={() => p.onApply()}
            style={{ ...primaryBtn, opacity: dirty ? 1 : 0.35, cursor: dirty ? 'pointer' : 'default' }}
          >
            {dirty ? 'Save time' : 'No changes'}
          </button>
        </div>

        {/* Actions */}
        <div style={{ display: 'grid', gridTemplateColumns: p.onDelete ? '1fr 1fr' : '1fr 1fr 1fr', gap: 6, padding: '10px 12px', borderTop: `1px solid ${ROW.rule}`, background: SURFACE.fill }}>
          {p.onActivate && <button type="button" data-testid="calendar-task-activate" onClick={p.onActivate} style={actionBtn}>
            <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor"><path d="M3 1.5v9l7.5-4.5z" /></svg>
            {p.timerLabel ?? 'Focus on it'}
          </button>}
          <button type="button" data-testid="calendar-task-jump" onClick={p.onJump} style={actionBtn}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="6" cy="6" r="4" /><circle cx="6" cy="6" r="1.2" fill="currentColor" /></svg>
            Show
          </button>
          <button type="button" data-testid="calendar-task-unschedule" onClick={p.onUnschedule} title="Take it out of the hours: it stays on this day, at any time" style={actionBtn}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><rect x="1.5" y="2.5" width="9" height="8" rx="1.5" /><path d="M1.5 5h9M4.5 7l3 2M7.5 7l-3 2" /></svg>
            Any time that day
          </button>
          {p.onDelete && (
            <button type="button" data-testid="calendar-task-delete" onClick={p.onDelete} title="Delete the plan from the Todo and the Calendar (UNDO in the notice)" style={{ ...actionBtn, color: 'var(--rust)' }}>
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3.5h8M4.5 3.5V2.2h3v1.3M3.2 3.5l.5 6.3h4.6l.5-6.3" /></svg>
              Delete
            </button>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}

const field: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 };
const fieldLabel: React.CSSProperties = { fontSize: 11, fontWeight: 600, letterSpacing: '0.04em', color: 'var(--ink-4)' };
const input: React.CSSProperties = {
  fontFamily: 'var(--font-mono)', fontSize: 14, padding: '7px 9px', borderRadius: 8, height: 34,
  border: '1px solid transparent', background: SURFACE.fill, color: 'var(--ink)', boxSizing: 'border-box',
  fontVariantNumeric: 'tabular-nums', width: '100%', display: 'flex', alignItems: 'center',
};
const stepBtn: React.CSSProperties = {
  width: 34, height: 34, flexShrink: 0, borderRadius: 8, border: '1px solid transparent', background: SURFACE.fill,
  color: 'var(--ink-2)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 0,
};
const seg = (on: boolean): React.CSSProperties => ({
  padding: '6px 0', borderRadius: 7, cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: 11.5, whiteSpace: 'nowrap',
  border: 'none', fontWeight: on ? 650 : 500,
  background: on ? 'var(--acid)' : 'transparent',
  color: on ? 'var(--ink-on-bright, #111)' : 'var(--ink-3)',
  transition: 'background 120ms, color 120ms',
});
// The app's primary button (same tokens as the habit swap dialog and Settings).
const primaryBtn: React.CSSProperties = {
  height: 36, borderRadius: ctlRadius(9), border: 'none', background: 'var(--btn-primary-bg)',
  color: 'var(--btn-primary-fg)', fontFamily: 'var(--font-sans)', fontSize: 13, fontWeight: 650,
};
const actionBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, whiteSpace: 'nowrap', minWidth: 0, overflow: 'hidden',
  padding: '7px 6px', borderRadius: ctlRadius(8), border: 'none', background: SURFACE.fill,
  color: 'var(--ink)', cursor: 'pointer', fontFamily: 'var(--font-sans)', fontSize: 12, fontWeight: 550,
};
