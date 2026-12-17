// Settings — one window, a section list on the left and the section on the
// right. Opens on General (the guided tour points at Mode there). Help ›
// Check for updates opens it on Updates.

import { useEffect, useState, type ReactNode } from 'react';
import { IS_WEB } from '../../platform';
import { createPortal } from 'react-dom';
import { HoldButton } from '../ui/HoldButton';
import { CloseButton } from '../ui/CloseButton';
import { Z } from '../ui/layers';
import { useEasyMode } from '../../store/uiMode';
import { useBoardStore } from '../../store/boardStore';
import { SkillSection, UpdatesSection } from './UpdatesSection';
import { ServerUpdateCard } from '../Sync/ServerUpdate';
import { useSyncStore } from '../../store/syncStore';
import { PocketSection } from './PocketSection';
import { ServicesSection } from './ServicesSection';
import { AiToolsSection, CelebrationsSection, RecentVersions } from './LaunchSettings';
import { BackupsPage } from './BackupsPage';
import { SoundSection } from './SoundSection';
import { FinishedSection } from './FinishedSection';
import { AccentPicker } from './AccentPicker';
import { FontPicker } from './FontPicker';
import { Switch } from '../ui/Switch';
import { gridScopeOf } from '../Canvas/alignGrid';
import { SettingsIcon, type SettingsIconName } from '../ui/SettingsIcons';
import { CalendarsEmbedded, OtherCalendarsCard } from '../nodes/CalendarNode/OtherCalendars';

import { useDockStyle, VISIBLE_DOCK_STYLES } from '../ChassisLayer/useDockStyle';
import { DOCK_REGISTRY } from '../ChassisLayer/dockRegistry';
export type Theme = 'light' | 'dark';
export type SettingsSection = 'general' | 'calendars' | 'services' | 'ai' | 'timer' | 'sounds' | 'finished' | 'celebrations' | 'backups' | 'updates' | 'reset';

const SECTIONS: ReadonlyArray<{ id: SettingsSection; icon: SettingsIconName; label: string; title: string; blurb: string }> = [
  { id: 'general', icon: 'general', label: 'General', title: 'General', blurb: 'How KRNL0 looks, and how much of it you see.' },
  // Decision 64 — the Calendar's Other calendars card, also here (owner, 2026-11-22: "so we have both").
  { id: 'calendars', icon: 'calendar', label: 'Calendars', title: 'Calendars', blurb: 'Your iPhone, Google and other calendars on this board, and your plans on your phone.' },
  { id: 'services', icon: 'services', label: 'Connected services', title: 'Connected services', blurb: 'Let other apps and screens read your day. They can never change it.' },
  // Decision 84 — on by default (owner, 2026-12-13: "I want the skill to be actually supported").
  { id: 'ai', icon: 'aitools', label: 'AI tools', title: 'AI tools', blurb: 'Let Claude Code, Codex and other AI tools on this computer use KRNL0.' },
  { id: 'timer', icon: 'timer', label: 'Floating timer', title: 'Floating timer', blurb: 'Keep the Timer in sight while you work in other apps.' },
  { id: 'sounds', icon: 'sound', label: 'Sounds', title: 'Sounds', blurb: 'Small sounds that confirm what you just did.' },
  { id: 'finished', icon: 'finished', label: 'Finished cards', title: 'Finished cards', blurb: 'Done tasks and past events clear off the board so today stays in focus.' },
  { id: 'celebrations', icon: 'celebrations', label: 'Celebrations', title: 'Celebrations', blurb: 'A card to keep or share when you hit a milestone.' },
  // Owner, 2026-12-08: a page of its own for backups (see, make and load them).
  { id: 'backups', icon: 'backups', label: 'Backups', title: 'Backups', blurb: 'Copies of this board you can go back to, on this computer and on your server.' },
  { id: 'updates', icon: 'updates', label: 'Updates', title: 'Updates', blurb: 'New versions arrive by themselves. Your board is copied first.' },
  { id: 'reset', icon: 'reset', label: 'Reset', title: 'Start over', blurb: 'Wipe the board and begin from the default workspace.' },
];

/** Which section holds a Settings element (tours open Settings on the right page). */
const TARGET_SECTION: ReadonlyArray<[string, SettingsSection]> = [
  ['settings-sound', 'sounds'], ['settings-finished', 'finished'], ['settings-show-finished', 'finished'],
  ['settings-pocket', 'timer'], ['settings-celebrations', 'celebrations'], ['settings-ai-tools', 'ai'], ['settings-updates', 'updates'],
  ['settings-backups', 'backups'], ['settings-tab-backups', 'backups'], ['backups-', 'backups'], ['backup-', 'backups'], ['settings-factory-reset', 'reset'], ['settings-theme', 'general'],
  ['settings-mode', 'general'], ['Easy or Advanced', 'general'], ['Light or dark', 'general'],
  ['settings-services', 'services'], ['settings-tab-services', 'services'], ['services-', 'services'],
];

