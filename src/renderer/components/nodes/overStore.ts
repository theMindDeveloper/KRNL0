// A value with subscribers, read with useSyncExternalStore. Health's and
// Analytics' opened cards live in one of these, so opening or closing a card
// re-renders only the layer that draws it, never the window and its charts.

export class OverStore<T> {
  private v: T | null = null;
  private readonly subs = new Set<() => void>();
  get = (): T | null => this.v;
  set(v: T | null): void {
    if (v === this.v) return;
    this.v = v;
    this.subs.forEach((f) => f());
  }
  subscribe = (f: () => void): (() => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
}
