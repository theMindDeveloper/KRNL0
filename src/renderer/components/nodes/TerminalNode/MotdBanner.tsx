// MotdBanner — React-rendered MOTD that sits above the xterm body.
//
// Rationale: writing the MOTD as ANSI bytes to xterm is fragile on Windows.
// PowerShell + PSReadLine emit screen-clearing escape sequences during
// initialization, which wipe any banner the renderer pre-wrote. Rendering
// the banner as React keeps it outside the shell's reach: PowerShell can
// clear xterm all it wants, the banner stays.
//
// Layout: positioned between `.term-head` and `.term-body`, full width,
// dark background to match the terminal. Auto-collapses to a one-line
// compact form when the container is too short for the multi-line logo.



export interface MotdBannerProps {
  version: string;
  sessionId: string | null;
  /** Bound observed height of the parent terminal body in px. */
  bodyHeightPx?: number;
}

/**
 * One quiet line above the shell (owner, 2026-12-10: the block logo and its
 * lines "look extremely ugly"): the app and its version, and the one command
 * that shows every other. No rule under it; the shell starts right below.
 */
export function MotdBanner({ version, sessionId }: MotdBannerProps) {
  const sid8 = sessionId ? sessionId.slice(0, 8) : '';
  return (
    <div className="term-motd" data-testid="term-motd" title={sid8 ? `Session ${sid8}` : undefined}>
      <span className="term-motd__name">KRNL0</span>
      <span className="term-motd__dim">{version}</span>
      <span className="term-motd__dim">·</span>
      <span className="term-motd__dim">type</span>
      <span className="term-motd__cmd">krnl help</span>
      <span className="term-motd__dim">to see what the app can do from here</span>
    </div>
  );
}
