/** The arrange engine (docs/06-requirements/canvas-arrange.md). */
import { describe, expect, it } from 'vitest';
import { applyPlan, BAR_GAP, BAR_MIN_W, checkBoard, parsePlan, placeNew, readBoard, roomWords, takeOut, tidyBoard, type ABoard, type ANode } from '../../../../src/shared/arrange';
import { layoutSteps, withoutCircles, type Wire } from '../../../../src/shared/arrange/steps';
import { boxOf, drawnMotherBoxes } from '../../../../src/shared/spawnPlace';
import { emptyBoard, event, frame, habit, lane, messyBoard, note, rng, task, wire } from './boards';

const now = (): Date => new Date('2026-12-17T09:00:00');
let n = 0;
const uuid = (): string => `u${String(++n).padStart(6, '0')}`;
const opts = { now, uuid };
const run = (board: ABoard, json: unknown): ABoard => {
  const p = parsePlan(json);
  if (!p.ok) throw new Error(p.errors.join('\n'));
  const r = applyPlan(board, p.plan, opts);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.board;
};
const textOf = (x: ANode): string => String((x.state as { text?: string; label?: string }).text ?? (x.state as { label?: string }).label);
const by = (b: ABoard, text: string): { x: number; y: number; w: number; h: number; id: string } => {
  const hit = b.nodes.find((x) => !x.isMother && textOf(x) === text)!;
  return { ...boxOf(hit), id: hit.id };
};
const mid = (b: { y: number; h: number }): number => b.y + b.h / 2;

describe('steps', () => {
  const card = (id: string) => ({ id, w: 220, h: 120 });
  it('one, three at the same time, then one: columns centred on each other (the owner’s picture)', () => {
    const s = layoutSteps(['math', 'B', 'A', 'C', 'sum'].map(card), [['math', 'B'], ['math', 'A'], ['math', 'C'], ['B', 'sum'], ['A', 'sum'], ['C', 'sum']]);
    expect([...s.column.entries()]).toEqual([['math', 0], ['B', 1], ['A', 1], ['C', 1], ['sum', 2]]);
    expect(s.at.get('B')).toEqual({ x: 300, y: 0 });
    expect(s.at.get('A')).toEqual({ x: 300, y: 160 });
    expect(s.at.get('C')).toEqual({ x: 300, y: 320 });
    expect(s.at.get('math')).toEqual({ x: 0, y: 160 });
    expect(s.at.get('sum')).toEqual({ x: 600, y: 160 });
  });
  it('a plain chain is one level line', () => {
    const s = layoutSteps(['a', 'b', 'c', 'd'].map(card), [['a', 'b'], ['b', 'c'], ['c', 'd']]);
    expect([...s.at.values()].map((p) => p.y)).toEqual([0, 0, 0, 0]);
  });
  it('orders a column so that wires do not cross', () => {
    const s = layoutSteps(['a', 'b', 'c', 'x', 'y', 'z'].map(card), [['a', 'z'], ['b', 'y'], ['c', 'x']]);
    expect(s.at.get('z')!.y).toBe(s.at.get('a')!.y);
    expect(s.at.get('x')!.y).toBe(s.at.get('c')!.y);
  });
  it('nine lectures before one summary are a block of three rows, not a tower; four stay under each other', () => {
    const many = (n: number) => { const ids = Array.from({ length: n }, (_, i) => `l${i}`); return layoutSteps([...ids, 'sum'].map((id) => ({ id, w: 220, h: 120 })), ids.map((id) => [id, 'sum'] as const)); };
    const nine = many(9);
    expect(nine.h).toBe(3 * 120 + 2 * 40);
    // In reading order, and all in the first column of the story.
    expect([nine.at.get('l0')!, nine.at.get('l1')!, nine.at.get('l3')!].map((p) => [p.x, p.y])).toEqual([[0, 0], [260, 0], [0, 160]]);
    expect(nine.column.get('l8')).toBe(0);
    expect(nine.at.get('sum')!.x).toBe(3 * 220 + 2 * 40 + 80);
    expect(nine.at.get('sum')!.y).toBe(160);
    expect(many(4).at.get('l3')!.x).toBe(0);
  });
  it('a wire past a column gets a lane: the card in between makes room', () => {
    const s = layoutSteps(['a', 'b', 'c'].map(card), [['a', 'b'], ['b', 'c'], ['a', 'c']]);
    const line = s.at.get('a')!.y + 60;
    const b = s.at.get('b')!.y;
    expect(b + 120 <= line - 10 || b >= line + 10).toBe(true);
  });
  it('a circle is opened at the same wire every time and never hangs', () => {
    const w: Wire[] = [['a', 'b'], ['b', 'c'], ['c', 'a'], ['c', 'd'], ['d', 'd']];
    const first = withoutCircles(['a', 'b', 'c', 'd'], w);
    expect(first.back).toEqual([['c', 'a'], ['d', 'd']]);
    expect(withoutCircles(['a', 'b', 'c', 'd'], w)).toEqual(first);
    expect(layoutSteps(['a', 'b', 'c', 'd'].map(card), w).column.get('d')).toBe(3);
  });
});

