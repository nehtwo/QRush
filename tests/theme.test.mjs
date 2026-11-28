import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const QRTheme = require('../extension/src/theme.js');
const QRDither = require('../extension/src/dither.js');
require('../extension/src/artwork.js');
const { QRArtwork } = globalThis;

const css = readFileSync(new URL('../extension/theme.css', import.meta.url), 'utf8');

test('the four themes, with Monochrome the default', () => {
  assert.deepEqual(QRTheme.THEMES.map((t) => t.name), ['Blue Screen', 'Terminal', 'Radiation', 'Monochrome']);
  assert.equal(QRTheme.DEFAULT, 'mono');
});

test('theme.js and theme.css hold the same colours', () => {
  for (const t of QRTheme.THEMES) {
    const rule = new RegExp(`data-theme="${t.id}"\\]\\s*\\{([^}]*)\\}`).exec(css);
    assert.ok(rule, t.id);
    for (const key of ['base', 'dither', 'highlight']) {
      const m = new RegExp(`--${key}:\\s*(#[0-9a-f]{6})`, 'i').exec(rule[1]);
      assert.equal(m && m[1].toUpperCase(), t[key].toUpperCase(), `${t.id} --${key}`);
    }
  }
});

test('overlay variables fall back to the default theme for unknown ids', () => {
  assert.match(QRTheme.cssVars('terminal'), /--base: #001100;/);
  assert.equal(QRTheme.cssVars('nope'), QRTheme.cssVars('mono'));
});

// WCAG contrast ratio between two hex colours.
function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = QRDither.rgb(hex).map((c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('text is readable in every theme (at least 4.5:1)', () => {
  for (const t of QRTheme.THEMES) {
    assert.ok(contrast(t.highlight, t.base) >= 4.5, `${t.id} main text`);
    assert.ok(contrast(t.dither, t.base) >= 4.5, `${t.id} secondary text / primary buttons`);
  }
});

test('Bayer 4x4: 0 is all dark, 1 all light, each step of 1/16 lights one more pixel', () => {
  assert.deepEqual([...QRDither.BAYER4].sort((a, b) => a - b), [...Array(16).keys()]);
  const lit = (b) => {
    let n = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (QRDither.isLight(x, y, b)) n++;
    return n;
  };
  assert.equal(lit(0), 0);
  assert.equal(lit(1), 16);
  for (let k = 0; k <= 16; k++) assert.equal(lit(k / 16), k, `brightness ${k}/16`);
});

test('colour parsing', () => {
  assert.deepEqual(QRDither.rgb('#0000AA'), [0, 0, 170]);
  assert.deepEqual(QRDither.rgb('#fff'), [255, 255, 255]);
  assert.deepEqual(QRDither.rgb('rgb(34, 204, 68)'), [34, 204, 68]);
});

test('artwork: 107x83, centred 21x21 code on a 77px panel, 58x14 lettering', () => {
  assert.equal(QRArtwork.W, 107);
  assert.equal(QRArtwork.H, 83);
  const L = QRArtwork.build();
  assert.deepEqual([L.text.w, L.text.h], [58, 14]);
  assert.ok(Math.abs(L.text.x * 2 + L.text.w - 107) <= 1 && Math.abs(L.text.y * 2 + L.text.h - 83) <= 1, 'lettering centred');
  // The panel's ragged edge never reaches the modules (margin 7, trims at most 4).
  const W = 107, PX = 15, PY = 3;
  for (let y = PY + 4; y < PY + 73; y++) for (let x = PX + 4; x < PX + 73; x++) assert.equal(L.panel[y * W + x], 1, `${x},${y}`);
  // Corner squares stay intact: the top-left one's outer ring is solid.
  for (let i = 0; i < 21; i++) {
    assert.equal(L.ink[(PY + 7) * W + PX + 7 + i], 1, 'top edge of the corner square');
    assert.equal(L.ink[(PY + 7 + i) * W + PX + 7], 1, 'left edge of the corner square');
  }
});

test('artwork: the backdrop is a wave from 0.05 to 0.55 that sweeps right and loops every 72 px', () => {
  const L = QRArtwork.build();
  const a = QRArtwork.brightness({ phase: 0 }), b = QRArtwork.brightness({ phase: 2 }), loop = QRArtwork.brightness({ phase: 72 });
  let min = 1, max = 0;
  for (let y = 0; y < 83; y++) {
    for (let x = 0; x < 107; x++) {
      const i = y * 107 + x;
      if (L.panel[i] || L.shadow[0][i]) continue;
      min = Math.min(min, a(x, y));
      max = Math.max(max, a(x, y));
      assert.ok(Math.abs(a(x, y) - loop(x, y)) < 1e-9, 'seamless loop');
      if (x >= 2 && !L.panel[i - 2] && !L.shadow[0][i - 2]) assert.ok(Math.abs(b(x, y) - a(x - 2, y)) < 1e-9, 'moves 2 px to the right per step');
    }
  }
  assert.ok(min >= 0.05 - 1e-9 && min < 0.06 && max <= 0.55 + 1e-9 && max > 0.54, `${min}..${max}`);
});

test('artwork: the graphic has static shading; no wave passes over it', () => {
  const L = QRArtwork.build();
  const a = QRArtwork.brightness({ phase: 0 }), b = QRArtwork.brightness({ phase: 36 });
  let lo = 1, hi = 0;
  for (let i = 0; i < 107 * 83; i++) {
    if (!L.panel[i]) continue;
    const x = i % 107, y = Math.floor(i / 107);
    assert.equal(a(x, y), b(x, y));
    if (!L.letter[i] && !L.shadow[0][i]) { lo = Math.min(lo, L.grad[i]); hi = Math.max(hi, L.grad[i]); }
  }
  assert.ok(lo >= 0.15 && hi <= 0.4 && hi - lo > 0.2, `gradient ${lo}..${hi}`);
});

test('artwork: letters pop out up to 2 px and back over 36 frames, with a solid shadow', () => {
  const lifts = [...Array(36).keys()].map(QRArtwork.liftAt);
  assert.equal(lifts[0], 0, 'starts at rest');
  assert.equal(Math.max(...lifts), 2);
  for (let f = 1; f < 37; f++) assert.ok(Math.abs(QRArtwork.liftAt(f) - QRArtwork.liftAt(f - 1)) <= 1, '1-pixel steps');
  assert.equal(QRArtwork.liftAt(36), 0, 'loops');

  const L = QRArtwork.build();
  const count = (m) => m.reduce((n, v) => n + v, 0);
  assert.ok(count(L.shadow[2]) > count(L.shadow[0]), 'shadow lengthens as the letters rise');
  // At full lift every face pixel is the resting letter moved 2 px up and left, at the same brightness.
  const up = QRArtwork.brightness({ f: 18 });
  for (let i = 0; i < 107 * 83; i++) {
    if (!L.letter[i]) continue;
    const x = i % 107 - 2, y = Math.floor(i / 107) - 2;
    assert.ok(up(x, y) >= 0.9);
    const j = i + 2 * 107 + 2; // rest + 2 px: shadow, unless another letter's lifted face covers it
    if (!L.letter[j + 2 * 107 + 2]) assert.equal(up(x + 4, y + 4), 0, 'shadow 2 px below and right of rest');
  }
});

test('artwork: 107x83, 21x21 modules on a 77px ragged panel, 58x14 lettering, corner squares intact', () => {
  const L = QRArtwork.build();
  assert.deepEqual([QRArtwork.W, QRArtwork.H, L.text.w, L.text.h], [107, 83, 58, 14]);
  const W = 107, PX = 15, PY = 3;
  for (let y = PY + 4; y < PY + 73; y++) for (let x = PX + 4; x < PX + 73; x++) assert.equal(L.panel[y * W + x], 1, `${x},${y}`);
  for (let i = 0; i < 21; i++) {
    assert.equal(L.ink[(PY + 7) * W + PX + 7 + i], 1, 'top edge of the corner square');
    assert.equal(L.ink[(PY + 7 + i) * W + PX + 7], 1, 'left edge of the corner square');
  }
});

test('artwork: pointer parallax and click pop move the whole graphic; a pop leaves a solid shadow', () => {
  const L = QRArtwork.build();
  const rest = QRArtwork.brightness({}), moved = QRArtwork.brightness({ gx: 3, gy: 1 });
  for (let i = 0; i < 107 * 83; i++) {
    if (!L.panel[i]) continue;
    const x = i % 107, y = Math.floor(i / 107);
    if (x + 3 < 107 && y + 1 < 83) assert.equal(moved(x + 3, y + 1), rest(x, y));
  }
  assert.ok(QRArtwork.onGraphic(53, 41) && !QRArtwork.onGraphic(2, 2), 'only the graphic is clickable');
  // Popped 2 px up and left: its resting outline, now uncovered, is solid --base.
  const popped = QRArtwork.brightness({ gx: -2, gy: -2, pop: 2 });
  const edge = [...Array(107 * 83).keys()].filter((i) => L.panel[i] && !QRArtwork.onGraphic(i % 107, Math.floor(i / 107), -2, -2));
  assert.ok(edge.length > 50);
  for (const i of edge) assert.equal(popped(i % 107, Math.floor(i / 107)), 0);
});

test('logo: stacked letters, QR on top and ush below, in the theme colours on a clear background', () => {
  const QRLogo = require('../extension/src/logo.js');
  const px = QRLogo.pixels();
  assert.equal(px.length, 32 * 32);
  assert.deepEqual([...new Set(px)].sort(), ['base', 'dither', 'highlight', null].sort());
  const at = (x, y) => px[y * 32 + x];
  const filled = (x0, y0, x1, y1) => { let n = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (at(x, y)) n++; return n; };
  assert.ok(filled(1, 2, 14, 15) > 60, 'Q on the top row');
  assert.ok(filled(17, 2, 30, 15) > 60, 'R on the top row');
  assert.ok(filled(1, 18, 29, 29) > 60, 'ush on the bottom row');
  // QR has checkerboard faces; ush has solid light faces.
  const qr = [...Array(14 * 14).keys()].map((i) => at(1 + (i % 14), 2 + Math.floor(i / 14)));
  assert.ok(qr.includes('base') && qr.includes('dither') && !qr.includes('highlight'), 'QR checkerboard');
  const ush = [...Array(29 * 12).keys()].map((i) => at(1 + (i % 29), 18 + Math.floor(i / 29)));
  assert.ok(ush.filter((k) => k === 'highlight').length > 30, 'ush light faces');
  assert.equal(at(0, 0), null, 'clear corners');
});

test('logo: 16px is a simplified QR; larger sizes use whole-pixel scales', () => {
  const QRLogo = require('../extension/src/logo.js');
  assert.equal(QRLogo.smallPixels().length, 256);
  assert.deepEqual([16, 32, 48, 128].map((s) => { const l = QRLogo.layout(s); return [l.grid, l.scale, l.offset]; }),
    [[16, 1, 0], [32, 1, 0], [32, 1, 8], [32, 4, 0]]);
  assert.deepEqual((({ scale, offset }) => [scale, offset])(QRLogo.layout(128, { icon: true })), [3, 16], 'store icon: 96px art, 16px padding');
});

test('logo: the manifest icons match the pixel art (default theme)', async () => {
  const { PNG } = await import('pngjs');
  const QRLogo = require('../extension/src/logo.js');
  const t = QRTheme.THEMES.find((x) => x.id === QRTheme.DEFAULT);
  for (const size of [16, 32, 48, 128]) {
    const { px, grid, scale, offset } = QRLogo.layout(size, { icon: true });
    const png = PNG.sync.read(readFileSync(new URL(`../extension/icons/${size}.png`, import.meta.url)));
    assert.equal(png.width, size);
    for (let i = 0; i < px.length; i++) {
      const x = offset + (i % grid) * scale, y = offset + Math.floor(i / grid) * scale;
      const k = (y * size + x) * 4;
      if (!px[i]) { assert.equal(png.data[k + 3], 0, `${size}px clear pixel ${i}`); continue; }
      const hex = '#' + [0, 1, 2].map((c) => png.data[k + c].toString(16).padStart(2, '0')).join('').toUpperCase();
      assert.equal(hex, t[px[i]].toUpperCase(), `${size}px pixel ${i}`);
    }
  }
});
