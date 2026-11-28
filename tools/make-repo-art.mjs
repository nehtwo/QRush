// Repository artwork in the Blue Screen theme, drawn from the same pixel art as the extension:
//   docs/logo.png            the logo on a light panel, 266x266 (7x) (README)
//   docs/social-preview.png  1280x640 link preview for GitHub (Settings -> Social preview)
// Run: node tools/make-repo-art.mjs
import { PNG } from 'pngjs';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const QRDither = require('../extension/src/dither.js');
const QRLogo = require('../extension/src/logo.js');
const QRTheme = require('../extension/src/theme.js');

const theme = QRTheme.THEMES.find((t) => t.id === 'bluescreen');
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const dir = new URL('../docs/', import.meta.url);
mkdirSync(dir, { recursive: true });

function canvas(w, h, fill = null) {
  const png = new PNG({ width: w, height: h });
  if (fill) for (let i = 0; i < w * h; i++) png.data.set([...rgb(fill), 255], i * 4);
  return png;
}
function dot(png, x, y, s, color) {
  const c = [...rgb(color), 255];
  for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) png.data.set(c, ((y + dy) * png.width + x + dx) * 4);
}
function logo(png, x0, y0, scale) {
  const px = QRLogo.pixels();
  for (let i = 0; i < px.length; i++) {
    if (px[i]) dot(png, x0 + (i % QRLogo.GRID) * scale, y0 + Math.floor(i / QRLogo.GRID) * scale, scale, theme[px[i]]);
  }
}

// The logo on a --highlight panel with a --base border (the checkerboard letters need a light
// background to read well), `scale` px per logo pixel.
function plate(png, x0, y0, scale) {
  const pad = 3 * scale, size = QRLogo.GRID * scale + pad * 2, border = Math.max(2, scale / 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = x < border || y < border || x >= size - border || y >= size - border;
      png.data.set([...rgb(edge ? theme.base : theme.highlight), 255], ((y0 + y) * png.width + x0 + x) * 4);
    }
  }
  logo(png, x0 + pad, y0 + pad, scale);
  return size;
}

// README logo: 38 x 7 = 266 px.
const small = canvas(266, 266);
plate(small, 0, 0, 7);
writeFileSync(new URL('logo.png', dir), PNG.sync.write(small));

// Social preview: the logo on --base, with dithered bands top and bottom (4x4 Bayer, 8px dots).
const W = 1280, H = 640, D = 8;
const card = canvas(W, H, theme.base);
for (let y = 0; y < H / D; y++) {
  const fromEdge = Math.min(y, H / D - 1 - y);
  const b = Math.max(0, 0.55 - fromEdge * 0.07);
  for (let x = 0; x < W / D; x++) if (QRDither.isLight(x, y, b)) dot(card, x * D, y * D, D, theme.dither);
}
const S = 12, size = (QRLogo.GRID + 6) * S;
plate(card, (W - size) / 2, (H - size) / 2, S);
writeFileSync(new URL('social-preview.png', dir), PNG.sync.write(card));

// Chrome Web Store: small promo tile (440x280, same design) and the store icon (the 128px icon).
const store = new URL('../store/', import.meta.url);
mkdirSync(store, { recursive: true });
const tile = canvas(440, 280, theme.base);
for (let y = 0; y < 280 / 4; y++) {
  const b = Math.max(0, 0.55 - Math.min(y, 280 / 4 - 1 - y) * 0.09);
  for (let x = 0; x < 440 / 4; x++) if (QRDither.isLight(x, y, b)) dot(tile, x * 4, y * 4, 4, theme.dither);
}
const T = 5, tileSize = (QRLogo.GRID + 6) * T;
plate(tile, (440 - tileSize) / 2, (280 - tileSize) / 2, T);
writeFileSync(new URL('promo-small-440x280.png', store), PNG.sync.write(tile));
copyFileSync(new URL('../extension/icons/128.png', import.meta.url), new URL('icon-128.png', store));
console.log('docs/logo.png, docs/social-preview.png, store/promo-small-440x280.png and store/icon-128.png written');