describe('a plan', () => {
  const uni = {
    topics: [
      { title: 'GenAI', color: 'lilac', tasks: [{ text: 'Watch lecture 4', min: 60 }, { text: 'Do exercise 4', after: ['Watch lecture 4'] }] },
      { title: 'Frontend', color: 'cyan', tasks: [{ text: 'Study math' }, ...['B', 'A', 'C'].map((c) => ({ text: `Read chapter ${c}`, after: ['Study math'] })), { text: 'Summarize notes', after: ['Read chapter B', 'Read chapter A', 'Read chapter C'] }] },
      { title: 'Project management', note: 'Exam on 12 February', tasks: [{ text: 'Write report' }] },
      { title: 'KRNL0', tasks: [] },
    ],
    events: { title: 'Events', refs: ['Deadline', 'Kickoff'] },
    habits: ['Reading', 'Weight training'],
  };
  const seed = (): ABoard => emptyBoard([habit({ id: 'h1', name: 'Weight training' }), habit({ id: 'h2', name: 'Reading' }), event('e1', 'Kickoff', '2026-12-28'), event('e2', 'Deadline', '2026-12-20')]);

  it('makes the owner’s board: bars under each other, steps in columns, events by date, habits under Habits', () => {
    const b = run(seed(), uni);
    expect(checkBoard(b, opts)).toEqual([]);
    const bars = ['GenAI', 'Frontend', 'Project management', 'KRNL0', 'Events'].map((t) => by(b, t));
    for (const x of bars) { expect(x.x).toBe(-1400); expect(x.w).toBe(BAR_MIN_W); }
    bars.slice(1).forEach((x, i) => expect(x.y).toBe(bars[i]!.y + bars[i]!.h + BAR_GAP));
    expect(bars[0]!.y).toBe(600);
    expect(mid(by(b, 'Study math'))).toBe(mid(by(b, 'Summarize notes')));
    expect(by(b, 'Read chapter A').x).toBe(by(b, 'Read chapter C').x);
    const lanes = b.nodes.filter((x) => x.kind === 'habit.lane');
    const at = (h: string) => lanes.find((l) => (l.state as { habitId: string }).habitId === h)!.position;
    expect(at('e2').y).toBe(at('e1').y);
    expect(at('e2').x).toBeLessThan(at('e1').x);
    expect(at('h1').x).toBe(at('h2').x);
    // Frames know what is in them at once, with no window open.
    const front = b.nodes.find((x) => textOf(x) === 'Frontend')!;
    expect((front.state as { childIds: string[] }).childIds).toHaveLength(5);
  });
  it('the same plan again makes nothing new and moves nothing', () => {
    const b = run(seed(), uni);
    const again = run(b, uni);
    expect(again).toBe(b);
  });
  it('adds to a frame that is there: after what it waits for, and nothing that was there moves', () => {
    const b = run(seed(), uni);
    const c = run(b, { topics: [{ title: 'genai', tasks: [{ text: 'Hand in', after: ['Do exercise 4'] }] }] });
    const a = by(c, 'Hand in');
    expect(a.x).toBe(by(c, 'Do exercise 4').x + 300);
    expect(a.y).toBe(by(c, 'Do exercise 4').y);
    for (const x of b.nodes) expect(c.nodes.find((y) => y.id === x.id)!.position).toEqual(x.position);
    expect(checkBoard(c, opts)).toEqual([]);
  });
  it('one more thing to wait for joins the column under the others, which stay, and so does the step that waits', () => {
    const b = run(emptyBoard(), { topics: [{ title: 'SE', tasks: [{ text: 'Ch 1' }, { text: 'Ch 2' }, { text: 'Summary', after: ['Ch 1', 'Ch 2'] }] }] });
    const c = run(b, { topics: [{ title: 'SE', tasks: [{ text: 'Ch 3' }, { ref: 'Summary', after: ['Ch 3'] }] }] });
    for (const t of ['Ch 1', 'Ch 2', 'Summary']) expect(by(c, t)).toEqual(by(b, t));
    expect(by(c, 'Ch 3')).toMatchObject({ x: by(b, 'Ch 2').x, y: by(b, 'Ch 2').y + 160 });
    expect(checkBoard(c, opts)).toEqual([]);
  });
  it('a bar that grows down sends the bars under it down, whole, and says so', () => {
    const b = run(seed(), uni);
    const p = parsePlan({ topics: [{ title: 'Frontend', tasks: [{ text: 'Read chapter D', after: ['Study math'] }] }] });
    if (!p.ok) throw new Error('parses');
    const r = applyPlan(b, p.plan, opts);
    if (!r.ok) throw new Error('applies');
    const c = r.board;
    expect(checkBoard(c, opts)).toEqual([]);
    expect(roomWords(r.report.room)).toBe('"Frontend" grew; "Project management", "KRNL0" and "Events" moved down to make room.');
    expect(by(c, 'Read chapter D')).toMatchObject({ x: by(b, 'Read chapter C').x, y: by(b, 'Read chapter C').y + 160 });
    expect(by(c, 'KRNL0').y - by(b, 'KRNL0').y).toBe(160);
    expect(by(c, 'GenAI')).toEqual(by(b, 'GenAI'));
  });
  it('tasks with no order between them stand beside each other; with the free room used up they start a second row', () => {
    const b = run(emptyBoard(), { topics: [{ title: 'Uni', tasks: ['One', 'Two', 'Three'] }, { title: 'Other' }] });
    expect(new Set(['One', 'Two', 'Three'].map((t) => by(b, t).y)).size).toBe(1);
    const c = run(b, { topics: [{ title: 'Uni', tasks: ['Four'] }] });
    expect(by(c, 'Four')).toMatchObject({ x: by(b, 'One').x, y: by(b, 'One').y + 160 });
    expect(checkBoard(c, opts)).toEqual([]);
  });
  it('two topics may each have a "Read chapter 1", and `after` means the one in its own topic', () => {
    const p = { topics: ['A', 'B'].map((title) => ({ title, tasks: [{ text: 'Read chapter 1' }, { text: `Notes ${title}`, after: ['Read chapter 1'] }] })) };
    const b = run(emptyBoard(), p);
    expect(b.nodes.filter((x) => textOf(x) === 'Read chapter 1')).toHaveLength(2);
    const frameB = b.nodes.find((x) => textOf(x) === 'B')!;
    const e = b.edges.find((x) => x.to.nodeId === by(b, 'Notes B').id)!;
    expect((frameB.state as { childIds: string[] }).childIds).toContain(e.from.nodeId);
    expect(run(b, p)).toBe(b);
  });
  it('a loose task with that name is used, not made twice', () => {
    const base = emptyBoard();
    base.nodes.push(task('task-old', 1000, 2000, 'Buy paper'));
    const b = run(base, { topics: [{ title: 'Home', tasks: ['Buy paper', 'Clean desk'] }] });
    expect(b.nodes.filter((x) => textOf(x) === 'Buy paper')).toHaveLength(1);
    expect(by(b, 'Buy paper').x).toBeLessThan(0);
  });
  it('says everything that is wrong and makes nothing', () => {
    const p = parsePlan({ topics: [{ title: 'A', color: 'blurple', tasks: [{ min: 5 }, { text: 'x', when: 'tomorrow', aftr: [] }] }, {}] });
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.errors).toHaveLength(5);
    const q = parsePlan({ topics: [{ title: 'A', tasks: [{ text: 'x', after: ['z'] }, { text: 'y', after: ['x'] }, { text: 'z', after: ['y'] }, { text: 'q', after: ['nothing'] }] }] });
    if (!q.ok) throw new Error('parses');
    const r = applyPlan(emptyBoard(), q.plan, opts);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join('\n')).toMatch(/circle/);
      for (const name of ['"x"', '"y"', '"z"']) expect(r.errors.join('\n')).toContain(name);
      expect(r.errors.join('\n')).toContain('"nothing"');
    }
  });
  it('a date, a length and a kind reach the card and its Todo row', () => {
    const b = run(emptyBoard(), { topics: [{ title: 'A', tasks: [{ text: 'Talk', min: 45, when: '2026-12-19T14:00', kind: 'Uni' }] }] });
    const t = b.nodes.find((x) => textOf(x) === 'Talk')!;
    expect(t.state).toMatchObject({ plannedMin: 45, scheduledFor: '2026-12-19T14:00' });
    const todo = b.nodes.find((x) => x.kind === 'todo')!.state as { items: Array<Record<string, unknown>>; tagLibrary: Array<{ label: string }> };
    expect(todo.items[0]).toMatchObject({ text: 'Talk', tag: 'uni', tagSource: 'user', scheduledFor: '2026-12-19T14:00', taskNodeId: t.id });
    expect(todo.tagLibrary[0]!.label).toBe('Uni');
  });
  it('leaves what a person placed alone and goes around it', () => {
    const base = emptyBoard();
    base.nodes.push(note('mine', -1300, 700), task('own', -900, 1000));
    const b = run(base, uni.topics.length ? { topics: uni.topics } : {});
    expect(b.nodes.find((x) => x.id === 'mine')!.position).toEqual({ x: -1300, y: 700 });
    expect(b.nodes.find((x) => x.id === 'own')!.position).toEqual({ x: -900, y: 1000 });
    expect(checkBoard(b, opts)).toEqual([]);
  });
});

