// @vitest-environment jsdom
// Owner, 2026-12-08: Settings › Appearance › Font — the app's words in any
// font on this computer; `krnl theme font <name|default>`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { appFontCss, applyAppFont, cleanFontFamily, loadAppFont, saveAppFont } from '../../../src/renderer/themes/appFont';
import { FontPicker } from '../../../src/renderer/components/TopBar/FontPicker';
import { SysParser } from '../../../src/sys/parser';

afterEach(() => { cleanup(); localStorage.clear(); document.getElementById('krnl-user-font')?.remove(); vi.unstubAllGlobals(); });

describe('font names', () => {
  it('keeps real family names and refuses anything that could break the CSS', () => {
    expect(cleanFontFamily('  Segoe   UI ')).toBe('Segoe UI');
    expect(cleanFontFamily("Gill Sans MT (Bold) & Co.")).toBe("Gill Sans MT (Bold) & Co.");
    expect(cleanFontFamily('Noto Sans 日本語')).toBe('Noto Sans 日本語');
    expect(cleanFontFamily('x;}body{color:red')).toBeNull();
    expect(cleanFontFamily('"Arial"')).toBeNull();
    expect(cleanFontFamily('')).toBeNull();
    expect(cleanFontFamily('a'.repeat(81))).toBeNull();
  });
  it('sets the words, never the numbers, and wins over a style\'s own font', () => {
    const css = appFontCss('Segoe UI');
    expect(css).toContain('--font-sans:"Segoe UI"');
    expect(css).toContain('--font-read:"Segoe UI"');
    expect(css).not.toContain('--font-mono');
    expect(css).toContain('!important');
    expect(appFontCss(null)).toBe('');
  });
});

describe('saving and applying', () => {
  it('saves on this device, writes the stylesheet, and Default removes it', () => {
    expect(saveAppFont('Segoe UI')).toBeNull();
    expect(loadAppFont()).toBe('Segoe UI');
    expect(document.getElementById('krnl-user-font')?.textContent).toContain('"Segoe UI"');
    expect(saveAppFont('bad;name')).not.toBeNull();
    expect(loadAppFont()).toBe('Segoe UI');
    saveAppFont(null);
    expect(loadAppFont()).toBeNull();
    expect(document.getElementById('krnl-user-font')).toBeNull();
    applyAppFont();
    expect(document.getElementById('krnl-user-font')).toBeNull();
  });
});

describe('the picker', () => {
  it('lists the computer\'s fonts, filters as you type, and picks one', async () => {
    vi.stubGlobal('queryLocalFonts', async () => [{ family: 'Segoe UI' }, { family: 'Arial' }, { family: 'Arial' }, { family: 'Cascadia Code' }]);
    const { getByTestId, queryByTestId, findByTestId } = render(<FontPicker />);
    expect(getByTestId('settings-font-open').querySelector('span')!.textContent).toBe('Default');
    fireEvent.click(getByTestId('settings-font-open'));
    const arial = await findByTestId('settings-font-Arial');
    // The name is in the app's font (a symbol font would garble it); the font shows in a small sample.
    expect(arial.querySelector('.fp-row__name')!.textContent).toBe('Arial');
    expect(arial.querySelector<HTMLElement>('.fp-sample')!.style.fontFamily).toContain('Arial');
    fireEvent.change(getByTestId('settings-font-search'), { target: { value: 'seg' } });
    expect(queryByTestId('settings-font-Arial')).toBeNull();
    await act(async () => { fireEvent.click(getByTestId('settings-font-Segoe UI')); });
    expect(loadAppFont()).toBe('Segoe UI');
    expect(getByTestId('settings-font-open').querySelector('span')!.textContent).toBe('Segoe UI');
  });

  it('when the system does not share its fonts, a typed name is used', async () => {
    const { getByTestId, findByText } = render(<FontPicker />);
    fireEvent.click(getByTestId('settings-font-open'));
    await findByText(/did not share its font list/);
    fireEvent.change(getByTestId('settings-font-search'), { target: { value: 'Consolas' } });
    await act(async () => { fireEvent.keyDown(getByTestId('settings-font-search'), { key: 'Enter' }); });
    expect(loadAppFont()).toBe('Consolas');
  });
});

describe('krnl theme font', () => {
  it('takes a name with spaces', () => {
    expect(SysParser.parse(['theme', 'font', 'Segoe', 'UI'])).toMatchObject({ kind: 'theme', sub: 'font', value: 'Segoe UI' });
    expect(SysParser.parse(['theme', 'font', 'default'])).toMatchObject({ kind: 'theme', sub: 'font', value: 'default' });
  });
});

describe('the list rows', () => {
  it('never shrink into each other: a fixed 32 px row that does not shrink in the scrolling list', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/renderer/styles/launch.css', 'utf8');
    const rule = css.slice(css.indexOf('.fp-row {'), css.indexOf('}', css.indexOf('.fp-row {')));
    expect(rule).toMatch(/flex: 0 0 32px/);
    expect(rule).toMatch(/height: 32px/);
    expect(rule).toMatch(/font-family: var\(--font-read\)/);
  });
});
