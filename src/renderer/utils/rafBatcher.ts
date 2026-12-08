/**
 * rafBatcher — single shared rAF loop for imperative DOM position tracking.
 *
 * Problem: multiple components each running their own rAF + getBoundingClientRect
 * interleaved with style writes = layout thrashing (N layout flushes per frame).
 *
 * Fix: one shared loop. All read() callbacks fire before any write() callback
 * so the browser only needs one layout calculation per frame regardless of
 * how many trackers are registered.
 *
 * On demand (canvas-smoothness F10, 2026-12-08): the loop used to run on every
 * frame for as long as anything was registered, which on a 218 Hz screen asked
 * for a main-thread frame 218 times a second while nothing moved. It now runs
 * only after something that trackers follow has changed — the camera
 * (viewportBus), the canvas's place, or the pointer — plus one frame for a new
 * tracker, and stops after a frame with no new change.
 */

interface Batch {
  read: () => void;
  write: () => void;
}

const batches = new Set<Batch>();
let rafId: number | null = null;
let woken = false;
let pointerListening = false;

function tick() {
  rafId = null;
  woken = false;
  for (const b of batches) b.read();
  for (const b of batches) b.write();
  // Something changed again during this frame: one more (a wake inside this
  // frame may already have asked for it — never two).
  if (woken && batches.size > 0 && rafId === null) rafId = requestAnimationFrame(tick);
}

/** Something trackers follow has changed: run the batches on the next frame. */
export function wakeBatches(): void {
  woken = true;
  if (rafId === null && batches.size > 0) rafId = requestAnimationFrame(tick);
}

const onPointer = (): void => wakeBatches();

export function scheduleBatch(batch: Batch): () => void {
  batches.add(batch);
  if (!pointerListening && typeof window !== 'undefined') {
    window.addEventListener('pointermove', onPointer, { passive: true });
    pointerListening = true;
  }
  wakeBatches(); // place it once
  return () => {
    batches.delete(batch);
    if (batches.size === 0) {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
      if (pointerListening && typeof window !== 'undefined') window.removeEventListener('pointermove', onPointer);
      pointerListening = false;
    }
  };
}

/** Test hook: is a frame queued? */
export function batchesPending(): boolean { return rafId !== null; }