describe('adding never disturbs (rule 8)', () => {
  it('nothing inside a frame changes its place, nothing moves sideways, and what is not below a frame that grew stays', () => {
    for (let s = 1; s <= 120; s++) {
      const r = rng(s);
      const b = s % 3 ? tidyBoard(messyBoard(s, 24), opts).board : messyBoard(s, 24);
      const frames = b.nodes.filter((x) => x.kind === 'frame');
      const pick = <T,>(l: readonly T[]): T => l[Math.floor(r() * l.length)]!;
      const topics = [...new Set(frames)].slice(0, 2).map((f) => ({
        title: textOf(f),
        tasks: [`New A ${f.id}`, `New B ${f.id}`].map((text) => ({ text, ...(r() < 0.7 ? { after: [`t${Math.floor(r() * 24)}`] } : {}) })),
      }));
      const p = parsePlan({ topics: [...topics, { title: 'Brand new', tasks: ['x', { text: 'y', after: ['x'] }] }], habits: [pick(['Gym', 'Read'])] });
      if (!p.ok) throw new Error(p.errors.join());
      const res = applyPlan(b, p.plan, opts);
      if (!res.ok) throw new Error(res.errors.join());
      const at = new Map(res.board.nodes.map((x) => [x.id, x]));
      // Everything new got a place.
      for (const x of res.board.nodes) expect(Math.max(Math.abs(x.position.x), Math.abs(x.position.y))).toBeLessThan(100_000);
      const home = new Map(frames.flatMap((f) => ((f.state as { childIds: string[] }).childIds).map((c) => [c, f] as const)));
      const lowest = Math.min(...frames.filter((f) => boxOf(at.get(f.id)!).h > boxOf(f).h || boxOf(at.get(f.id)!).w > boxOf(f).w).map((f) => boxOf(f).y + boxOf(f).h));
      for (const x of b.nodes) {
        const y = at.get(x.id)!;
        expect(y.position.x).toBe(x.position.x);
        if (y.position.y !== x.position.y) {
          expect(y.position.y).toBeGreaterThan(x.position.y);
          expect(boxOf(home.get(x.id) && s % 3 ? home.get(x.id)! : x).y).toBeGreaterThanOrEqual(s % 3 ? lowest : -Infinity);
        }
        const f = home.get(x.id);
        if (f && s % 3) expect(y.position.y - at.get(f.id)!.position.y).toBe(x.position.y - f.position.y);
      }
    }
  });
});

