import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import QRCode from 'qrcode';
import { PNG } from 'pngjs';

const require = createRequire(import.meta.url);
const core = require('../extension/src/qr-core.js');

// The extension's own decoder files. zxing-reader.js is loaded as a classic (non-module)
// script, exactly as importScripts() and <script> load it in the extension.
const LIB = new URL('../extension/lib/', import.meta.url);
globalThis.ImageData ??= class ImageData {
  constructor(data, width, height) { this.data = data; this.width = width; this.height = height; this.colorSpace = 'srgb'; }
};
vm.runInThisContext(readFileSync(new URL('zxing-reader.js', LIB), 'utf8'), { filename: 'zxing-reader.js' });
const decoder = require('../extension/src/decoder.js');
const read = decoder.read;

before(async () => {
  // No network: any fetch during start-up or decoding fails the tests.
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('decoder tried to use the network'); };
  try {
    await decoder.init({ wasmBinary: readFileSync(new URL('zxing_reader.wasm', LIB)).buffer });
    await read({ data: new Uint8ClampedArray(64 * 64 * 4).fill(255), width: 64, height: 64 });
  } finally {
    globalThis.fetch = realFetch;
  }
});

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

test('decoder: reads a generated QR, with its corners', async () => {
  const img = await qrImageData('https://example.com/hello', 8);
  const [r] = await read(img);
  assert.equal(r.text, 'https://example.com/hello');
  assert.ok(r.location.topLeftCorner.x > 0 && r.location.bottomRightCorner.x > r.location.topLeftCorner.x);
});

test('decoder: reads a tiny QR (1 px per module)', async () => {
  const img = await qrImageData('https://example.com/tiny', 1);
  const [r] = await read(img);
  assert.equal(r && r.text, 'https://example.com/tiny');
});

test('decoder: reads a light-on-dark QR (dark-mode pages)', async () => {
  const img = await qrImageData('https://example.com/dark', 4);
  for (let i = 0; i < img.data.length; i += 4) for (let c = 0; c < 3; c++) img.data[i + c] = 255 - img.data[i + c];
  const [r] = await read(img);
  assert.equal(r && r.text, 'https://example.com/dark');
});

test('decoder: the bundled script parses as a classic script and fetches nothing remote', () => {
  const src = readFileSync(new URL('zxing-reader.js', LIB), 'utf8');
  assert.doesNotThrow(() => new vm.Script(src));
  const dec = readFileSync(new URL('../extension/src/decoder.js', import.meta.url), 'utf8');
  assert.match(dec, /chrome\.runtime\.getURL\(WASM_FILE\)/); // wasm comes from the extension itself
  assert.match(dec, /locateFile: \(path\) => path/);          // never the library's CDN default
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
  const found = await core.findAllCodes(screen, read);
  assert.deepEqual(found.map((f) => f.text).sort(), ['https://example.com/second', 'https://pump.fun/coin/' + CA]);
  const second = found.find((f) => f.text.includes('example'));
  assert.ok(second.location.topLeftCorner.x > 600 && second.location.topLeftCorner.y > 300);
});

test('findAllCodes: two codes close together (same scan tiles) are both found', async () => {
  const a = await qrImageData('javascript:alert(1)', 3);
  const b = await qrImageData('https://example.com/second', 2);
  const screen = composite(1024, 768, [{ img: a, x: 80, y: 430 }, { img: b, x: 420, y: 470 }]);
  const texts = (await core.findAllCodes(screen, read)).map((f) => f.text).sort();
  assert.deepEqual(texts, ['https://example.com/second', 'javascript:alert(1)']);
});

test('decodeAt: clicking on a code decodes that code, even next to another one', async () => {
  const a = await qrImageData('javascript:alert(1)', 3);          // ~99 px at (80, 430)
  const b = await qrImageData('https://example.com/second', 2);  // ~66 px at (420, 470)
  const big = await qrImageData('https://pump.fun/coin/' + CA, 10); // ~450 px at (560, 20)
  const screen = composite(1024, 768, [{ img: a, x: 80, y: 430 }, { img: b, x: 420, y: 470 }, { img: big, x: 560, y: 20 }]);
  const near = (x, y) => core.decodeAt(screen, x, y, read);
  assert.equal((await near(130, 480)).text, 'javascript:alert(1)');
  assert.equal((await near(453, 503)).text, 'https://example.com/second');
  assert.equal((await near(790, 250)).text, 'https://pump.fun/coin/' + CA); // bigger than the first crop
  assert.ok((await near(453, 503)).location.topLeftCorner.x > 400); // location in screen pixels
  assert.equal(await near(300, 300), null); // empty area
});

test('decodeAt: two codes almost touching: each click gets its own code', async () => {
  const a = await qrImageData('https://example.com/left', 3);
  const b = await qrImageData('https://example.com/right', 3);
  const screen = composite(1024, 600, [{ img: a, x: 300, y: 200 }, { img: b, x: 300 + a.width + 2, y: 200 }]);
  assert.equal((await core.decodeAt(screen, 300 + a.width / 2, 200 + a.height / 2, read)).text, 'https://example.com/left');
  assert.equal((await core.decodeAt(screen, 302 + a.width + b.width / 2, 200 + b.height / 2, read)).text, 'https://example.com/right');
});

test('decodeAt: works on an image smaller than the crop sizes', async () => {
  const img = await qrImageData('https://example.com/small', 2);
  assert.equal((await core.decodeAt(img, img.width / 2, img.height / 2, read)).text, 'https://example.com/small');
});

test('findAllCodes: empty screen returns []', async () => {
  const w = 640, h = 480;
  assert.deepEqual(await core.findAllCodes({ data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h }, read), []);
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

test('decoder: returns [] for a blank image', async () => {
  const w = 200, h = 200;
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  assert.deepEqual(await read({ data, width: w, height: h }), []);
});

test('crop: copies a rectangle', () => {
  const img = { data: new Uint8ClampedArray(4 * 4 * 4).map((_, i) => i), width: 4, height: 4 };
  const c = core.crop(img, 1, 2, 2, 1);
  assert.deepEqual([...c.data], [...img.data.subarray(36, 44)]);
  assert.equal(c.width, 2);
});

test('linkFromSelection: highlighted text becomes a link for the QR code', () => {
  assert.equal(core.linkFromSelection('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(core.linkFromSelection('  (https://example.com/page).'), 'https://example.com/page');
  assert.equal(core.linkFromSelection('example.com/launch'), 'https://example.com/launch');
  assert.equal(core.linkFromSelection('www.example.co.uk'), 'https://www.example.co.uk');
  assert.equal(core.linkFromSelection('"pump.fun/coin/abcpump",'), 'https://pump.fun/coin/abcpump');
  // Not a link: kept as it is, so any text can still become a code.
  assert.equal(core.linkFromSelection('Meet at 5pm'), 'Meet at 5pm');
  assert.equal(core.linkFromSelection('javascript:alert(1)'), 'javascript:alert(1)');
  assert.equal(core.linkFromSelection(''), '');
});
