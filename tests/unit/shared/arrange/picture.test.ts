import { describe, it, expect } from 'vitest';
import { applyPlan, boxesOf, drawBoard, parsePlan, type ABoard } from '../../../../src/shared/arrange';
import { emptyBoard, habit } from './boards';

const made = (): ABoard => {
  const p = parsePlan({ topics: [{ title: 'R&D <b>', color: 'teal', tasks: [{ text: 'Read "one"' }, { text: 'Sum up', after: ['Read "one"'] }] }, { title: 'Later' }], habits: ['Gym'] });
  if (!p.ok) throw new Error(p.errors.join());
  const r = applyPlan(emptyBoard([habit({ id: 'h1', name: 'Gym' })]) as never, p.plan);
  if (!r.ok) throw new Error(r.errors.join());
  return r.board;
};

describe('the board as a picture (F11)', () => {
  it('draws every frame, card and wire, and no text can break out of it', () => {
    const { svg, w, h } = drawBoard(made());
    for (const t of ['R&amp;D &lt;b&gt;', 'Read &quot;one&quot;', 'Sum up', 'Later', 'Gym', 'Habits window']) expect(svg).toContain(t);
    expect(svg).not.toContain('<b>');
    expect(svg.match(/<path /g)).toHaveLength(1);
    expect(w).toBeGreaterThan(1240);
    expect(h).toBeGreaterThan(300);
    // Near enough to read: not the whole row of windows.
    expect(w).toBeLessThan(2200);
  });
  it('one frame alone is closer', () => {
    const b = made();
    const frame = b.nodes.find((n) => n.kind === 'frame')!.id;
    const one = drawBoard(b, {}, frame);
    expect(one.svg).not.toContain('Later');
    expect(one.h).toBeLessThan(drawBoard(b).h);
  });
  it('an empty board is its windows', () => {
    expect(drawBoard(emptyBoard([]) as never).svg).toContain('Todos window');
  });
  it('says where everything is, from top to bottom', () => {
    const at = boxesOf(made());
    expect(at.windows.map((x) => x.name)).toContain('Habits');
    const a = at.items.find((i) => i.name === 'Read "one"')!; const z = at.items.find((i) => i.name === 'Sum up')!;
    expect(z.x).toBeGreaterThan(a.x + a.w);
    expect([...at.items].sort((p, q) => p.y - q.y || p.x - q.x)).toEqual(at.items);
  });
});
