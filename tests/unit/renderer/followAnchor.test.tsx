// @vitest-environment jsdom
/**
 * A right-click menu or card stays with what it was opened on while the Free
 * canvas pans and zooms, drawn at the canvas's zoom inside READABLE, and
 * closes when that thing goes (owner, 2026-12-13; Decision 81, "Popups on the
 * canvas"). It moves in the same moment as the camera: every camera change
 * puts it exactly on its anchor, with no frame waited for and no layout read.
 * Off the canvas (Station, the top bar) nothing is followed.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import { useRef } from 'react';
import { ContextMenu } from '../../../src/renderer/components/ContextMenu';
import { READABLE, cameraListeners, findFollowTarget, followAnchor, followTransform, notePointer, onCanvas, readableScale, useFollowAnchor } from '../../../src/renderer/components/ui/followAnchor';
import { updateViewport } from '../../../src/renderer/utils/viewportBus';

afterEach(() => { cleanup(); document.body.innerHTML = ''; });

const view = { width: 1600, height: 1000 };

describe('followTransform: the popup rides on its point', () => {
  const box = { left: 300, top: 200, width: 180, height: 200 };
  const origin = { x: 0, y: 0 };

  it('at zoom 1, on its point, nothing moves and the size is unchanged', () => {
    expect(followTransform({ at: { x: 300, y: 200 }, scale: 1, box, origin, view })).toEqual({ tx: 0, ty: 0, k: 1 });
  });

  it('panning the canvas carries the popup by the same amount', () => {
    const t = followTransform({ at: { x: 400, y: 150 }, scale: 1, box, origin, view });
    expect(t.tx).toBe(100);
    expect(t.ty).toBe(-50);
  });

  it('zooming out shrinks it with the canvas, down to the floor, still on its point', () => {
    const t = followTransform({ at: { x: 500, y: 400 }, scale: 0.2, box, origin, view });
    expect(t.k).toBe(READABLE.min);
    expect(box.left + origin.x + t.tx).toBeCloseTo(500);
    expect(box.top + origin.y + t.ty).toBeCloseTo(400);
  });

  it('is never drawn larger than its own size, and exactly at the zoom in between', () => {
    expect(followTransform({ at: { x: 300, y: 200 }, scale: 4, box, origin, view }).k).toBe(1);
    expect(readableScale(0.7)).toBe(0.7);
    expect(READABLE.max).toBe(1);
    expect(READABLE.min).toBe(0.5);
  });

  it('near an edge it slides back inside the window, but stays on its point', () => {
    const t = followTransform({ at: { x: 1580, y: 990 }, scale: 1, box, origin, view });
    expect(box.left + t.tx + box.width).toBeLessThanOrEqual(view.width - 4);
    expect(box.top + t.ty + box.height).toBeLessThanOrEqual(view.height - 4);
    // The point is still on the popup (its right / bottom edge at most).
    expect(box.left + t.tx).toBeLessThanOrEqual(1580);
    expect(box.top + t.ty).toBeLessThanOrEqual(990);
  });

  it('when its point leaves the window it goes with it, never stuck at the edge', () => {
    const t = followTransform({ at: { x: -400, y: 300 }, scale: 1, box, origin, view });
    expect(box.left + t.tx).toBe(-400);
    const u = followTransform({ at: { x: 2400, y: 300 }, scale: 1, box, origin, view });
    expect(box.left + u.tx).toBeGreaterThanOrEqual(2400 - box.width);
  });
});

// ── A fake Free canvas: React Flow's viewport with a camera, and a card on it ──

interface Cam { x: number; y: number; zoom: number }
function canvas(cam: Cam, card = { x: 100, y: 60, w: 200, h: 40 }) {
  const rf = document.createElement('div');
  rf.className = 'react-flow';
  const renderer = document.createElement('div');
  renderer.className = 'react-flow__renderer';
  const vp = document.createElement('div');
  vp.className = 'react-flow__viewport';
  const el = document.createElement('div');
  el.textContent = 'a task';
  vp.appendChild(el);
  renderer.appendChild(vp);
  rf.appendChild(renderer);
  document.body.appendChild(rf);
  const move = (c: Cam) => {
    Object.assign(cam, c);
    vp.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.zoom})`;
  };
  move(cam);
  // jsdom has no layout: the card is drawn where the camera puts it.
  const reads = vi.fn();
  Object.defineProperty(el, 'offsetWidth', { get: () => card.w });
  Object.defineProperty(el, 'offsetHeight', { get: () => card.h });
  el.getBoundingClientRect = () => {
    reads();
    const left = cam.x + card.x * cam.zoom;
    const top = cam.y + card.y * cam.zoom;
    return { left, top, x: left, y: top, width: card.w * cam.zoom, height: card.h * cam.zoom, right: left + card.w * cam.zoom, bottom: top + card.h * cam.zoom, toJSON: () => ({}) } as DOMRect;
  };
  return { el, vp, move, reads, card };
}

/** A popup laid out at (left, top), `w` x `h`, as React would place it. */
function popup(left: number, top: number, w = 180, h = 120): HTMLDivElement {
  const p = document.createElement('div');
  p.style.position = 'fixed';
  p.style.left = `${left}px`;
  p.style.top = `${top}px`;
  Object.defineProperty(p, 'offsetLeft', { get: () => parseFloat(p.style.left) });
  Object.defineProperty(p, 'offsetTop', { get: () => parseFloat(p.style.top) });
  Object.defineProperty(p, 'offsetWidth', { get: () => w });
  Object.defineProperty(p, 'offsetHeight', { get: () => h });
  p.getBoundingClientRect = () => ({ left: parseFloat(p.style.left), top: parseFloat(p.style.top), x: 0, y: 0, width: w, height: h, right: 0, bottom: 0, toJSON: () => ({}) } as DOMRect);
  document.body.appendChild(p);
  return p;
}