describe('tidy, on boards thrown together', () => {
  const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
  it('leaves nothing wrong, and a second tidy moves nothing', () => {
    const bad: string[] = [];
    for (const s of seeds) {
      const t = tidyBoard(messyBoard(s, 6 + (s % 5) * 8), opts);
      const left = checkBoard(t.board, opts);
      if (left.length) bad.push(`${s}: ${left.map((p) => p.text).join(' | ')}`);
      const again = tidyBoard(t.board, opts);
      if (again.moved.length || again.board !== t.board) bad.push(`${s}: moves again ${again.moved.join(',')}`);
    }
    expect(bad).toEqual([]);
  });
  it('no card under a window or on another, every step right of what it waits for', () => {
    for (const s of seeds) {
      const b = tidyBoard(messyBoard(s, 20), opts).board;
      const cards = b.nodes.filter((x) => x.kind === 'todo.task' || x.kind === 'habit.lane').map((x) => ({ id: x.id, ...boxOf(x) }));
      const hit = (p: typeof cards[number], q: { x: number; y: number; w: number; h: number }) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
      const wins = drawnMotherBoxes(b.nodes);
      cards.forEach((p, i) => { for (const w of wins) expect(hit(p, w)).toBe(false); for (const q of cards.slice(i + 1)) expect(hit(p, q)).toBe(false); });
    }
  });
  it('cards that slipped, also over the edge of the next bar, go back into their own frame', () => {
    const plan = { topics: ['A', 'B', 'C', 'D'].map((t) => ({ title: t, tasks: [{ text: `${t}1` }, { text: `${t}2`, after: [`${t}1`] }, { text: `${t}3`, after: [`${t}1`] }, { text: `${t}4`, after: [`${t}2`, `${t}3`] }] })) };
    const good = run(emptyBoard(), plan);
    const members = (b: ABoard) => b.nodes.filter((x) => x.kind === 'frame').map((x) => [textOf(x), [...(x.state as { childIds: string[] }).childIds].sort()]);
    for (let s = 1; s <= 60; s++) {
      const r = rng(s);
      const slip = (): number => Math.round((r() - 0.5) * 2 * 60);
      const b = { ...good, nodes: good.nodes.map((x) => (x.kind === 'todo.task' ? { ...x, position: { x: x.position.x + slip(), y: x.position.y + slip() } } : x)) };
      const t = tidyBoard(b, opts).board;
      expect(members(t)).toEqual(members(good));
      expect(checkBoard(t, opts)).toEqual([]);
    }
  });
  it('the same board gives the same result, and windows never move', () => {
    const a = tidyBoard(messyBoard(7), opts).board;
    expect(tidyBoard(messyBoard(7), opts).board).toEqual(a);
    for (const m of messyBoard(7).nodes.filter((x) => x.isMother)) expect(a.nodes.find((x) => x.id === m.id)).toEqual(m);
  });
  it('--topics gives each kind with two or more loose tasks a frame, and one to events', () => {
    const b = emptyBoard([event('e1', 'Kickoff', '2026-12-28'), event('e2', 'Deadline', '2026-12-20')]);
    b.nodes.push(task('a', 0, 2000, 'Study algebra'), task('c', 900, 2500, 'Study physics'), task('d', 100, 2900, 'Zzz'), lane('l1', 'e1', 0, 3000), lane('l2', 'e2', 400, 3000));
    const t = tidyBoard(b, { ...opts, topics: true });
    expect(t.made).toHaveLength(2);
    expect(t.board.nodes.filter((x) => x.kind === 'frame').map(textOf).sort()).toEqual(['Events', 'Study']);
    expect(checkBoard(t.board, opts)).toEqual([]);
    expect(tidyBoard(t.board, { ...opts, topics: true }).board).toBe(t.board);
  });
  it('a named frame only: nothing outside it moves', () => {
    const b = emptyBoard();
    b.nodes.push(frame('f1', 'Topic', -1400, 2000, 900, 500, ['a', 'b', 'c']), task('a', -1300, 2100), task('b', -1290, 2310), task('c', -900, 2050), wire('a', 'b') as never, task('out', 900, 2100));
    b.nodes = b.nodes.filter((x) => x.kind);
    b.edges = [wire('a', 'b'), wire('b', 'c')];
    const t = tidyBoard(b, { ...opts, frames: ['f1'] });
    expect(new Set(t.moved)).toEqual(new Set(['f1', 'a', 'b', 'c']));
    expect(t.board.nodes.find((x) => x.id === 'f1')!.position).toEqual({ x: -1400, y: 2000 });
    expect(checkBoard(t.board, opts)).toEqual([]);
  });
});

