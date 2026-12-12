// @vitest-environment jsdom
/**
 * Owner, 2026-12-12: in a narrow Health window the device card ran past the
 * right edge, cut its values and buttons, and drew the email on top of its
 * label. The cards over the window stay inside it at every size down to the
 * frame's minimum (240 px): the scrim's track never grows past the window
 * body, the card is at most its size (scrolling inside only when it cannot
 * fit), a row's value wraps under its label, an email is cut in the middle,
 * and the footer buttons share the width or stack. jsdom has no layout, so
 * this reads the rules and the markup; the boxes were measured in the preview
 * at 240x392, 240x300, 340x392, 430x300, 430x474, 540x700 and 900x620.
 */
import { afterEach, describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { cleanup, render } from '@testing-library/react';
import { MidEllipsis } from '../../../src/renderer/components/nodes/HealthNode/index';

const css = readFileSync(join(__dirname, '../../../src/renderer/components/nodes/HealthNode/health.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
afterEach(() => cleanup());

describe('the cards over the Health window fit inside it', () => {
  it('the scrim\'s one track never grows past the window body; the card is at most its width and height', () => {
    expect(css).toMatch(/\.hw-root \.hw-scrim \{ grid-template-columns: minmax\(0, 1fr\); grid-template-rows: minmax\(0, 1fr\);/);
    expect(css).toMatch(/\.hw-root \.hw-card \{[^}]*width: min\(360px, 100%\); max-width: 100%; max-height: 100%; min-width: 0;/);
    expect(css).toMatch(/\.hw-root \.hw-card, \.hw-card \.hw-block \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  });

  it('a row\'s value wraps under its label instead of overlapping it; buttons share the width or stack', () => {
    expect(css).toMatch(/\.hw-card \.hw-line \{ display: flex; flex-wrap: wrap;/);
    // a long subtitle wraps beside its icon, never drops below it (health-server-sync F21: measured at 240, 285 and 430 px)
    expect(css).toMatch(/\.hw-card \.hw-line > span:nth-child\(2\) \{ flex: 1 1 8em; min-width: 0; \}/);
    expect(css).toMatch(/\.hw-card \.hw-line > :nth-child\(n \+ 3\) \{ margin-left: auto;/);
    expect(css).toMatch(/\.hw-card \.hw-pair \{ grid-template-columns: repeat\(auto-fit, minmax\(120px, 1fr\)\); \}/);
  });

  it('an email is cut in the middle: its start shortens, "@gmail.com" stays whole', () => {
    const { container } = render(<MidEllipsis text="a.student.with.a.long.name@gmail.com" />);
    expect(container.querySelector('.hw-mid-a')!.textContent).toBe('a.student.with.a.long.name');
    expect(container.querySelector('.hw-mid-b')!.textContent).toBe('@gmail.com');
    expect(css).toMatch(/\.hw-mid-a \{ min-width: 1\.5em; overflow: hidden; text-overflow: ellipsis; \}/);
    expect(css).toMatch(/\.hw-mid-b \{ flex: none; \}/);
  });
});
