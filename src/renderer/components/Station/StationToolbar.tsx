/**
 * StationToolbar — top-of-shell strip with toggle icons for every panel.
 *
 * Replaces the per-cell right-click → Hide UX. One row of 8 buttons:
 * Pomo · Todo · Habit · Calendar · Terminal · Analytics · Clock · Canvas.
 * Analytics has its own panel beside the terminal (Decision 32). Each button
 * is a toggle:
 *   - Active state = panel visible
 *   - Inactive state = panel hidden (omitted from the layout; neighbours
 *     stretch to fill the freed space)
 *
 * Decision 70 — a toggle hides a window from My layout's split tree (its
 * neighbours fill the space, and it remembers where it was) or shows it there
 * again (split-layout F7). The tree keeps config.stationHidden and
 * layoutGeometry.station.canvasHidden in step for older readers.
 */

import { useBoardStore } from '../../store/boardStore';
import { IS_WEB } from '../../platform';
import type { NodeKind, Node } from '../../../shared/types/node';
import { useEasyMode } from '../../store/uiMode';
import { changeSplit, showWindowFitting, useSplit } from '../../store/splitLayout';
import { useArrange } from '../../store/arrangeState';
import { justCarried, startArrangeCarry } from './arrange/ArrangeLayer';
import type { LayoutWindow } from '../../../shared/splitLayout';
import { contains, hideWindow, isWindow } from '../../../shared/splitLayout';

interface MotherEntry {
  kind: NodeKind;
  label: string;
}

// Order matches the layout: top-row mothers left → right, then bottom-row.
const MOTHER_ORDER: MotherEntry[] = [
  { kind: 'pomo',     label: 'Timer' },
  { kind: 'todo',     label: 'Todos' },
  { kind: 'habit',    label: 'Habits' },
  { kind: 'calendar', label: 'Calendar' },
  { kind: 'term',     label: 'Terminal' },
  // Decision 32 — bottom row, beside the terminal.
  { kind: 'analytics', label: 'Analytics' },
  // Decision 76 — the Health window (hidden until shown).
  { kind: 'health', label: 'Health' },
  { kind: 'clock',    label: 'Clock' },
];

function Glyph({ kind, active }: { kind: NodeKind | 'canvas'; active: boolean }) {
  const stroke = active ? 'currentColor' : 'currentColor';
  const opacity = active ? 1 : 0.45;
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke,
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    style: { opacity },
  };
  switch (kind) {
    case 'pomo':
      return (
        <svg {...common}>
          <circle cx="12" cy="13" r="7" />
          <path d="M12 13V8" />
          <path d="M10 4h4" />
          <path d="M12 4v2" />
        </svg>
      );
    case 'todo':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="M8 12l3 3 5-7" />
        </svg>
      );
    case 'habit':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="3" height="14" />
          <rect x="9" y="9" width="3" height="10" />
          <rect x="15" y="3" width="3" height="16" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...common}>
          <rect x="4" y="5" width="16" height="15" rx="1.5" />
          <path d="M4 10h16M9 3v4M15 3v4" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l3 2" />
        </svg>
      );
    case 'term':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="1.5" />
          <path d="M6 10l3 2-3 2M11 14h6" />
        </svg>
      );
    case 'analytics':
      return (
        <svg {...common}>
          <path d="M4 4v16h16" />
          <path d="M7 15l4-4 3 3 5-6" />
        </svg>
      );
    case 'health':
      return (
        <svg {...common}>
          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
          <path d="M3.5 12h5l1.5-2.5 2.5 5 1.5-2.5h6.5" />
        </svg>
      );
    case 'canvas':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="1.5" />
          <circle cx="8" cy="9" r="1" fill="currentColor" stroke="none" />
          <circle cx="14" cy="13" r="1" fill="currentColor" stroke="none" />
          <circle cx="11" cy="17" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    default:
      return null;
  }
}

