import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import QRCode from 'qrcode';
import { PNG } from 'pngjs';

const require = createRequire(import.meta.url);
const core = require('../extension/src/qr-core.js');
const jsQR = require('../extension/lib/jsQR.js');

const CA = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr'.slice(0, 40) + 'pump';

test('classify: http(s) is web', () => {
  assert.deepEqual(core.classify('https://example.com/a?b=1'),
    { kind: 'web', text: 'https://example.com/a?b=1', url: 'https://example.com/a?b=1' });
  assert.equal(core.classify('http://x.org').kind, 'web');
});

test('classify: other schemes and plain text are not web', () => {
  assert.equal(core.classify('javascript:alert(1)').kind, 'other');
  assert.equal(core.classify('WIFI:S:home;T:WPA;P:secret;;').kind, 'other');
  assert.equal(core.classify('hello world').kind, 'other');
  assert.equal(core.classify('  https://example.com  ').kind, 'web');
});

test('extractPumpAddress: valid address', () => {
  assert.equal(CA.length, 44);
  assert.equal(core.extractPumpAddress(`https://pump.fun/coin/${CA}`), CA);
  assert.equal(core.extractPumpAddress(`https://www.pump.fun/coin/${CA}/`), CA);
});

test('extractPumpAddress: query and hash are dropped', () => {
  assert.equal(core.extractPumpAddress(`https://pump.fun/coin/${CA}?ref=abc#x`), CA);
});

test('extractPumpAddress: rejects non-matching links', () => {
  assert.equal(core.extractPumpAddress(`https://evil.com/coin/${CA}`), null);
  assert.equal(core.extractPumpAddress(`https://pump.fun.evil.com/coin/${CA}`), null);
  assert.equal(core.extractPumpAddress(`https://pump.fun/coin/${CA.slice(0, -4)}abcd`), null);
  assert.equal(core.extractPumpAddress(`https://pump.fun/coin/${CA}/trades`), null);
  assert.equal(core.extractPumpAddress(`https://pump.fun/board`), null);
  assert.equal(core.extractPumpAddress(`https://pump.fun/coin/0OIlpump`), null);
  assert.equal(core.extractPumpAddress('not a url'), null);
});

async function qrImageData(text, scale) {
  const buf = await QRCode.toBuffer(text, { scale, margin: 4 });
  const png = PNG.sync.read(buf);
  return { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
}

test('decodeImageData: decodes a generated QR', async () => {
  const img = await qrImageData('https://example.com/hello', 8);
  const r = core.decodeImageData(img, jsQR);
  assert.equal(r.text, 'https://example.com/hello');
  assert.ok(r.location.topLeftCorner);
});

test('decodeImageData: decodes a tiny QR (needs upscale)', async () => {
  const img = await qrImageData('https://example.com/tiny', 1);
  const r = core.decodeImageData(img, jsQR);
  assert.equal(r && r.text, 'https://example.com/tiny');
});

function composite(w, h, parts) {
  const data = new Uint8ClampedArray(w * h * 4).fill(240);
  for (const { img, x, y } of parts) {
    for (let r = 0; r < img.height; r++) {
      data.set(img.data.subarray(r * img.width * 4, (r + 1) * img.width * 4), ((y + r) * w + x) * 4);
    }
  }
  return { data, width: w, height: h };
}

test('findAllCodes: finds two codes on one screen, with screen positions', async () => {
  const a = await qrImageData('https://pump.fun/coin/' + CA, 5);
  const b = await qrImageData('https://example.com/second', 4);
  const screen = composite(1024, 768, [{ img: a, x: 80, y: 120 }, { img: b, x: 600, y: 300 }]);
  const found = core.findAllCodes(screen, jsQR);
  assert.deepEqual(found.map((f) => f.text).sort(), ['https://example.com/second', 'https://pump.fun/coin/' + CA]);
  const second = found.find((f) => f.text.includes('example'));
  assert.ok(second.location.topLeftCorner.x > 600 && second.location.topLeftCorner.y > 300);
});

test('findAllCodes: two codes close together (same scan tiles) are both found', async () => {
  const a = await qrImageData('javascript:alert(1)', 3);
  const b = await qrImageData('https://example.com/second', 2);
  const screen = composite(1024, 768, [{ img: a, x: 80, y: 430 }, { img: b, x: 420, y: 470 }]);
  const texts = core.findAllCodes(screen, jsQR).map((f) => f.text).sort();
  assert.deepEqual(texts, ['https://example.com/second', 'javascript:alert(1)']);
});

test('decodeAt: clicking on a code decodes that code, even next to another one', async () => {
  const a = await qrImageData('javascript:alert(1)', 3);          // ~99 px at (80, 430)
  const b = await qrImageData('https://example.com/second', 2);  // ~66 px at (420, 470)
  const big = await qrImageData('https://pump.fun/coin/' + CA, 10); // ~450 px at (560, 20)
  const screen = composite(1024, 768, [{ img: a, x: 80, y: 430 }, { img: b, x: 420, y: 470 }, { img: big, x: 560, y: 20 }]);
  const near = (x, y) => core.decodeAt(screen, x, y, jsQR);
  assert.equal(near(130, 480).text, 'javascript:alert(1)');
  assert.equal(near(453, 503).text, 'https://example.com/second');
  assert.equal(near(790, 250).text, 'https://pump.fun/coin/' + CA); // bigger than the first crop
  assert.ok(near(453, 503).location.topLeftCorner.x > 400); // location in screen pixels
  assert.equal(near(300, 300), null); // empty area
});

test('findAllCodes: empty screen returns []', () => {
  const w = 640, h = 480;
  assert.deepEqual(core.findAllCodes({ data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h }, jsQR), []);
});

test('cropRegion: element rect -> screenshot pixels, padded and clamped', () => {
  // 2x screenshot of a 1000x500 CSS viewport.
  assert.deepEqual(core.cropRegion({ left: 100, top: 50, width: 200, height: 200 }, 500, 2000, 1000),
    [184, 84, 432, 432]);
  // Partly off the left/top edge: clamped at 0.
  assert.deepEqual(core.cropRegion({ left: -20, top: -10, width: 100, height: 100 }, 500, 2000, 1000),
    [0, 0, 176, 196]);
  // Entirely off-screen: null.
  assert.equal(core.cropRegion({ left: 0, top: 600, width: 100, height: 100 }, 500, 2000, 1000), null);
});

test('codeCenterInView: decoded code location in a screenshot crop -> viewport CSS px', () => {
  const loc = { topLeftCorner: { x: 10, y: 20 }, topRightCorner: { x: 110, y: 20 },
    bottomLeftCorner: { x: 10, y: 120 }, bottomRightCorner: { x: 110, y: 120 } };
  assert.deepEqual(core.locationCenter(loc), { x: 60, y: 70 });
  // crop starts at (400, 200) in a 2x screenshot (1000 px tall) of a 500 px tall viewport
  assert.deepEqual(core.codeCenterInView([400, 200, 300, 300], loc, 500, 1000), { x: 230, y: 135 });
});

test('decodeImageData: returns null for a blank image', () => {
  const w = 200, h = 200;
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  assert.equal(core.decodeImageData({ data, width: w, height: h }, jsQR), null);
});
