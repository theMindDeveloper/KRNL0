// Test harness: the week view with a field wired as the Calendar's header wires
// it (CalendarNode/index.tsx): the words drive the add card, Enter adds.
import { useRef, useState } from 'react';
import { WeekView, type CalendarAddField } from '../WeekView';
import type { CalendarState, CalendarConfig } from '../types';

export function WeekWithField(p: { state: CalendarState; config: CalendarConfig; onCommand?: (cmd: string, args: Record<string, unknown>) => void }) {
  const [text, setText] = useState('');
  const anchor = useRef<HTMLLabelElement>(null);
  const api = useRef<{ submit: () => boolean } | null>(null);
  const field: CalendarAddField = { text, setText, anchor, cardOn: true, api };
  return (
    <>
      <label ref={anchor} data-testid="calendar-field">
        <input
          data-testid="calendar-add-input"
          aria-label="Search the calendar, or add an event"
          placeholder={'Search or add, e.g. "gym fri 7pm"'}
          value={text}
          autoFocus
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && api.current?.submit()) setText(''); }}
        />
      </label>
      <WeekView state={p.state} config={p.config} onCommand={p.onCommand ?? (() => undefined)} addField={field} />
    </>
  );
}