export function settingsSectionFor(selector: string | undefined): SettingsSection {
  if (!selector) return 'general';
  return TARGET_SECTION.find(([key]) => selector.includes(key))?.[1] ?? 'general';
}

export function SettingsModal({ onClose, theme, onTheme, initial = 'general' }: {
  onClose: () => void; theme: Theme; onTheme: (t: Theme) => void; initial?: SettingsSection;
}) {
  const [section, setSection] = useState<SettingsSection>(initial);
  useEffect(() => { setSection(initial); }, [initial]);

  // Escape closes, like every other dialog — unless a dropdown inside handles it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-own-escape]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const found = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0]!;
  // The website has no app to update: its Updates page is the server's (server-updates F1, draft B).
  const meta = IS_WEB && found.id === 'updates' ? { ...found, title: 'Updates', blurb: 'Your KRNL0 server: its version, and updates in one click.' } : found;
  const easyMode = useEasyMode();
  const serverConnected = useSyncStore((s) => !!s.info?.configured);

  return createPortal(
    <div
      data-testid="settings-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={onClose}
      className="ln-scrim"
      style={{ zIndex: Z.modal } as React.CSSProperties}
    >
      <div className="ln-dialog st" onClick={(e) => e.stopPropagation()}>
        <nav className="st-nav" aria-label="Settings sections">
          <div className="st-nav__title"><SettingsIcon name="settings" />Settings</div>
          {/* easy-mode D25 — Finished cards (how done cards clear off the canvas) is Advanced. */}
          {SECTIONS.filter((s) => !(easyMode && s.id === 'finished') && !(IS_WEB && s.id === 'timer') && !(IS_WEB && s.id === 'ai') && !(IS_WEB && s.id === 'backups') && !(IS_WEB && s.id === 'updates' && !serverConnected) && !(s.id === 'services' && !IS_WEB && !serverConnected)).map((s) => (
            <button
              key={s.id}
              type="button"
              className="st-nav__item"
              aria-current={s.id === section ? 'page' : undefined}
              onClick={() => setSection(s.id)}
              data-testid={`settings-tab-${s.id}`}
            >
              <span className="st-nav__icon" aria-hidden><SettingsIcon name={s.icon} /></span>
              <span>{s.label}</span>
            </button>
          ))}
        </nav>

        <div className="st-main">
          <header className="st-head">
            <span className="st-head__icon" aria-hidden><SettingsIcon name={meta.icon} size={22} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 className="st-head__title">{meta.title}</h2>
              <p className="st-head__blurb">{meta.blurb}</p>
            </div>
            <CloseButton testId="settings-close" label="Close settings" onClick={onClose} />
          </header>
          <div className="st-body">
            {section === 'general' && <General theme={theme} onTheme={onTheme} />}
            {section === 'calendars' && <Card><CalendarsEmbedded.Provider value><OtherCalendarsCard x={0} y={0} onClose={onClose} /></CalendarsEmbedded.Provider></Card>}
            {section === 'services' && <ServicesSection />}
            {section === 'ai' && <Card><AiToolsSection /></Card>}
            {section === 'timer' && <Card><PocketSection /></Card>}
            {section === 'sounds' && <SoundSection />}
            {section === 'finished' && <FinishedSection />}
            {section === 'celebrations' && <Card><CelebrationsSection /></Card>}
            {section === 'backups' && <BackupsPage serverConnected={serverConnected} />}
            {section === 'updates' && (
              <>
                {!IS_WEB && <Card><UpdatesSection /></Card>}
                {!IS_WEB && <Card><SkillSection /></Card>}
                {serverConnected && <Card><ServerUpdateCard /></Card>}
                {!IS_WEB && <Card><RecentVersions /></Card>}
              </>
            )}
            {section === 'reset' && <Reset onClose={onClose} />}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Card({ title, icon, children }: { title?: string; icon?: SettingsIconName; children: ReactNode }) {
  return (
    <section className="st-card">
      {title && <h3 className="st-card__title">{icon && <SettingsIcon name={icon} size={15} />}{title}</h3>}
      {children}
    </section>
  );
}

function General({ theme, onTheme }: { theme: Theme; onTheme: (t: Theme) => void }) {
  const alignGrid = useBoardStore((s) => gridScopeOf(s.board?.alignGrid));
  const setAlignGrid = useBoardStore((s) => s.setAlignGrid);
  const clockSeconds = useBoardStore((s) => (s.board?.clockSeconds === 'sweep' ? 'sweep' : 'tick'));
  const setClockSeconds = useBoardStore((s) => s.setClockSeconds);
  const [dockStyle, setDockStyle] = useDockStyle();
  return (
    <>
      <Card title="Appearance" icon="appearance">
        {/* The app's style: two to choose from (it was eight, picked on the canvas). */}
        <div role="radiogroup" aria-label="Style" className="st-choices" style={{ marginBottom: 12 }}>
          {VISIBLE_DOCK_STYLES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={dockStyle === s} data-testid={`settings-style-${s}`} onClick={() => setDockStyle(s)} className="st-choice">
              <span className="st-choice__label">{DOCK_REGISTRY[s].glyph}{DOCK_REGISTRY[s].label}</span>
              <span className="st-choice__hint">{DOCK_REGISTRY[s].sublabel}</span>
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label="Light or dark" className="st-choices">
          {(['light', 'dark'] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={theme === t} data-testid={`settings-theme-${t}`} onClick={() => onTheme(t)} className="st-choice">
              <span className={`st-swatch st-swatch--${t}`} aria-hidden>
                <i /><i /><i />
              </span>
              <span className="st-choice__label"><SettingsIcon name={t === 'light' ? 'sun' : 'moon'} size={15} />{t === 'light' ? 'Light' : 'Dark'}</span>
            </button>
          ))}
        </div>
        <AccentPicker />
        <FontPicker />
      </Card>
      {/* Mode: Easy is retired (2026-11-25); KRNL0 has one mode, so there is nothing to pick. */}
      <Card title="Canvas" icon="box">
        <div className="st-row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="st-row__title">Align to grid</div>
            <div className="st-row__hint">
              What you move settles into neat positions, never on top of each other. Turning it on tidies the canvas once.
            </div>
          </div>
          <Switch checked={alignGrid !== null} onChange={(on) => setAlignGrid(on ? 'cards' : null)} testId="settings-align-grid" title="Align to grid" />
        </div>
        {alignGrid !== null && (
          <div role="radiogroup" aria-label="What aligns to the grid" className="st-choices" style={{ marginTop: 12 }}>
            {([
              ['cards', 'Cards only', 'Plan, habit and event cards'],
              ['all', 'Everything', 'Also notes, shapes, images and frames'],
            ] as const).map(([v, label, hint]) => (
              <button key={v} type="button" role="radio" aria-checked={alignGrid === v} data-testid={`settings-align-grid-${v}`} onClick={() => setAlignGrid(v)} className="st-choice st-choice--text">
                <span className="st-choice__label">{label}</span>
                <span className="st-choice__hint">{hint}</span>
              </button>
            ))}
          </div>
        )}
      </Card>
      {/* Owner, 2026-12-08 — the Clock's second hand: a tick each second, or a smooth sweep. */}
      <Card title="Clock" icon="clock">
        <div className="st-row__title" style={{ marginBottom: 8 }}>Second hand</div>
        <div role="radiogroup" aria-label="Second hand" className="st-choices">
          {([
            ['tick', 'Tick', 'Jumps once a second'],
            ['sweep', 'Sweep', 'Moves smoothly'],
          ] as const).map(([v, label, hint]) => (
            <button key={v} type="button" role="radio" aria-checked={clockSeconds === v} data-testid={`settings-clock-seconds-${v}`} onClick={() => setClockSeconds(v)} className="st-choice st-choice--text">
              <span className="st-choice__label">{label}</span>
              <span className="st-choice__hint">{hint}</span>
            </button>
          ))}
        </div>
      </Card>
    </>
  );
}

function Reset({ onClose }: { onClose: () => void }) {
  const factoryReset = useBoardStore((s) => s.factoryReset);
  return (
    <section className="st-card st-card--danger">
      <h3 className="st-card__title" style={{ color: 'var(--rust)' }}><SettingsIcon name="warning" size={15} />Factory reset</h3>
      <p className="st-text">
        Deletes the current board — all tasks, habits, schedules, history and layout — and starts fresh from the
        default workspace. This cannot be undone. A copy from before the last update stays in Updates › Board backups.
      </p>
      <HoldButton
        testId="settings-factory-reset"
        label="Reset everything"
        holdingLabel="Hold to reset…"
        onConfirm={() => {
          void factoryReset();
          onClose();
        }}
        style={{ width: '100%' }}
      />
    </section>
  );
}