describe('one new card at a time', () => {
  const fresh = (id: string, text = id): ANode => task(id, 0, 0, text);
  it('a chain grown step by step stays a chain, whatever it meets', () => {
    for (const s of [1, 2, 3, 4, 5]) {
      const r = rng(s);
      let b: ABoard = emptyBoard();
      const ids: string[] = [];
      for (let i = 0; i < 25; i++) {
        const id = `s${i}`;
        const from = ids[Math.floor(r() * ids.length)];
        const how = r();
        const place = !from || how < 0.3 ? { loose: true as const } : how < 0.8 ? { after: [from] } : { beside: from };
        b = placeNew(b, fresh(id), place, opts).board;
        if ('after' in place) b = { ...b, edges: [...b.edges, wire(from!, id)] };
        ids.push(id);
      }
      expect(checkBoard(b, opts).filter((p) => p.kind !== 'wire-behind')).toEqual([]);
    }
  });
  it('a new user’s first tasks stand in rows of four under the windows', () => {
    let b = emptyBoard();
    for (let i = 0; i < 6; i++) b = placeNew(b, fresh(`t${i}`), { loose: true }, opts).board;
    const at = (i: number) => b.nodes.find((x) => x.id === `t${i}`)!.position;
    expect([0, 1, 2, 3].map((i) => at(i).y)).toEqual([600, 600, 600, 600]);
    expect(at(4)).toEqual({ x: at(0).x, y: at(0).y + 160 });
  });
  it('a parallel step stands right under its siblings, also when the bar below has a wire there', () => {
    const b = run(emptyBoard(), { topics: [
      { title: 'A', tasks: ['S', { text: 'P', after: ['S'] }] }, { title: 'B', tasks: ['x', { text: 'y', after: ['x'] }] }] });
    const c = placeNew({ ...b, edges: [...b.edges, wire(by(b, 'S').id, 'new')] }, fresh('new', 'Q'), { beside: by(b, 'P').id }, opts).board;
    expect(by(c, 'Q')).toMatchObject({ x: by(b, 'P').x, y: by(b, 'P').y + 160 });
    expect(checkBoard(c, opts)).toEqual([]);
  });
  it('joins the frame that is clearly its place', () => {
    let b = emptyBoard();
    b.nodes.push(frame('f', 'Study', -1400, 600, 1240, 192));
    b = placeNew(b, fresh('x', 'Study algebra'), { loose: true }, opts).board;
    b = placeNew(b, fresh('y', 'Zzz'), { loose: true }, opts).board;
    expect((b.nodes.find((x) => x.id === 'f')!.state as { childIds: string[] }).childIds).toEqual(['x']);
  });
});

