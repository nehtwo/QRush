// QR decoder benchmark: QRush's decoder against the open-source libraries that popular QR
// browser add-ons are built on. Every decoder gets the same simulated 1920x1080 screenshots
// (saved as JPEG at quality 92, like Chrome's tab capture), as raw pixels, and is timed from
// pixels in to decoded text out, using each library's default settings.
// Run with `npm run bench` (headless Chrome, prints a table), or open this page through
// tools/serve.mjs. Results end up in window.__bench.
import QrScanner from '/node_modules/qr-scanner/qr-scanner.min.js';

const WARMUP = 2, RUNS = 9;
const W = 1920, H = 1080;

// ---------- Test screenshots ----------
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const WORDS = 'scan the code below to join our launch week event and get early access to every new feature as it ships'.split(' ');

function page(ctx) {
  ctx.fillStyle = '#f7f7f8';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 0, W, 64); // site header
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 64, 260, H - 64); // sidebar
  ctx.fillStyle = '#374151';
  ctx.font = '16px system-ui, sans-serif';
  for (let y = 110; y < H - 20; y += 26) {
    let line = '';
    while (ctx.measureText(line).width < 1500) line += WORDS[Math.floor(rand() * WORDS.length)] + ' ';
    ctx.fillText(line, 300, y);
  }
  for (let i = 0; i < 6; i++) { // picture-like blocks
    ctx.fillStyle = `hsl(${Math.floor(rand() * 360)} 45% 60%)`;
    ctx.fillRect(320 + i * 260, 640, 220, 140);
  }
}

// A code on a white card (or a dark one when inverted), centred at (cx, cy), `size` px wide.
function placeCode(ctx, text, cx, cy, size, { invert = false, angle = 0 } = {}) {
  const code = QRGen.renderPlain(text, { target: size });
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.fillStyle = invert ? '#111827' : '#ffffff';
  ctx.fillRect(-size / 2 - 16, -size / 2 - 16, size + 32, size + 32);
  ctx.imageSmoothingEnabled = false;
  if (invert) {
    const inv = document.createElement('canvas');
    inv.width = code.width; inv.height = code.height;
    const ictx = inv.getContext('2d');
    ictx.filter = 'invert(1)';
    ictx.drawImage(code, 0, 0);
    ctx.drawImage(inv, -size / 2, -size / 2, size, size);
  } else {
    ctx.drawImage(code, -size / 2, -size / 2, size, size);
  }
  ctx.restore();
}

const SCENES = [
  { name: 'One code', codes: [['https://example.com/launch', 960, 420, 240]] },
  { name: 'Three codes', codes: [['https://example.com/a', 560, 330, 240], ['https://example.com/b', 1100, 330, 160], ['https://example.com/c', 1560, 420, 120]] },
  { name: 'Small code (~2 px per module)', codes: [['https://ex.co/s', 1500, 300, 66]] },
  { name: 'Light on dark (dark-mode page)', codes: [['https://example.com/dark', 960, 420, 200, { invert: true }]] },
  { name: 'Tilted 20°', codes: [['https://example.com/tilted', 960, 420, 220, { angle: 20 }]] },
  { name: 'Long link (dense code)', codes: [['https://example.com/campaign?utm_source=newsletter&utm_medium=email&utm_campaign=launch-week-2026&ref=bench', 960, 420, 260]] },
];

async function screenshot(scene) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  page(ctx);
  for (const [text, x, y, size, opts] of scene.codes) placeCode(ctx, text, x, y, size, opts);
  // JPEG round trip, as chrome.tabs.captureVisibleTab({ format: 'jpeg', quality: 92 }).
  const img = new Image();
  img.src = c.toDataURL('image/jpeg', 0.92);
  await img.decode();
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  out.className = 'scene';
  const octx = out.getContext('2d', { willReadFrequently: true });
  octx.drawImage(img, 0, 0);
  document.getElementById('scenes').append(out);
  return { canvas: out, pixels: octx.getImageData(0, 0, W, H) };
}

// ---------- Decoders: each takes ImageData and returns the texts it found ----------
const DECODERS = [
  {
    name: 'QRush (ZXing-C++, WebAssembly)',
    init: () => QRDecoder.init(),
    run: async (img) => (await QRCore.findAllCodes(img, QRDecoder.read, 4)).map((r) => r.text),
  },
  {
    name: 'jsQR 1.4.0',
    run: (img) => { const r = jsQR(img.data, img.width, img.height); return r ? [r.data] : []; },
  },
  {
    name: 'ZXing-JS (@zxing/library 0.21.3)',
    run: (img) => {
      const { data, width, height } = img;
      const lum = new Uint8ClampedArray(width * height);
      for (let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = (data[i] * 306 + data[i + 1] * 601 + data[i + 2] * 117) >> 10;
      const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.RGBLuminanceSource(lum, width, height)));
      try { return [new ZXing.QRCodeReader().decode(bitmap).getText()]; } catch { return []; }
    },
  },
  {
    name: 'Nimiq qr-scanner 1.4.2',
    // Its own entry point takes an image or canvas (not raw pixels), so it gets the canvas.
    run: async (img, canvas) => {
      try { return [(await QrScanner.scanImage(canvas, { returnDetailedScanResult: true })).data]; } catch { return []; }
    },
  },
];

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

async function main() {
  const status = document.getElementById('status');
  await QRDecoder.init();
  const shots = [];
  for (const s of SCENES) shots.push({ ...s, ...(await screenshot(s)) });
  const results = [];
  for (const d of DECODERS) {
    for (const shot of shots) {
      status.textContent = `Running ${d.name}: ${shot.name}…`;
      const expected = shot.codes.map((c) => c[0]);
      let found = [];
      const times = [];
      for (let i = 0; i < WARMUP + RUNS; i++) {
        const t0 = performance.now();
        found = await d.run(shot.pixels, shot.canvas);
        const ms = performance.now() - t0;
        if (i >= WARMUP) times.push(ms);
      }
      const correct = expected.filter((t) => found.includes(t)).length;
      results.push({ decoder: d.name, scene: shot.name, expected: expected.length, found: correct, ms: median(times) });
    }
  }
  window.__bench = { results, runs: RUNS, userAgent: navigator.userAgent };
  render(results);
  status.textContent = 'Done.';
}

function render(results) {
  const scenes = [...new Set(results.map((r) => r.scene))];
  const decoders = [...new Set(results.map((r) => r.decoder))];
  const table = document.createElement('table');
  table.innerHTML = `<tr><th>Screenshot (1920×1080)</th>${decoders.map((d) => `<th>${d}</th>`).join('')}</tr>`;
  for (const s of scenes) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${s}</td>` + decoders.map((d) => {
      const r = results.find((x) => x.scene === s && x.decoder === d);
      return `<td>${r.found}/${r.expected} · ${r.ms.toFixed(1)} ms</td>`;
    }).join('');
    table.append(tr);
  }
  document.getElementById('out').append(table);
}

main().catch((e) => { document.getElementById('status').textContent = 'Failed: ' + e.message; window.__bench = { error: String(e) }; });
