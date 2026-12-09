// @vitest-environment jsdom
// Owner, 2026-12-09: "I hate the way the UI shows all the sounds … a list that
// is expandable and not shown all the time".
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SoundSection } from '../../../src/renderer/components/TopBar/SoundSection';
import { SOUND_MOMENTS } from '../../../src/renderer/sfx/soundPacks';

afterEach(cleanup);

describe('Settings › Sounds: Hear each sound', () => {
  it('is one closed row that opens a list with a play button per sound', () => {
    const { getByTestId, queryByTestId } = render(<SoundSection />);
    const toggle = getByTestId('settings-sound-try-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(queryByTestId('settings-sound-try')).toBeNull();
    fireEvent.click(toggle);
    const list = getByTestId('settings-sound-try');
    expect(list.querySelectorAll('li')).toHaveLength(SOUND_MOMENTS.length);
    expect(list.querySelector('button')!.getAttribute('aria-label')).toMatch(/^Play: /);
  });
});