describe('one topic waits for another (owner, 2026-12-17)', () => {
  it('its step stands to the right of what it waits for, also in the next bar, and a tidy keeps that', () => {
    const p = parsePlan({ topics: [
      { title: 'Release', tasks: [{ text: 'Write the help' }, { text: 'Submit', after: ['Write the help', 'Internet'] }] },
      { title: 'Move', tasks: [{ text: 'Find a flat' }, { text: 'Pack', after: ['Find a flat'] }, { text: 'Internet', after: ['Pack'] }] },
    ] });
    if (!p.ok) throw new Error(p.errors.join());
    const b = { nodes: [{ id: 'm-todo', kind: 'todo', isMother: true, position: { x: 0, y: 0 }, state: { items: [] }, config: {} }], edges: [] } as unknown as ABoard;
    const r = applyPlan(b, p.plan);
    if (!r.ok) throw new Error(r.errors.join());
    const x = (board: ABoard, t: string): number => board.nodes.find((n) => (n.state as { text?: string }).text === t)!.position.x;
    for (const board of [r.board, tidyBoard(r.board).board]) {
      expect(x(board, 'Submit')).toBeGreaterThanOrEqual(x(board, 'Internet') + 220);
      expect(x(board, 'Write the help')).toBe(x(board, 'Find a flat'));
      expect(checkBoard(board)).toEqual([]);
    }
  });
});

