// Tonal's Timer (owner, 2026-12-09: "a more rounded timer specific for the
// tonal theme"): round, soft figures in a still, soft pill. Nothing in it
// moves but the figures (owner, same day: a ring filling with the minute and a
// blinking colon were "just too much"). Sized in em, so it follows the Timer's
// font size and fits its window like the typed figures do.

export function PillTime({ text }: { text: string; blink?: boolean }): JSX.Element {
  const [head, ...rest] = text.split(':');
  return (
    <span
      data-testid="pomo-pill"
      style={{
        // Nunito's figures sit 0.025em above the middle of a 1em line (measured with the canvas:
        // ink 0.72em tall on a baseline at 0.83em), so the top gets that much more room.
        display: 'inline-flex', alignItems: 'center', padding: '0.105em 0.4em 0.055em',
        // No backing behind the figures (owner, 2026-12-10: "the white thing behind it"): the time stands on the window.
        borderRadius: 999, background: 'transparent',
        fontFamily: "'Nunito Variable', 'Nunito', var(--font-clock)", fontWeight: 640, letterSpacing: '-0.01em',
      }}
    >
      <span>{head}</span>
      {rest.map((part, i) => (
        <span key={i} style={{ display: 'inline-flex' }}>
          <span data-testid={i === rest.length - 1 ? 'pomo-colon' : 'pomo-colon-h'} style={{ margin: '0 0.04em', opacity: 0.55, transform: 'translateY(-0.11em)' /* the colon's middle sits 0.11em under the figures' */ }}>:</span>
          <span>{part}</span>
        </span>
      ))}
    </span>
  );
}
