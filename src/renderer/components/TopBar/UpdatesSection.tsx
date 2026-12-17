// Settings → Updates (Decision 36, app-updates.md F5): the version, the update
// state in plain words, and the buttons that act on it.

import { useEffect, useState } from 'react';
import { describeUpdateState, type SkillState } from '../../../shared/update';
import {
  checkForUpdates,
  openReleasePage,
  primaryUpdateAction,
  useUpdateStore,
} from '../../store/updateStore';

const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

export function UpdatesSection() {
  const state = useUpdateStore((s) => s.state);
  const checking = useUpdateStore((s) => s.checking);
  const action = primaryUpdateAction(state);
  const busy = checking || state?.status === 'checking' || state?.status === 'downloading';
  const canCheck = state !== null && state.status !== 'disabled';
  const line = state ? describeUpdateState(state) : 'Updates are handled by the installed app';
  const hasRelease = state?.latestVersion !== undefined && state.releaseUrl !== undefined;

  return (
    <div data-testid="settings-updates" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 11 }}>
        <span style={{ fontWeight: 700 }}>KRNL0 v{state?.currentVersion ?? APP_VERSION}</span>
        <span
          data-testid="settings-updates-state"
          style={{ fontSize: 11, color: state?.status === 'error' ? 'var(--rust)' : 'var(--ink-3)', lineHeight: 1.4 }}
        >
          {line}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        {action && (
          <button
            type="button"
            data-testid="settings-updates-action"
            title={action.title}
            onClick={() => { void action.run(); }}
            style={{ ...button, border: '1px solid var(--btn-primary-ring)', background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' }}
          >
            {action.label === 'Restart' ? 'Restart to update' : 'Download'}
          </button>
        )}
        <button
          type="button"
          data-testid="settings-updates-check"
          disabled={!canCheck || busy}
          onClick={() => { void checkForUpdates(); }}
          style={{ ...button, opacity: !canCheck || busy ? 0.5 : 1, cursor: !canCheck || busy ? 'default' : 'pointer' }}
        >
          {busy ? 'Checking…' : 'Check now'}
        </button>
        {hasRelease && (
          <button type="button" data-testid="settings-updates-notes" onClick={() => { void openReleasePage(); }} style={button}>
            What&apos;s new
          </button>
        )}
      </div>
    </div>
  );
}

/** The skill that teaches Claude Code, Codex and other AI tools to use KRNL0: one button that gets the newest. */
export function SkillSection() {
  const [state, setState] = useState<SkillState | null>(null);
  const [busy, setBusy] = useState(true);
  const ask = async (update: boolean): Promise<void> => {
    setBusy(true);
    const r = await window.krnl?.updateSkill?.(update).catch(() => null) as SkillState | null | undefined;
    setState(r && typeof r.message === 'string' ? r : { status: 'error', message: 'Could not check' });
    setBusy(false);
  };
  useEffect(() => { void ask(false); }, []);
  const ready = state?.status === 'old' || state?.status === 'missing';
  return (
    <div data-testid="settings-skill" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 11 }}>
        <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>KRNL0 skill</span>
        <span data-testid="settings-skill-state" style={{ color: state?.status === 'error' ? 'var(--rust)' : 'var(--ink-3)', lineHeight: 1.4 }}>{busy ? (state ? 'Updating…' : 'Checking…') : state?.message}</span>
      </div>
      <span style={{ fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.5 }}>Teaches Claude Code, Codex and other AI tools on this computer to plan with KRNL0.</span>
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" data-testid="settings-skill-update" disabled={busy || state?.status === 'current'} onClick={() => { void ask(state?.status !== 'error'); }}
          style={{ ...button, ...(ready && !busy ? { border: '1px solid var(--btn-primary-ring)', background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' } : {}), ...(busy || state?.status === 'current' ? { opacity: 0.5, cursor: 'default' } : {}) }}>
          {state?.status === 'missing' ? 'Install skill' : state?.status === 'error' ? 'Try again' : 'Update skill'}
        </button>
      </div>
    </div>
  );
}

const button: React.CSSProperties = {
  flex: 1, padding: '7px 10px', borderRadius: 8, cursor: 'pointer',
  fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase',
  border: '1px solid var(--paper-3)', background: 'transparent', color: 'var(--ink)',
};