describe('found by the benchmark (2026-12-17)', () => {
  const fresh = (id: string, text = id): ANode => task(id, 0, 0, text);
  const inside = (b: ABoard, label: string): string[] => (b.nodes.find((n) => n.kind === 'frame' && (n.state as { label: string }).label === label)!.state as { childIds: string[] }).childIds;
  const named = (b: ABoard, t: string): string => b.nodes.find((n) => (n.state as { text?: string }).text === t)!.id;
  it('a general kind is no reason to join a frame: the mail to the professor is not part of the tax return', () => {
    const b = run(emptyBoard(), { topics: [{ title: 'Tax return', tasks: [{ text: 'Collect receipts', kind: 'Admin' }, { text: 'Fill the form', kind: 'Admin' }] }] });
    const c = placeNew(b, fresh('mail', 'Reply to the professor'), { loose: true }, opts).board;
    expect(inside(c, 'Tax return')).not.toContain('mail');
  });
  it('a card can be taken out of its frame again, and stays out', () => {
    const b = run(emptyBoard(), { topics: [{ title: 'A', tasks: ['x', 'y'] }] });
    const c = takeOut(b, [named(b, 'x')], opts).board;
    expect(inside(c, 'A')).toEqual([named(b, 'y')]);
    expect(checkBoard(c, opts)).toEqual([]);
    expect(takeOut(c, [named(b, 'x')], opts).board).toBe(c);
  });
  it('an empty frame that gets tasks and a note has the note in its corner, as a new one', () => {
    let b = run(emptyBoard(), { topics: [{ title: 'Statistics' }] });
    b = run(b, { topics: [{ title: 'Statistics', note: 'Test on 12 January', tasks: ['c1', 'c2', 'c3'] }] });
    const at = (t: string) => b.nodes.find((n) => n.id === named(b, t))!.position;
    expect(new Set(['c1', 'c2', 'c3'].map((t) => at(t).y)).size).toBe(1);
    expect(at('Test on 12 January').x).toBeGreaterThan(at('c3').x);
  });
  it('one more in a block of many starts its next row', () => {
    const tasks = Array.from({ length: 9 }, (_, i) => `l${i}`);
    let b = run(emptyBoard(), { topics: [{ title: 'ML', tasks: [...tasks, { text: 'sum', after: tasks }] }] });
    b = run(b, { topics: [{ title: 'ML', tasks: ['l9', { ref: 'sum', after: ['l9'] }] }] });
    const at = (t: string) => b.nodes.find((n) => n.id === named(b, t))!.position;
    expect(at('l9')).toEqual({ x: at('l0').x, y: at('l6').y + 160 });
    expect(checkBoard(b, opts)).toEqual([]);
  });
});

