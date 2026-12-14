// Render the KRNL0 mark (src/renderer/assets/brand/core-four.svg) into the
// platform app icons electron-builder ships.
//
// Usage:
//   npm run icons        # runs this file under Electron (it needs Chromium to rasterise SVG)
//
// Writes:
//   build/icon.png   1024px, macOS-style margin — Linux AppImage + runtime window icon
//   build/icon.icns  macOS app bundle icon (PNG-backed entries, 32…1024px)
//   build/icon.ico   Windows exe / taskbar icon (PNG-backed entries, 16…256px)
//   build/appx/*.png Microsoft Store tiles
//   src/web/public/  home-screen icons for the web app: apple-touch-icon.png
//                    (iPhone, 180px, full bleed: iOS rounds the corners itself),
//                    icon-192.png / icon-512.png and icon-maskable-512.png
//                    (Android, read from manifest.webmanifest)
//
// The mark is "Core four" (chosen 2026-12-14): the four main windows in their
// four colours on a black tile. One file is the master for the app icons and
// the mark inside the app; it is only scaled and centred here, never redrawn.
// macOS keeps Apple's margin; elsewhere it fills the canvas so it stays
// legible at 16px.

import { app, BrowserWindow } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BUILD = join(dirname(fileURLToPath(import.meta.url)), '..', 'build');
const WEB_PUBLIC = join(BUILD, '..', 'src', 'web', 'public');
const SVG = readFileSync(join(BUILD, '..', 'src', 'renderer', 'assets', 'brand', 'core-four.svg'), 'utf8');

// The mark's black tile and its rim, as written in core-four.svg.
const TILE = '<rect x="2" y="2" width="124" height="124" rx="29" fill="url(#k0-tile)"/>';
const RIM = /\s*<rect x="2\.6"[^>]*\/>/;
if (!SVG.includes(TILE) || !RIM.test(SVG)) throw new Error('core-four.svg: tile or rim rect not found');
/** Full bleed: the tile fills the square, no rounded corners or rim (the phone masks it). */
const BLEED = SVG.replace(TILE, '<rect width="128" height="128" fill="url(#k0-tile)"/>').replace(RIM, '');
/** Android maskable: full bleed, the four windows shrunk into the 80% safe circle. */
const MASKABLE = BLEED
  .replace('<rect width="128" height="128" fill="url(#k0-tile)"/>', '<rect width="128" height="128" fill="url(#k0-tile)"/><g transform="translate(64 64) scale(.76) translate(-64 -64)">')
  .replace('</svg>', '</g></svg>');
const RATIO = 1; // the icon is square

/** How much of the canvas's height the mark takes. */
const MAC = { tile: 824 / 1024 };
const WIN = { tile: 1 };

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();
// Each size renders in its own window; closing one must not quit the app.
app.on('window-all-closed', () => {});

function pageFor(width, height, { tile, svg: source = SVG }) {
  const h = height * tile;
  const svg = source.replace('<svg ', `<svg style="width:${h * RATIO}px;height:${h}px;display:block" `);
  return `<!doctype html><html><body style="margin:0;background:transparent;width:${width}px;height:${height}px;display:grid;place-items:center;overflow:hidden">${svg}</body></html>`;
}

async function render(size, variant, height = size) {
  const win = new BrowserWindow({
    show: false,
    width: size,
    height,
    useContentSize: true,
    frame: false,
    transparent: true,
    webPreferences: { offscreen: true },
  });
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(pageFor(size, height, variant))}`);
  // Let the frame settle before it is read back.
  await new Promise((r) => setTimeout(r, 150));
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: size, height });
  win.destroy();
  return image.resize({ width: size, height, quality: 'best' });
}

// Windows only decodes PNG-compressed ICO entries reliably at 256px; smaller
// sizes must be a classic 32-bit DIB: BITMAPINFOHEADER (height doubled for the
// AND mask), BGRA rows bottom-up, then an all-zero 1-bit AND mask.
function toDib(image, size) {
  const bgra = image.toBitmap();
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(size * size * 4, 20);
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    bgra.copy(pixels, (size - 1 - y) * size * 4, y * size * 4, (y + 1) * size * 4);
  }
  const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size);
  return Buffer.concat([header, pixels, mask]);
}

// ICO: 6-byte header, one 16-byte directory entry per image, then the payloads.
function packIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = header.length + dir.length;
  images.forEach(({ size, png }, i) => {
    const e = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, e);
    dir.writeUInt8(size >= 256 ? 0 : size, e + 1);
    dir.writeUInt16LE(1, e + 4);
    dir.writeUInt16LE(32, e + 6);
    dir.writeUInt32LE(png.length, e + 8);
    dir.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([header, dir, ...images.map((i) => i.png)]);
}

// ICNS: 'icns' + total length, then [OSType, length incl. 8-byte header, PNG] chunks.
function packIcns(entries) {
  const chunks = entries.map(({ type, png }) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([head, png]);
  });
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'ascii');
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

app.whenReady().then(async () => {
  const mac = {};
  for (const size of [32, 64, 128, 256, 512, 1024]) mac[size] = (await render(size, MAC)).toPNG();

  writeFileSync(join(BUILD, 'icon.png'), mac[1024]);
  writeFileSync(join(BUILD, 'icon.icns'), packIcns([
    { type: 'ic11', png: mac[32] },   // 16@2x
    { type: 'ic12', png: mac[64] },   // 32@2x
    { type: 'ic07', png: mac[128] },
    { type: 'ic08', png: mac[256] },
    { type: 'ic13', png: mac[256] },  // 128@2x
    { type: 'ic09', png: mac[512] },
    { type: 'ic14', png: mac[512] },  // 256@2x
    { type: 'ic10', png: mac[1024] }, // 512@2x
  ]));

  const ico = [];
  for (const size of [16, 24, 32, 48, 64, 128, 256]) {
    const image = await render(size, WIN);
    ico.push({ size, png: size >= 256 ? image.toPNG() : toDib(image, size) });
  }
  writeFileSync(join(BUILD, 'icon.ico'), packIco(ico));

  mkdirSync(join(BUILD, 'appx'), { recursive: true });
  for (const [name, w, h, tile] of [
    ['StoreLogo', 50, 50, 0.92], ['Square44x44Logo', 44, 44, 0.92],
    ['Square150x150Logo', 150, 150, 0.62], ['Wide310x150Logo', 310, 150, 0.62],
  ]) {
    writeFileSync(join(BUILD, 'appx', `${name}.png`), (await render(w, { tile }, h)).toPNG());
  }

  mkdirSync(WEB_PUBLIC, { recursive: true });
  for (const [name, size, svg] of [
    ['apple-touch-icon', 180, BLEED], ['icon-192', 192, SVG], ['icon-512', 512, SVG], ['icon-maskable-512', 512, MASKABLE],
  ]) {
    writeFileSync(join(WEB_PUBLIC, `${name}.png`), (await render(size, { tile: 1, svg })).toPNG());
  }

  console.log('[icons] wrote build/icon.png, build/icon.icns, build/icon.ico, build/appx, src/web/public');
  app.quit();
}).catch((err) => {
  console.error('[icons] failed:', err);
  app.exit(1);
});
