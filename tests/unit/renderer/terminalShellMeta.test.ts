// The Terminal header's facts come from the shell itself (owner, 2026-12-10):
// the prompt reports its folder with OSC 7 (bin/krnl-init.ps1), which also marks
// the end of a command; Enter at a prompt marks the start of one.
import { describe, it, expect } from 'vitest';
import { cwdFromOsc7, folderName, startTerminalSession, type TermMeta } from '../../../src/renderer/components/nodes/TerminalNode/session';

describe('shell folder from OSC 7', () => {
  it('reads Windows and POSIX paths', () => {
    expect(cwdFromOsc7('file://localhost/C:/Users/you/krnl0')).toBe('C:/Users/you/krnl0');
    expect(cwdFromOsc7('file://mac.local/Users/you/My%20Notes')).toBe('/Users/you/My Notes');
    expect(cwdFromOsc7('nonsense')).toBeNull();
  });
  it('names the last folder', () => {
    expect(folderName('C:/Users/you/krnl0')).toBe('krnl0');
    expect(folderName('C:\\Users\\you\\Documents\\')).toBe('Documents');
    expect(folderName(null)).toBe('');
  });
});

describe('busy while a command runs', () => {
  it('Enter at a prompt is busy; the next prompt is idle; restart starts a new shell', async () => {
    let osc: ((d: string) => boolean) | null = null;
    let input: ((d: string) => void) | null = null;
    const metas: TermMeta[] = [];
    let created = 0;
    let restart: (() => void) | null = null;
    const term = {
      cols: 80, rows: 24, write: () => undefined, focus: () => undefined,
      onData: (h: (d: string) => void) => { input = h; return { dispose: () => undefined }; },
      parser: { registerOscHandler: (_n: number, cb: (d: string) => boolean) => { osc = cb; return { dispose: () => undefined }; } },
    };
    const fit = { fit: () => undefined, proposeDimensions: () => ({ cols: 80, rows: 24 }) };
    const krnl = {
      ptyCreate: async () => { created += 1; return { sessionId: `s${created}`, motd: '', cwd: 'C:/start' }; },
      ptyWrite: () => undefined, ptyResize: () => undefined, ptyKill: () => undefined,
      onPtyData: () => () => undefined, onPtyExit: () => () => undefined,
    };
    await startTerminalSession({
      term, fit, krnl, onCommand: () => undefined, setSessionId: () => undefined, isCancelled: () => false,
      onMeta: (m) => metas.push(m), setRestart: (fn) => { restart = fn; },
    });
    expect(metas.at(-1)?.cwd).toBe('C:/start');
    osc!('file://localhost/C:/Users/you/krnl0');
    expect(metas.at(-1)).toMatchObject({ cwd: 'C:/Users/you/krnl0', busy: false });
    input!('krnl todo list\r');
    expect(metas.at(-1)?.busy).toBe(true);
    osc!('file://localhost/C:/Users/you/krnl0');
    expect(metas.at(-1)?.busy).toBe(false);
    restart!();
    await new Promise((r) => setTimeout(r, 0));
    expect(created).toBe(2);
  });
});
