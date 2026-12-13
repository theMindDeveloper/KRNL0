// One small line icon per guided tour, for the assistant's tutorials list.
import type { ReactElement } from 'react';
// Same stroke and size as the app's other line icons; unknown tours get a dot.

const P: Record<string, ReactElement> = {
  'first-day': <path d="M8 5.5v13l10-6.5z" />,
  welcome: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  pomo: <><circle cx="12" cy="13" r="7" /><path d="M12 13V9.5M10 3h4" /></>,
  todo: <><rect x="4" y="4" width="16" height="16" rx="3.5" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></>,
  calendar: <><rect x="4" y="5.5" width="16" height="14" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
  habits: <path d="M12 20c-4 0-6.5-2.7-6.5-6 0-3.6 3-5.4 3.8-9 1.7 1.5 2.7 3.2 2.7 5 1-.6 1.8-1.8 2-3 2 1.8 2.5 4.4 2.5 7 0 3.3-2.5 6-4.5 6z" />,
  routines: <><path d="M5 12a7 7 0 0 1 12-4.9M19 12a7 7 0 0 1-12 4.9" /><path d="M17 3.5v3.6h-3.6M7 20.5v-3.6h3.6" /></>,
  calendars: <><rect x="3.5" y="7" width="13" height="12" rx="2.5" /><path d="M7.5 4.5h10a3 3 0 0 1 3 3v8" /></>,
  layout: <><rect x="4" y="4" width="16" height="16" rx="2.5" /><path d="M11 4v16M11 12h9" /></>,
  'on-track': <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="0.8" /></>,
  'plans-change': <><path d="M4 8h12l-3-3M20 16H8l3 3" /></>,
  analytics: <path d="M5 19V11M10 19V5M15 19v-6M20 19V9" />,
  modes: <><rect x="3.5" y="8" width="17" height="8" rx="4" /><circle cx="16.5" cy="12" r="2" /></>,
  board: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 9h5M8 13h8" /></>,
  boards: <><rect x="7" y="7" width="13" height="13" rx="2.5" /><path d="M4 16V6.5A2.5 2.5 0 0 1 6.5 4H16" /></>,
  sync: <><path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5H7z" /></>,
  backups: <><path d="M5 7.5c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z" /><path d="M5 7.5v9c0 1.7 3.1 3 7 3s7-1.3 7-3v-9M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" /></>,
  services: <><path d="M9 7.5l-2.5 2.5a3.5 3.5 0 0 0 5 5L14 12.5M15 16.5l2.5-2.5a3.5 3.5 0 0 0-5-5L10 11.5" /></>,
  health: <path d="M12 19.5s-7-4.3-7-9.5a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.2-7 9.5-7 9.5z" />,
  terminal: <><path d="M5 8l4 4-4 4" /><path d="M12 17h7" /></>,
};

export function TourIcon({ id, size = 15 }: { id: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0, display: 'block' }}>
      {P[id] ?? <circle cx="12" cy="12" r="3" />}
    </svg>
  );
}
