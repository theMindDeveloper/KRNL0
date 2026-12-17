import { describe, it, expect } from 'vitest';
import { randomFillSync } from 'crypto';
import { uuidFrom } from '../../../src/web/ids';

describe('ids on a plain http page', () => {
  it('are version 4 UUIDs, and different', () => {
    const made = Array.from({ length: 200 }, () => uuidFrom((b) => randomFillSync(b)));
    for (const id of made) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(made).size).toBe(200);
  });
});