function ToolbarBtn({
  active,
  label,
  onClick,
  children,
  window: win,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  /** Arranging (Decision 73): this button can be carried down into the Station. */
  window?: LayoutWindow;
}) {
  const arranging = useArrange((s) => s.active);
  // A window's button can always be carried into My layout (owner, 2026-12-11):
  // drop it where you want it, no Arrange needed. A click still shows / hides.
  const carryable = !!win;
  return (
    <button
      type="button"
      className={`krnl-panel-toggle${arranging && carryable ? ' is-arrangeable' : ''}`}
      title={arranging && carryable ? (active ? `${label}: drag it to move, click to take it out` : `Drag ${label} down into the Station`) : carryable ? `${active ? 'Hide' : 'Show'} ${label}, or drag it to where you want it` : `${active ? 'Hide' : 'Show'} ${label}`}
      aria-pressed={active}
      data-window={win}
      // Arranging: a press that moves 4 px carries the window; a click still shows / hides it.
      onPointerDown={carryable ? (e) => startArrangeCarry(e, win!) : undefined}
      // A click (mouse, Enter, a screen reader) shows / hides; not the one that ends a drag.
      onClick={() => { if (!justCarried()) onClick(); }}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        padding: '4px 8px',
        background: active ? 'var(--paper-3)' : 'transparent',
        color: active ? 'var(--ink)' : 'var(--ink-3)',
        border: `1px solid ${active ? 'var(--paper-3)' : 'transparent'}`,
        borderRadius: 3,
        fontFamily: 'var(--font-mono)',
        fontSize: 11,
        letterSpacing: '0.1em',
        textTransform: 'uppercase',
        cursor: 'pointer',
        transition: 'background 120ms, color 120ms, border-color 120ms',
        lineHeight: 1,
      }}
    >
      {children}
      <span className="krnl-panel-toggle__label">{label}</span>
    </button>
  );
}

/**
 * `variant="inline"` renders the toggles without the row chrome so a frame
 * style can place them inside its own bar (ADR 0009 F9, slots.panelToggles).
 */
export function StationToolbar({ variant = 'row' }: { variant?: 'row' | 'inline' } = {}) {
  const board = useBoardStore((s) => s.board);
  // Easy mode names the Pomo for what it does there: it records (research C6).
  const easy = useEasyMode();
  const split = useSplit();

  if (!board) return null;

  const mothers = board.nodes.filter((n) => n.isMother);
  const motherByKind = new Map<string, Node>(mothers.map((m) => [m.kind, m]));
  const inStation = board.layoutMode === 'station';

  /** Shown in My layout (the split tree is the one truth, Decision 70). */
  const shown = (kind: string): boolean => isWindow(kind) && contains(split.tree, kind);
  const toggle = (kind: string) => {
    if (!isWindow(kind)) return;
    changeSplit((l) => (contains(l.tree, kind) ? hideWindow(l, kind) : showWindowFitting(l, kind)), { force: true });
  };
  const canvasShown = shown('canvas');

  return (
    <div
      data-testid="station-toolbar"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        // Outer margin lets per-dock themes inset the toolbar so its
        // rectangular box doesn't kiss the chassis edge (chrome corner
        // radii, brass rails, etc.). Default = no inset.
        margin: variant === 'inline' ? 0 : 'var(--station-toolbar-margin, 0)',
        background: variant === 'inline' ? 'transparent' : 'var(--paper-2, rgba(0,0,0,0.2))',
        borderBottom: variant === 'inline' ? 'none' : '1px solid var(--paper-3)',
        padding: variant === 'inline' ? 0 : '6px 10px',
        flexShrink: 0,
        height: variant === 'inline' ? 28 : 32,
        boxSizing: 'border-box',
      }}
    >
      {variant === 'row' && (
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'var(--ink-3)',
            marginRight: 6,
          }}
        >
          panels
        </span>
      )}
      {MOTHER_ORDER.filter((m) => !((easy || IS_WEB) && m.kind === 'term')).map((m) => {
        const node = motherByKind.get(m.kind);
        const active = !!node && shown(m.kind);
        return (
          <ToolbarBtn
            key={m.kind}
            active={active}
            label={m.label}
            onClick={() => toggle(m.kind)}
            {...(node && isWindow(m.kind) ? { window: m.kind } : {})}
          >
            <Glyph kind={m.kind} active={active} />
          </ToolbarBtn>
        );
      })}
      {/* The canvas has a panel to show or hide in every Station layout (Decision 58). */}
      {inStation && <ToolbarBtn
        active={canvasShown}
        label="Canvas"
        onClick={() => toggle('canvas')}
        window="canvas"
      >
        <Glyph kind="canvas" active={canvasShown} />
      </ToolbarBtn>}
    </div>
  );
}
