/**
 * Owner, 2026-12-12: nothing in the Health window may be cut at the frame's
 * narrowest width (240 px). Under 280 px: the day row's "Today" gives way
 * while today is shown; a range row with its own switch drops its label; row
 * labels may take two lines; a chart's key wraps under its title; the coach
 * box keeps only this week's block length; the Now strip's watch is smaller
 * and a long name wraps. Short plots draw a compact chart instead of nothing.
 * jsdom has no container queries or layout, so this reads the rules; the
 * window was walked in the preview (every view at 240x392, 240x300, 260x474,
 * 300x392, 340x392, 430x300, 430x474, 540x700, 900x620: nothing cut or past
 * the edge).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const DIR = join(__dirname, '../../../src/renderer/components/nodes/HealthNode');
const css = readFileSync(join(DIR, 'health.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const charts = readFileSync(join(DIR, 'V4Charts.tsx'), 'utf8');
const narrow = [...css.matchAll(/@container hw \(max-width: 279px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');

describe('the narrowest Health window: nothing cut', () => {
  it('the rows give way in order instead of running past the edge', () => {
    expect(narrow).toMatch(/\.hw-root > \.hw-range > \.kw-btn\[aria-pressed='true'\] \{ display: none; \}/);
    expect(narrow).toMatch(/\.hw-root > \.hw-range:has\(> \.kw-views\) > \.kw-range__label \{ display: none; \}/);
    expect(narrow).toMatch(/\.kw-range__label \{ white-space: normal; min-width: 0; flex-shrink: 1;/);
    expect(narrow).toMatch(/\.hw-count-x \{ display: none; \}/);
  });

  it('a chart\'s key wraps under its title; the coach box keeps this week; the strip\'s watch is smaller', () => {
    expect(narrow).toMatch(/\.hw-ph \{ height: auto; min-height: 28px; flex-wrap: wrap;/);
    expect(narrow).toMatch(/\.hw-chartpan, \.hw-p-list, \.hw-next \{ grid-template-rows: auto minmax\(0, 1fr\); \}/);
    expect(narrow).toMatch(/\.hw-cb \.hw-abs > i:not\(\.now\) \{ display: none; \}/);
    expect(narrow).toMatch(/\.hw-strip > \.hw-strip-air \{ width: 56px;/);
    expect(css).toMatch(/\.hw-strip \.hw-who b \{ overflow-wrap: anywhere; \}/);
  });

  it('short plots draw a compact chart (bars and traces) instead of an empty pane', () => {
    expect(charts.match(/const compact = H <= 72;/g)).toHaveLength(2);
    expect(charts).not.toMatch(/H > 60/);
    expect(charts.match(/W > 0 && H > 28/g)!.length).toBeGreaterThanOrEqual(2);
  });
});
