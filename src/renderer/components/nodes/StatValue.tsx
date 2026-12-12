// A stat card's value, set like a timer readout (window-frame.css .kw-stat__v): the digits large
// and condensed, the units and words between them ("h", "min", "of", "–") small beside them.
import type { ReactNode } from 'react';
// the readout's face in every look: Roboto Flex with its width axis (the narrow, heavy digits)
import '@fontsource-variable/roboto-flex/wdth.css';

export function StatValue({ children }: { children: ReactNode }): JSX.Element {
  if (typeof children !== 'string' || !/\d/.test(children)) return <>{children}</>;
  const parts = children.split(/(\d+(?:[.,]\d+)?)/).filter((p) => p !== '');
  return <>{parts.map((p, i) => (/\d/.test(p) ? <span key={i}>{p}</span> : <small key={i}>{p.trim() || p}</small>))}</>;
}
