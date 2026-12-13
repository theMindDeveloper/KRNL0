// Milestone notice in the app (launch-experience.md F20, F22), as designed:
// a small card bottom right — a badge with the number, one line, one sub
// line — and Save image · Copy · Not now. "See card" opens the share window
// with the full-size image. Nothing leaves the app unless the user saves or
// copies the image.

import { useEffect, useState } from 'react';
import { Z } from '../ui/layers';
import { closeMilestone, openShare, useLaunchStore } from '../../launch/launchStore';
import { milestoneLine } from '../../launch/milestones';
import { cardFileName, drawMilestoneCard } from '../../launch/milestoneCard';
import { copyCard, saveCard } from './ShareDialog';
import { Burst } from '../DayMoments/scenes';
import '../DayMoments/dayMoments.css';

export function MilestoneNotice() {
  const m = useLaunchStore((s) => s.milestone);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCanvas(null);
    setCopied(false);
    if (!m) return;
    let live = true;
    void drawMilestoneCard(m).then((c) => { if (live) setCanvas(c); });
    return () => { live = false; };
  }, [m]);

  if (!m) return null;
  const { title, sub } = milestoneLine(m);
  const streak = m.kind === 'streak';

  // Owner, 2026-12-08: an overhaul — the same frame as the day cards: the
  // badge, one line and a sub line, a close button in the corner, then the
  // actions as buttons (no underlined link, no "Not now" text button).
  return (
    <div className={`ln-toast dm-mile${streak ? ' is-streak' : ''}`} role="status" data-testid="milestone-notice" style={{ zIndex: Z.notice }}>
      <div className="dm-mile__top">
        <button type="button" className={streak ? 'dm-burst is-streak' : 'dm-burst'} onClick={() => openShare(m)} title="See the card" aria-label={`See the ${title} card`}>
          <Burst m={m} />
          <span className="dm-burst__n">{m.value}</span>
        </button>
        <div className="dm-mile__text">
          <div className="dm-mile__title">{title}</div>
          <div className="dm-mile__sub">{sub}</div>
        </div>
        <button type="button" aria-label="Close" className="dm-x" onClick={closeMilestone} data-testid="milestone-close">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div className="dm-mile__actions">
        <button type="button" className="ln-btn ln-btn--sm ln-btn--primary" disabled={!canvas} onClick={() => { if (canvas) saveCard(canvas, cardFileName(m)); }} data-testid="milestone-save">
          Save image
        </button>
        <button type="button" className="ln-btn ln-btn--sm ln-btn--line" disabled={!canvas} onClick={() => { if (canvas) void copyCard(canvas).then(setCopied); }}>
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" className="ln-btn ln-btn--sm ln-btn--line" onClick={() => openShare(m)}>See card</button>
      </div>
    </div>
  );
}
