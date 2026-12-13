// Send feedback (launch-experience.md F16–F18). A short form that opens a
// filled-in GitHub issue in the browser. Nothing is sent from the app: the
// user reads it on GitHub and posts it. The board, tasks and notes are never
// added — only the version, the system and (if ticked) recent errors.

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Z } from '../ui/layers';
import { CloseIcon } from '../DayMoments/cards';
import { SunriseTile } from '../DayMoments/scenes';
import { Switch } from '../ui/Switch';
import { closeFeedback, useLaunchStore } from '../../launch/launchStore';
import { useEventLog } from '../../store/eventLog';
import {
  FEEDBACK_EMAIL,
  FEEDBACK_KINDS,
  buildIssueUrl,
  buildMailto,
  diagnosticsText,
  type Diagnostics,
  type FeedbackKind,
} from '../../../shared/feedback';

const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

/** The last 20 warnings and errors from the event log, oldest first. */
export function recentErrors(): string[] {
  return useEventLog.getState().entries
    .filter((e) => e.severity === 'err' || e.severity === 'warn')
    .slice(-20)
    .map((e) => `${new Date(e.ts).toISOString().slice(11, 19)} ${e.text}`.slice(0, 240));
}

export function currentDiagnostics(): Diagnostics {
  const info = useLaunchStore.getState().info;
  return { version: info?.version ?? APP_VERSION, os: info?.system ?? navigator.platform, errors: recentErrors() };
}

const ICON_BTN: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 7 };

/** A 14px line icon for the dialog's buttons. */
function Ico({ d }: { d: string }) {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}><path d={d} /></svg>;
}

export function FeedbackDialog() {
  const preset = useLaunchStore((s) => s.feedback);
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [withSystem, setWithSystem] = useState(true);
  const [withErrors, setWithErrors] = useState(true);
  const [showErrors, setShowErrors] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!preset) return;
    setKind(preset.kind);
    setTitle(preset.title);
    setText('');
    setCopied(false);
    setShowErrors(false);
  }, [preset]);

  useEffect(() => {
    if (!preset) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeFeedback(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preset]);

  const diagnostics = useMemo(() => (preset ? currentDiagnostics() : null), [preset]);
  if (!preset || !diagnostics) return null;

  const placeholder = kind === 'bug'
    ? 'What happened, and what did you expect?'
    : kind === 'idea' ? 'What would you like KRNL0 to do?' : kind === 'question' ? 'What would you like to know?' : 'What do you like about it?';

  const report = { kind, title, text, diagnostics: withSystem ? diagnostics : null, includeErrors: withErrors };
  const send = (): void => {
    void window.krnl?.appOpenExternal?.(buildIssueUrl(report));
    closeFeedback();
  };
  const email = (): void => {
    void window.krnl?.appOpenExternal?.(buildMailto(report));
    closeFeedback();
  };
  const copy = (): void => {
    void navigator.clipboard.writeText(diagnosticsText(diagnostics)).then(() => setCopied(true));
  };

  return createPortal(
    <div className="ln-scrim" style={{ zIndex: Z.modal }} onClick={closeFeedback} data-testid="feedback-dialog">
      <div className="ln-dialog" role="dialog" aria-modal="true" aria-labelledby="ln-fb-title" onClick={(e) => e.stopPropagation()}
        style={{ width: 560, display: 'flex', flexDirection: 'column' }}>
        {/* The day moments' morning sky as the header band (DayMoments/cards.tsx family). */}
        <header className="dm-bandhead">
          <SunriseTile />
          <div className="dm-bandhead__words">
            <h2 id="ln-fb-title" className="dm-headline">Send feedback</h2>
            <span className="dm-scene__date">Goes straight to the person who builds KRNL0.</span>
          </div>
          <button type="button" aria-label="Close" className="dm-x dm-x--sky" onClick={closeFeedback}><CloseIcon /></button>
        </header>

        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', minHeight: 0 }}>
          <div className="ln-field">
            <span className="ln-label">What is it?</span>
            <div className="ln-seg" role="group" aria-label="Kind of feedback">
              {FEEDBACK_KINDS.map((k) => (
                <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)} data-testid={`feedback-kind-${k.id}`}>{k.label}</button>
              ))}
            </div>
          </div>
          <label className="ln-field">
            <span className="ln-label">Short title</span>
            <input className="ln-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Week view misses Sunday" data-testid="feedback-title" autoFocus />
          </label>
          <label className="ln-field">
            <span className="ln-label">{placeholder}</span>
            <textarea className="ln-input" value={text} onChange={(e) => setText(e.target.value)} rows={5} data-testid="feedback-text" />
          </label>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="ln-label">Added so it can be fixed faster</span>
            <div className="ln-row" style={{ minHeight: 48 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5 }}>App version and system</div>
                <div className="ln-meta">KRNL0 {diagnostics.version} · {diagnostics.os}</div>
              </div>
              <Switch checked={withSystem} onChange={setWithSystem} title="App version and system" />
            </div>
            <div className="ln-row" style={{ minHeight: 48, opacity: withSystem ? 1 : 0.5 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5 }}>Recent errors</div>
                <div className="ln-meta">
                  {diagnostics.errors.length === 0 ? 'none in this session' : `last ${diagnostics.errors.length} lines of the event log · `}
                  {diagnostics.errors.length > 0 && (
                    <button type="button" className="ln-link" onClick={() => setShowErrors((v) => !v)}>{showErrors ? 'hide' : 'view'}</button>
                  )}
                </div>
              </div>
              <Switch checked={withErrors && withSystem} onChange={setWithErrors} title="Recent errors" />
            </div>
            {showErrors && <pre className="ln-pre">{diagnostics.errors.join('\n')}</pre>}
            <span className="ln-meta" style={{ marginTop: 8 }}>
              Your board, tasks and notes are never added. GitHub opens a filled-in issue; no GitHub account? Send it by email
              to {FEEDBACK_EMAIL}. Nothing is sent until you post or send it.
            </span>
          </div>
        </div>

        <div className="ln-row" style={{ padding: '16px 24px 24px', gap: 8, boxShadow: 'inset 0 1px 0 var(--paper-3)' }}>
          <button type="button" className="ln-btn ln-btn--sm" onClick={copy} data-testid="feedback-copy" style={ICON_BTN}>{copied ? <><Ico d="M5 12.5l4.5 4.5L19 7.5" />Copied</> : <><Ico d="M9 9h10v11H9zM5 15V4h10" />Copy diagnostics</>}</button>
          <span style={{ flex: 1 }} />
          <button type="button" className="ln-btn ln-btn--sm ln-btn--line" onClick={email} data-testid="feedback-email" title={`Opens your mail app with an email to ${FEEDBACK_EMAIL}`} style={ICON_BTN}><Ico d="M3.5 6h17v12h-17zM4 7l8 6 8-6" />Send by email</button>
          <button type="button" className="ln-btn ln-btn--sm ln-btn--primary" onClick={send} data-testid="feedback-send" style={ICON_BTN}>Continue on GitHub<Ico d="M14 4h6v6M20 4l-8 8M18 14v5H5V6h5" /></button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
