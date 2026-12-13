# Post-process the Fitbit Air head renders into the Health window's light states.
# usage: python post.py <rawdir> <outdir> <glow>
#   rawdir/<state>/obsidian-head-00.webp for off and every lit state (1280x800, --start 175)
# Every state is the unlit frame with only the light's neighbourhood taken from its own render,
# plus a soft bloom, so the body is pixel-identical across states (no flicker on crossfades).
import sys, os
import numpy as np
from PIL import Image, ImageFilter

raw, out, glow = sys.argv[1], sys.argv[2], float(sys.argv[3])
STATES = ['calm', 'steady', 'high', 'vhigh', 'error', 'saved', 'sync']
os.makedirs(out, exist_ok=True)

def load(n):
    im = Image.open(os.path.join(raw, n, 'obsidian-head-00.webp')).convert('RGBA')
    W, H = im.size
    return np.asarray(im.crop((int(W * 0.08), int(H * 0.26), int(W * 0.92), H))).astype(np.float32)

def finish(im):
    h, w = im.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    # the shadow: full under the watch, fading to nothing well before the edges
    d = np.sqrt(((xx - w * 0.5) / (w * 0.40)) ** 2 + ((yy - h * 0.66) / (h * 0.30)) ** 2)
    fall = np.clip((1.15 - d) / 0.55, 0, 1); fall = fall * fall * (3 - 2 * fall)
    shadow = (im[..., :3].max(-1) < 10) & (im[..., 3] < 110)
    a = im[..., 3].copy(); a[shadow] = a[shadow] * fall[shadow]
    # the strap fades out at the bottom (22 %) and the sides (5 %)
    fb = np.clip((h - yy) / (h * 0.22), 0, 1); fb = fb * fb * (3 - 2 * fb)
    fs = np.clip(np.minimum(xx, w - 1 - xx) / (w * 0.05), 0, 1); fs = fs * fs * (3 - 2 * fs)
    im[..., 3] = a * fb * fs
    return im

off = load('off')
# where the light is: the pixels the brightest lit state changes
probe = load('sync')
diff = np.abs(probe[..., :3] - off[..., :3]).max(-1)
ys, xs = np.where(diff > 6)
cy, cx = int(np.median(ys)), int(np.median(xs))
print('light at', cx, cy, 'of', off.shape[1], off.shape[0])
h, w = off.shape[:2]
yy, xx = np.mgrid[0:h, 0:w]
mask = np.clip(1.0 - np.sqrt(((xx - cx) / 70.0) ** 2 + ((yy - cy) / 40.0) ** 2), 0, 1)
mask = mask * mask * (3 - 2 * mask)

base = finish(off.copy())
Image.fromarray(base.clip(0, 255).astype(np.uint8)).save(os.path.join(out, 'head-off.webp'), 'WEBP', quality=92, alpha_quality=100, method=6)
for n in STATES:
    lit = load(n)
    im = base.copy()
    d = (lit[..., :3] - off[..., :3]) * mask[..., None]
    im[..., :3] = im[..., :3] + d
    # bloom: a tight core glow and a wider soft one, from the light's own colour
    e = np.clip(d, 0, 255).astype(np.uint8)
    src = Image.fromarray(e)
    b1 = np.asarray(src.filter(ImageFilter.GaussianBlur(4))).astype(np.float32)
    b2 = np.asarray(src.filter(ImageFilter.GaussianBlur(14))).astype(np.float32)
    b3 = np.asarray(src.filter(ImageFilter.GaussianBlur(38))).astype(np.float32)
    bloom = (b1 * 1.2 + b2 * 3.4 + b3 * 4.2) * glow
    im[..., :3] = im[..., :3] + bloom
    # the glow shows on the window's background too
    im[..., 3] = np.maximum(im[..., 3], np.clip(bloom.max(-1) * 1.4, 0, 255))
    # only the light's neighbourhood is kept: the layer sits over head-off, which is identical elsewhere
    region = np.clip(1.0 - np.sqrt(((xx - cx) / 170.0) ** 2 + ((yy - cy) / 110.0) ** 2), 0, 1) * 3
    im[..., 3] = im[..., 3] * np.clip(region, 0, 1)
    Image.fromarray(im.clip(0, 255).astype(np.uint8)).save(os.path.join(out, f'head-{n}.webp'), 'WEBP', quality=92, alpha_quality=100, method=6)
print('ok', out)
