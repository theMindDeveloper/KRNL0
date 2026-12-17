// Browsers give `crypto.randomUUID` only to secure pages (https, localhost).
// A KRNL0 server in your own network is often opened at a plain http address,
// where adding anything failed ("randomUUID is not a function"). The random
// numbers themselves are there on every page, so the id is made from them.
// Imported first by the page's entry.

type Uuid = `${string}-${string}-${string}-${string}-${string}`;

export function uuidFrom(random: (into: Uint8Array) => Uint8Array): Uuid {
  const b = random(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40; // version 4
  b[8] = (b[8]! & 0x3f) | 0x80; // its variant
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

if (typeof crypto !== 'undefined' && typeof crypto.randomUUID !== 'function') {
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => uuidFrom((into) => crypto.getRandomValues(into as Uint8Array<ArrayBuffer>)) });
}
