// An SVG of our own making as a PNG, which an assistant can open and look at
// (`krnl arrange picture`). Drawn by Electron itself in a window nobody sees:
// no scripts, no network, gone when the picture is taken.

import { BrowserWindow, nativeImage } from 'electron';

/** The longest side in px: more than an assistant looks at is only a bigger file. */
const LONGEST = 1560;
/** A window is never bigger than the screen, also one nobody sees: what is higher is taken in pieces. */
const WIDEST = 1240;
const PIECE = 600;

export async function svgToPng(svg: string, w: number, h: number): Promise<Buffer> {
  const k = Math.min(1, LONGEST / Math.max(w, h), WIDEST / w);
  const width = Math.max(1, Math.round(w * k));
  const height = Math.max(1, Math.round(h * k));
  const win = new BrowserWindow({
    show: false, width, height: PIECE, useContentSize: true, frame: false,
    webPreferences: { offscreen: true, javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'krnl0-picture' },
  });
  try {
    const src = Buffer.from(svg, 'utf8').toString('base64');
    const pieces: Buffer[] = [];
    for (let top = 0; top < height; top += PIECE) {
      const page = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden}img{position:absolute;left:0;top:-${top}px;width:${width}px;height:${height}px}</style><img src="data:image/svg+xml;base64,${src}">`;
      await win.loadURL(`data:text/html;base64,${Buffer.from(page, 'utf8').toString('base64')}`);
      // The first frame after loading may still be empty.
      await new Promise((r) => setTimeout(r, 120));
      const shot = await win.webContents.capturePage({ x: 0, y: 0, width, height: PIECE });
      const size = shot.getSize();
      const piece = size.width === width && size.height === PIECE ? shot : shot.resize({ width, height: PIECE });
      pieces.push(piece.toBitmap().subarray(0, width * 4 * Math.min(PIECE, height - top)));
    }
    return nativeImage.createFromBitmap(Buffer.concat(pieces), { width, height }).toPNG();
  } finally {
    win.destroy();
  }
}
