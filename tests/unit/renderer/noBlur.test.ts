// Owner, 2026-12-08: "remove the blur effect" — nothing in the app is blurred:
// no blur filter and no blurred backdrop (panels are solid, scrims only dim).
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.(css|tsx?)$/.test(n) ? [p] : []; });
}

describe('no blur effect anywhere', () => {
  it('no blur() filter and no backdrop filter in the renderer', () => {
    const offenders: string[] = [];
    for (const f of files('src/renderer')) {
      const src = readFileSync(f, 'utf8');
      if (/blur\(\s*\d/.test(src)) offenders.push(f + ': blur()');
      if (/backdrop-filter:\s*(?!none)[a-z]/i.test(src) || /backdropFilter:\s*'(?!none)/.test(src)) offenders.push(f + ': backdrop filter');
    }
    expect(offenders).toEqual([]);
  });
});