describe('several boards', () => {
  it('arranges the spots of the board it is asked for and leaves the others', () => {
    const b = emptyBoard();
    b.canvases!.push({ id: 'c2', name: 'Second' });
    b.nodes.push({ ...task('a', 10, 2000), shownOn: { c2: { x: 5000, y: 5000 } } }, { ...task('b', 20, 2010), shownOn: { c2: { x: 5010, y: 5010 } } });
    const t = tidyBoard(b, { ...opts, canvasId: 'c2' }).board;
    const a = t.nodes.find((x) => x.id === 'a')!;
    expect(a.position).toEqual({ x: 10, y: 2000 });
    expect(a.shownOn!['c2']).toEqual({ x: -1400, y: 600 });
    expect(checkBoard(t, { ...opts, canvasId: 'c2' })).toEqual([]);
    expect(checkBoard(t, opts)[0]!.kind).toBe('overlap');
  });
});

it('a plan that names a finished card of another board leaves it where it is', () => {
  const b = emptyBoard();
  b.canvases!.push({ id: 'c2', name: 'Second' });
  b.nodes.push({ ...task('task-old', 10, 2000, 'Old'), canvasId: 'c2' });
  const p = parsePlan({ topics: [{ title: 'A', tasks: [{ ref: 'task-old' }, { text: 'New', after: ['task-old'] }] }] });
  if (!p.ok) throw new Error('parses');
  const r = applyPlan(b, p.plan, { ...opts, hidden: new Set(['task-old']) });
  if (!r.ok) throw new Error(r.errors.join());
  const old = r.board.nodes.find((x) => x.id === 'task-old')!;
  expect(old.position).toEqual({ x: 10, y: 2000 });
  expect(old.shownOn).toBeUndefined();
  expect(by(r.board, 'New').x).toBeLessThan(100_000);
});

describe('speed (NF1)', () => {
  it('300 cards and 400 wires in under 50 ms', () => {
    const r = rng(3);
    const b = emptyBoard();
    for (let i = 0; i < 300; i++) b.nodes.push(task(`t${i}`, r() * 4000, 2000 + r() * 3000));
    for (let i = 0; i < 400; i++) { const a = Math.floor(r() * 299); b.edges.push(wire(`t${a}`, `t${a + 1 + Math.floor(r() * (299 - a))}`)); }
    let best = Infinity;
    for (let i = 0; i < 8; i++) { const t0 = performance.now(); tidyBoard(b, opts); best = Math.min(best, performance.now() - t0); }
    console.info(`tidy of 300 cards: ${best.toFixed(1)} ms`);
    expect(best).toBeLessThan(50);
  });
});

it('reads as words an assistant can use', () => {
  const b = emptyBoard();
  b.nodes.push(task('a', -1400, 700), task('b', -1380, 720));
  const r = readBoard(b, opts);
  expect(r.problems).toHaveLength(1);
  expect(r.windows).toEqual(['Timer', 'Todos', 'Habits', 'Calendar', 'Analytics', 'Clock']);
});
