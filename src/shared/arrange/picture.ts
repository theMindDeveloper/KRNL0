// The board as a picture (docs/06-requirements/canvas-arrange.md F11): a plain
// drawing of what stands where, so an assistant can look at what it made as a
// person does: is it balanced, is something too tall, is a line in the way?
// Pure: an SVG in board units, cropped to what there is. It shows the board's
// own cards only (never another calendar's events).

import { boundsOf, wireEnds, type Box } from './geometry';
import type { Draft } from './draft';
import type { Facts } from './facts';
import { windowName } from './check';
import { whenWords } from './read';

export interface BoardPicture { svg: string; w: number; h: number }

/** The frame tints, as solid inks on white. */
const INK: Readonly<Record<string, string>> = { acid: '#6f9a00', moss: '#4f7d3a', teal: '#0f8a7e', cyan: '#0a86b5', lilac: '#6a5bd0', plum: '#9a4aa8', rose: '#c9446b', rust: '#c4472b', amber: '#b07a00', spine: '#7d7a35' };
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

const shortDay = (d: string): string => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** px of the windows' lower end that is shown over the cards. */
const FOOT = 90;

/** Words in lines of at most `most` letters; the last one ends in dots when there is more. */
function lines(text: string, most: number, max: number): string[] {
  const out: string[] = [];
  for (const word of text.replace(/\s+/g, ' ').trim().split(' ')) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= most) out[out.length - 1] = `${last} ${word}`; else out.push(word);
  }
  const cut = out.slice(0, max).map((l) => (l.length > most ? `${l.slice(0, most - 1)}…` : l));
  if (out.length > max && cut.length) cut[max - 1] = `${cut[max - 1]!.slice(0, most - 1)}…`;
  return cut;
}
const text = (x: number, y: number, size: number, words: string, more = ''): string => `<text x="${x}" y="${y}" font-size="${size}" ${more}>${esc(words)}</text>`;

/** `frame`: only that frame, closer. */
export function pictureOf(d: Draft, facts: Facts, frame?: string): BoardPicture {
  const inside = (id: string): boolean => { for (let f: string | undefined = id; f; f = d.parent.get(f)) if (f === frame) return true; return false; };
  const shown = [...d.items.values()].filter((i) => !frame || inside(i.id));
  const windows = frame ? [] : d.windows;
  // Close enough to read the cards: cropped to what is on the canvas, with only
  // the foot of the windows over it (the whole row of windows is as wide as
  // three of these pictures and made every name too small).
  const own = boundsOf(shown.map((i) => d.box(i.id)));
  const over = own && windows.length ? Math.max(...windows.filter((w) => w.box.x < own.x + own.w && w.box.x + w.box.w > own.x).map((w) => w.box.y + w.box.h), -Infinity) : -Infinity;
  const all: Box = own
    ? { ...own, y: Number.isFinite(over) && over <= own.y ? Math.min(own.y, over - FOOT) : own.y, h: 0 }
    : boundsOf(windows.map((w) => w.box)) ?? { x: 0, y: 0, w: 800, h: 400 };
  if (own) all.h = own.y + own.h - all.y;
  const PAD = 40;
  const w = Math.round(all.w + 2 * PAD);
  const h = Math.round(all.h + 2 * PAD);
  const habits = new Set(facts.habitCards([...d.items.keys()]));
  const out: string[] = [];
  const rect = (b: Box, r: number, fill: string, stroke: string, width = 2, more = ''): string => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${more}/>`;

  for (const win of windows) {
    out.push(rect(win.box, 24, '#e9e9ee', '#c9c9d2'), text(win.box.x + win.box.w / 2, own ? win.box.y + win.box.h - 34 : win.box.y + win.box.h / 2 + 14, own ? 28 : 40, `${windowName(win.kind)} window`, 'text-anchor="middle" fill="#8a8a96" font-weight="600"'));
  }
  // The bigger frame first, so one inside another is on top.
  for (const f of shown.filter((i) => i.kind === 'frame').sort((a, b) => d.box(b.id).w * d.box(b.id).h - d.box(a.id).w * d.box(a.id).h)) {
    const b = d.box(f.id);
    const ink = INK[String((f.node?.config as { tint?: unknown } | null | undefined)?.tint)] ?? '#6b6b76';
    out.push(rect(b, 22, `${ink}14`, ink, 3), text(b.x + 24, b.y + 34, 26, d.label(f.id) || 'Frame', `font-weight="700" fill="${ink}"`));
  }
  for (const [a, b] of d.wires) {
    if (frame && !(inside(a) && inside(b))) continue;
    const { p, q } = wireEnds(d.box(a), d.box(b));
    const r = Math.max(30, Math.abs(q.x - p.x) / 2);
    out.push(`<path d="M${p.x} ${p.y}C${p.x + r} ${p.y} ${q.x - r} ${q.y} ${q.x} ${q.y}" fill="none" stroke="#55555f" stroke-width="2.5"/>`, `<circle cx="${q.x}" cy="${q.y}" r="5" fill="#55555f"/>`);
  }
  for (const i of shown) {
    if (i.kind === 'frame') continue;
    const b = d.box(i.id);
    if (i.kind === 'stroke') { out.push(rect(b, 4, 'none', '#b9b9c4', 2, 'stroke-dasharray="6 6"')); continue; }
    const card = i.kind === 'card';
    const done = (i.node?.state as { done?: unknown } | null | undefined)?.done === true;
    out.push(rect(b, 14, card ? (done ? '#eef3e4' : '#ffffff') : '#fff6cf', card ? '#8d8d99' : '#d9c25a', 2));
    const size = card ? 21 : 20;
    const name = lines(facts.nameOf(i.id), Math.max(6, Math.floor((b.w - 24) / (size * 0.53))), Math.max(1, Math.floor((b.h - (card ? 34 : 10)) / (size + 4))));
    name.forEach((l, k) => out.push(text(b.x + 12, b.y + 28 + k * (size + 4), size, l, `font-weight="${card ? 600 : 400}" fill="#1c1c22"${done ? ' text-decoration="line-through"' : ''}`)));
    if (!card) continue;
    const when = facts.dateOf(i.id);
    const until = facts.untilOf(i.id);
    const what = [i.node?.kind === 'todo.task' ? facts.kindOf(i.id)?.label : habits.has(i.id) ? 'habit' : 'event', when && when !== '9999' ? (until ? `${shortDay(when)} – ${shortDay(until)}` : whenWords(when)) : ''].filter(Boolean).join(' · ');
    if (what) out.push(text(b.x + 12, b.y + b.h - 12, 15, lines(what, Math.floor((b.w - 24) / 8), 1)[0] ?? '', 'fill="#6b6b76"'));
  }
  return {
    w, h,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${Math.round(all.x - PAD)} ${Math.round(all.y - PAD)} ${w} ${h}" font-family="Segoe UI, Helvetica, Arial, sans-serif"><rect x="${Math.round(all.x - PAD)}" y="${Math.round(all.y - PAD)}" width="${w}" height="${h}" fill="#fbfbfd"/>${out.join('')}</svg>`,
  };
}
