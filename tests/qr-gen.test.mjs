import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import QRCode from 'qrcode';

const require = createRequire(import.meta.url);
const QRGen = require('../extension/src/qr-gen.js');

const LIB = new URL('../extension/lib/', import.meta.url);
globalThis.ImageData ??= class ImageData {
  constructor(data, width, height) { this.data = data; this.width = width; this.height = height; this.colorSpace = 'srgb'; }
};
vm.runInThisContext(readFileSync(new URL('zxing-reader.js', LIB), 'utf8'), { filename: 'zxing-reader.js' });
const decoder = require('../extension/src/decoder.js');

before(() => decoder.init({ wasmBinary: readFileSync(new URL('zxing_reader.wasm', LIB)).buffer }));

// Text of exactly n UTF-8 bytes, varied so the data isn't repetitive.
const textOf = (n, seed = 0) => Array.from({ length: n }, (_, i) => String.fromCharCode(33 + ((i * 7 + seed) % 90))).join('');

// Draws the grid at `px` pixels per module with a 4-module quiet zone. blank(x, y) -> module painted grey instead.
function raster(qr, px = 3, blank = () => false) {
  const n = (qr.size + 8) * px;
  const data = new Uint8ClampedArray(n * n * 4).fill(255);
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      const v = blank(x, y) ? 140 : qr.modules[y * qr.size + x] ? 0 : 255;
      if (v === 255) continue;
      for (let dy = 0; dy < px; dy++) {
        for (let dx = 0; dx < px; dx++) {
          const i = (((y + 4) * px + dy) * n + (x + 4) * px + dx) * 4;
          data[i] = data[i + 1] = data[i + 2] = v;
        }
      }
    }
  }
  return { data, width: n, height: n };
}

test('matches a reference encoder module for module (every version, every level)', () => {
  for (const ecl of ['L', 'M', 'Q', 'H']) {
    for (let ver = 1; ver <= 40; ver++) {
      // The largest text that fits this version (fills every data codeword).
      const text = textOf(QRGen.maxBytes(ecl, ver), ver);
      const mask = ver % 8;
      const mine = QRGen.encode(text, { ecl, boost: false, mask });
      if (mine.version !== ver) continue; // this version is skipped by a jump in capacity
      const ref = QRCode.create([{ data: text, mode: 'byte' }], { errorCorrectionLevel: ecl, version: ver, maskPattern: mask });
      assert.equal(mine.size, ref.modules.size, `${ecl} v${ver} size`);
      const diff = mine.modules.findIndex((b, i) => b !== (ref.modules.data[i] ? 1 : 0));
      assert.equal(diff, -1, `${ecl} v${ver}: first different module at ${diff}`);
    }
  }
});

test('codes read back with the decoder, including UTF-8 text', async () => {
  const samples = [
    'https://pump.fun/coin/7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmpump',
    'https://example.com/',
    'Hello, wörld ✓ 你好',
    'WIFI:S:home;T:WPA;P:secret;;',
    textOf(300),
  ];
  for (const text of samples) {
    for (const ecl of ['L', 'M', 'H']) {
      const res = await decoder.read(raster(QRGen.encode(text, { ecl })));
      assert.equal(res[0] && res[0].text, text, `${ecl}: ${text.slice(0, 30)}`);
    }
  }
});

test('branded codes still read with the logo area blanked out', async () => {
  for (let len = 1; len <= 250; len += 13) {
    const text = 'https://x.co/' + textOf(len, len);
    const qr = QRGen.encode(text, { ecl: 'H', minVersion: 4 });
    const { start, n } = QRGen.logoArea(qr.size);
    const blank = (x, y) => x >= start - 1 && x < start + n + 1 && y >= start - 1 && y < start + n + 1;
    const res = await decoder.read(raster(qr, 3, blank));
    assert.equal(res[0] && res[0].text, text, `v${qr.version}`);
  }
});

test('too much text is refused', () => {
  assert.throws(() => QRGen.encode(textOf(QRGen.maxBytes('H') + 1), { ecl: 'H' }), RangeError);
  assert.doesNotThrow(() => QRGen.encode(textOf(QRGen.maxBytes('H')), { ecl: 'H' }));
});

test('fast: a typical link encodes in well under a millisecond', () => {
  const url = 'https://pump.fun/coin/7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmpump';
  for (let i = 0; i < 20; i++) QRGen.encode(url, { ecl: 'H' }); // warm up
  const t = performance.now();
  for (let i = 0; i < 200; i++) QRGen.encode(url, { ecl: 'H' });
  const each = (performance.now() - t) / 200;
  assert.ok(each < 1, `${each.toFixed(3)} ms per code`);
});