/** Where the popup's origin (the point it hangs from) is drawn now. */
function drawnOrigin(p: HTMLElement): { x: number; y: number; k: number } {
  const o = /(-?[\d.]+)px (-?[\d.]+)px/.exec(p.style.transformOrigin)!;
  const t = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(p.style.transform)!;
  return { x: p.offsetLeft + Number(o[1]) + Number(t[1]), y: p.offsetTop + Number(o[2]) + Number(t[2]), k: Number(t[3]) };
}

describe('mid-zoom: every camera change puts the popup on its anchor at once', () => {
  it('follows a smooth zoom and a pan frame by frame, with no frame waited for and no layout read', () => {
    vi.useFakeTimers(); // requestAnimationFrame never runs: only the camera itself can move it
    try {
      const cam = { x: 400, y: 300, zoom: 1 };
      const { el, move, reads, card } = canvas(cam);
      // A menu opened at a point 30 px into the card, 10 px down.
      const at = { x: cam.x + (card.x + 30) * cam.zoom, y: cam.y + (card.y + 10) * cam.zoom };
      const pop = popup(at.x, at.y);
      const stop = followAnchor(pop, el, at);
      expect(cameraListeners()).toBe(1);
      const readsAtOpen = reads.mock.calls.length;

      // A glide out, a pan, a glide back in: the steps a wheel notch makes.
      const steps: Cam[] = [];
      for (let i = 1; i <= 12; i++) steps.push({ x: 400 - i * 9, y: 300 - i * 5, zoom: Math.exp(-i * 0.1) });
      for (let i = 1; i <= 6; i++) steps.push({ x: 292 + i * 40, y: 240 - i * 13, zoom: Math.exp(-1.2) });
      for (let i = 1; i <= 12; i++) steps.push({ x: 532 - i * 4, y: 162 + i * 6, zoom: Math.exp(-1.2 + i * 0.12) });
      for (const s of steps) {
        move(s);
        updateViewport(s.x, s.y, s.zoom); // React Flow's store, in the same moment
        const want = { x: s.x + (card.x + 30) * s.zoom, y: s.y + (card.y + 10) * s.zoom };
        const got = drawnOrigin(pop);
        expect(Math.abs(got.x - want.x)).toBeLessThan(0.11);
        expect(Math.abs(got.y - want.y)).toBeLessThan(0.11);
        expect(got.k).toBeCloseTo(readableScale(s.zoom), 3);
      }
      // Not one measurement while the camera moved.
      expect(reads.mock.calls.length).toBe(readsAtOpen);
      stop();
      expect(cameraListeners()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('nothing listens to the camera while no popup is open', () => {
    expect(cameraListeners()).toBe(0);
    updateViewport(1, 2, 0.5);
    expect(cameraListeners()).toBe(0);
  });

  it('a list hanging under a field in a card that follows the canvas follows with the card', () => {
    vi.useFakeTimers();
    try {
      const cam = { x: 0, y: 0, zoom: 1 };
      const { el, move } = canvas(cam);
      const card = popup(100, 100, 300, 300);
      const stopCard = followAnchor(card, el, { x: 100, y: 100 }, undefined, 'box');
      // A field inside the card, 20 px in and 40 px down, 120 x 30.
      const field = document.createElement('div');
      card.appendChild(field);
      Object.defineProperty(field, 'offsetWidth', { get: () => 120 });
      field.getBoundingClientRect = () => {
        const o = drawnOrigin(card);
        const left = o.x + 20 * o.k;
        const top = o.y + 40 * o.k;
        return { left, top, x: left, y: top, width: 120 * o.k, height: 30 * o.k, right: left + 120 * o.k, bottom: top + 30 * o.k, toJSON: () => ({}) } as DOMRect;
      };
      const list = popup(120, 174);
      const stopList = followAnchor(list, field, { x: 120, y: 170 }, undefined, 'box', { at: { x: 0, y: 1 }, origin: { x: 0, y: -4 } });
      for (const z of [0.9, 0.75, 0.6, 0.8, 1]) {
        const s = { x: 40 * z, y: -20 * z, zoom: z };
        move(s);
        updateViewport(s.x, s.y, s.zoom);
        const f = field.getBoundingClientRect();
        const got = drawnOrigin(list);
        expect(Math.abs(got.x - f.left)).toBeLessThan(0.11);
        expect(Math.abs(got.y - f.bottom)).toBeLessThan(0.11);
      }
      stopList();
      stopCard();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('what a popup follows', () => {
  function canvasCard(): HTMLElement {
    const vp = document.createElement('div');
    vp.className = 'react-flow__viewport';
    const card = document.createElement('div');
    card.textContent = 'a task';
    vp.appendChild(card);
    document.body.appendChild(vp);
    return card;
  }

  it('a card on the Free canvas is followed; the same card in a Station cell is not', () => {
    const card = canvasCard();
    expect(onCanvas(card)).toBe(true);
    notePointer(card, 100, 100);
    expect(findFollowTarget(100, 100)?.el).toBe(card);

    const cell = document.createElement('div');
    cell.className = 'station-cell';
    const inStation = document.createElement('div');
    cell.appendChild(inStation);
    card.parentElement!.appendChild(cell);
    notePointer(inStation, 100, 100);
    expect(findFollowTarget(100, 100)).toBeNull();
  });

  it('a popup opened far from the last press follows nothing', () => {
    const card = canvasCard();
    notePointer(card, 100, 100);
    expect(findFollowTarget(600, 600)).toBeNull();
  });

  it('a press in the chrome never hands a card an old canvas press', () => {
    const card = canvasCard();
    notePointer(card, 100, 100);
    const key = document.createElement('button');
    document.body.appendChild(key);
    notePointer(key, 100, 100);
    expect(findFollowTarget(100, 100)).toBeNull();
  });

  it('a right-click menu on a canvas card closes when the card goes away', async () => {
    const card = canvasCard();
    notePointer(card, 120, 80);
    const onDismiss = vi.fn();
    render(<ContextMenu x={120} y={80} items={[{ label: 'Rename', onSelect: () => undefined }]} onDismiss={onDismiss} />);
    await waitFor(() => expect((document.querySelector('[data-testid="context-menu"]') as HTMLElement).style.transform).toContain('scale('));
    card.remove();
    await waitFor(() => expect(onDismiss).toHaveBeenCalled(), { timeout: 1500 });
  });

  it('a popup opened off the canvas is left exactly as it was', async () => {
    const plain = document.createElement('button');
    document.body.appendChild(plain);
    notePointer(plain, 50, 50);
    render(<ContextMenu x={50} y={50} items={[{ label: 'Rename', onSelect: () => undefined }]} onDismiss={() => undefined} />);
    await new Promise((r) => setTimeout(r, 40));
    expect((document.querySelector('[data-testid="context-menu"]') as HTMLElement).style.transform).toBe('');
    expect(cameraListeners()).toBe(0);
  });

  it('the hook follows a given target and lets go when closed', () => {
    const cam = { x: 10, y: 10, zoom: 0.8 };
    const { el } = canvas(cam);
    function Card({ open }: { open: boolean }) {
      const ref = useRef<HTMLDivElement>(null);
      useFollowAnchor(ref, open, { target: () => el, at: { x: 100, y: 80 } });
      return open ? <div ref={ref} data-testid="hooked" style={{ position: 'fixed', left: 100, top: 80 }} /> : null;
    }
    const { rerender } = render(<Card open />);
    expect((document.querySelector('[data-testid="hooked"]') as HTMLElement).hasAttribute('data-follows')).toBe(true);
    expect(cameraListeners()).toBe(1);
    rerender(<Card open={false} />);
    expect(cameraListeners()).toBe(0);
  });
});
