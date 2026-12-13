// Settings › Updates extras and Celebrations (launch-experience.md F9, F23):
// recent versions, and the switch for milestone cards. The board backups have
// their own page (BackupsPage).

import { Switch } from '../ui/Switch';
import { setAppPrefs, useLaunchStore } from '../../launch/launchStore';
import { RELEASES } from '../../../shared/whatsnew';

const head: React.CSSProperties = { fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700 };
const small: React.CSSProperties = { fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.5 };

/** Settings › Updates: the last three versions (the backups have their own page now). */
export function RecentVersions() {
  const info = useLaunchStore((s) => s.info);
  if (!info) return null;
  return (
    <div data-testid="settings-recent-versions" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={head}>Recent versions</span>
      {RELEASES.slice(0, 3).map((r) => (
        <div key={r.minor} style={{ display: 'flex', gap: 10, fontSize: 11, alignItems: 'baseline' }}>
          <span style={{ width: 40, color: info.version.startsWith(`${r.minor}.`) ? 'var(--acid-ink, var(--acid))' : 'var(--ink)', fontWeight: 700 }}>{r.minor}</span>
          <span style={{ width: 72, color: 'var(--ink-3)' }}>{r.date}</span>
          <span style={{ color: 'var(--ink-2)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.summary}</span>
        </div>
      ))}
    </div>
  );
}

export function CelebrationsSection() {
  const loaded = useLaunchStore((s) => s.prefs);
  // Until the app's settings are read, the switch shows the default (on).
  const on = loaded?.celebrations ?? true;
  return (
    <div data-testid="settings-celebrations" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ ...small, flex: 1 }}>A card to save or share at 7, 30, 100 and 365 day streaks and 10, 100, 500 focus sessions</span>
        <Switch checked={on} onChange={(v) => { void setAppPrefs({ celebrations: v }); }} testId="settings-celebrations-switch" title="Celebrations" />
      </div>
    </div>
  );
}

/** Settings › AI tools (Decision 84): krnl from any folder on this computer. On by default. */
export function AiToolsSection() {
  const loaded = useLaunchStore((s) => s.prefs);
  const on = loaded?.aiTools ?? true;
  return (
    <div data-testid="settings-ai-tools" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ ...small, flex: 1 }}>Claude Code, Codex and other AI tools on this computer can read and change your plan through krnl, from any folder, while KRNL0 is open</span>
        <Switch checked={on} onChange={(v) => { void setAppPrefs({ aiTools: v }); }} testId="settings-ai-tools-switch" title="AI tools" />
      </div>
      <span style={{ ...small, color: 'var(--ink-3)' }}>
        {on ? 'Off means only KRNL0\u2019s own Terminal can use krnl.' : 'Only KRNL0\u2019s own Terminal can use krnl now.'}
      </span>
    </div>
  );
}
