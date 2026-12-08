// @vitest-environment jsdom
// Owner, 2026-12-08: "this menu is very bugged, changing colour snapping". The
// knob stays where you put it while the picker is open, stops at the edge of
// the shaded too-dark area instead of jumping after you let go, a grey keeps
// its hue, and the preview follows the knob.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { AccentPicker, darkZone, hexToHsv, hsvToHex, minReadableV, readableHsv } from '../../../src/renderer/components/TopBar/AccentPicker';
import { accentProblem, loadAccent, saveAccent } from '../../../src/renderer/themes/accent';

afterEach(() => { cleanup(); localStorage.clear(); });

describe('readableHsv', () => {
  it('keeps a readable colour as it is', () => {
    const c = hexToHsv('#a84bed');
    expect(readableHsv(c).moved).toBe(false);
  });
  it('raises the brightness of a dark colour to the edge, keeping hue and colour', () => {
    const r = readableHsv({ h: 270, s: 0.7, v: 0.2 });
    expect(r.moved).toBe(true);
    expect(r.hsv.h).toBe(270);
    expect(r.hsv.s).toBe(0.7);
    expect(accentProblem(hsvToHex(r.hsv))).toBeNull();
    expect(r.hsv.v).toBeCloseTo(minReadableV(270, 0.7), 6);
  });
  it('a hue too dark even at full brightness (deep blue) gives up colour instead', () => {
    const r = readableHsv({ h: 240, s: 1, v: 1 });
    expect(r.hsv.v).toBe(1);
    expect(r.hsv.s).toBeLessThan(1);
    expect(accentProblem(hsvToHex(r.hsv))).toBeNull();
  });
  it('the shaded area covers the bottom of the field and follows the hue', () => {
    expect(darkZone(270).area.startsWith('0,100 ')).toBe(true);
    expect(darkZone(60).edge).not.toBe(darkZone(240).edge);
  });
});

describe('dragging in the picker', () => {
  const open = () => {
    const ui = render(<AccentPicker />);
    fireEvent.click(ui.getByTestId('settings-accent-open'));
    const field = ui.getByTestId('settings-accent-field');
    field.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
    (field as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
    return { ...ui, field };
  };

  it('stops at the edge of the dark area and lets go exactly there (no jump)', () => {
    const { field, getByTestId } = open();
    act(() => { fireEvent.pointerDown(field, { clientX: 70, clientY: 10, pointerId: 1 }); });
    act(() => { field.dispatchEvent(new MouseEvent('pointermove', { clientX: 70, clientY: 98 }) as unknown as PointerEvent); });
    const knobTop = parseFloat((field.querySelector('.ap-knob') as HTMLElement).style.top);
    expect(knobTop).toBeLessThan(98); // held at the edge, not in the dark
    expect(field.getAttribute('aria-valuetext')).toMatch(/darkest readable shade/);
    act(() => { field.dispatchEvent(new MouseEvent('pointerup', {})); });
    const saved = loadAccent()!;
    expect(accentProblem(saved)).toBeNull();
    // After letting go the knob is still where it was.
    expect(parseFloat((field.querySelector('.ap-knob') as HTMLElement).style.top)).toBeCloseTo(knobTop, 3);
    expect(getByTestId('settings-accent-hex').getAttribute('value') ?? (getByTestId('settings-accent-hex') as HTMLInputElement).value).toBe(saved.toUpperCase());
  });

  it('a change made elsewhere (Reset, the terminal) is followed', () => {
    const { getByTestId } = open();
    act(() => { saveAccent('#6aa8ff'); });
    expect((getByTestId('settings-accent-hex') as HTMLInputElement).value).toBe('#6AA8FF');
  });
});
