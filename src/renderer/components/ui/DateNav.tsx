// Where you are in time, as one control (window-frame.md, "Two lines at most"):
// ‹ label › in a single pill at the header's control height, the same in the
// Clock and every Calendar view. Today is a separate chip, shown only when away.
import type { ReactNode } from 'react';
import { LineGlyph } from './LineGlyph';

export interface DateNavProps {
  label: ReactNode;
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
  testIds?: { prev?: string; next?: string; label?: string };
  /** Shown on the label (e.g. how to pick another day). */
  title?: string;
  /** A tight header has no room for Today: the label itself goes back (and says so in its colour). */
  onLabel?: () => void;
}

export function DateNav({ label, onPrev, onNext, prevLabel, nextLabel, testIds, title, onLabel }: DateNavProps) {
  return (
    <span className="k-datenav nodrag" role="group" aria-label="Date" onMouseDown={(e) => e.stopPropagation()}>
      <button type="button" className="k-datenav__btn" data-testid={testIds?.prev} aria-label={prevLabel} title={prevLabel} onClick={onPrev}>
        <LineGlyph name="chevronLeft" size={12} />
      </button>
      {onLabel ? (
        <button type="button" className="k-datenav__label kw-range__label is-away" data-testid={testIds?.label} title="Back to today" onClick={onLabel}>{label}</button>
      ) : (
        <span className="k-datenav__label kw-range__label" data-testid={testIds?.label} title={title}>{label}</span>
      )}
      <button type="button" className="k-datenav__btn" data-testid={testIds?.next} aria-label={nextLabel} title={nextLabel} onClick={onNext}>
        <LineGlyph name="chevron" size={12} />
      </button>
    </span>
  );
}
