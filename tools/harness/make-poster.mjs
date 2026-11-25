// Writes poster.png: a large photo-like image with a pump.fun QR in its top-right corner,
// like a street-poster photo where the code is a small part of the picture.
import QRCode from 'qrcode';
import { PNG } from 'pngjs';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const W = 900, H = 1100;
const out = new PNG({ width: W, height: H });
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const v = 70 + 90 * (y / H) + rnd() * 30;
    out.data[i] = v; out.data[i + 1] = v * 0.92; out.data[i + 2] = v * 0.85; out.data[i + 3] = 255;
  }
}
// White poster panel top-right with the QR on it.
for (let y = 40; y < 520; y++) for (let x = 470; x < 880; x++) out.data.fill(240, (y * W + x) * 4, (y * W + x) * 4 + 3);
const qr = PNG.sync.read(await QRCode.toBuffer('https://pump.fun/coin/7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmpump', { scale: 5, margin: 2 }));
const ox = 540, oy = 160;
for (let r = 0; r < qr.height; r++) out.data.set(qr.data.subarray(r * qr.width * 4, (r + 1) * qr.width * 4), ((oy + r) * W + ox) * 4);
writeFileSync(fileURLToPath(new URL('poster.png', import.meta.url)), PNG.sync.write(out));
console.log('poster written; QR centre at', ox + qr.width / 2, oy + qr.height / 2, 'of', W, 'x', H);
