// Generates extension/icons/{16,32,48,128}.png: a blue rounded tile with a QR finder-pattern glyph.
import { PNG } from 'pngjs';
import { writeFileSync } from 'node:fs';

function icon(size) {
  const png = new PNG({ width: size, height: size });
  const r = size * 0.22;
  const inTile = (x, y) => {
    const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  // 7x7 grid inside the tile: three finder squares + a dot.
  const g = size * 0.11, o = size * 0.115;
  const cell = (x, y) => [Math.floor((x - o) / g), Math.floor((y - o) / g)];
  const finder = (i, j, ci, cj) => {
    const a = i - ci, b = j - cj;
    if (a < 0 || b < 0 || a > 2 || b > 2) return null;
    return a === 1 && b === 1 ? 'dot' : 'ring';
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4;
      let c = [0, 0, 0, 0];
      if (inTile(x + 0.5, y + 0.5)) {
        c = [37, 99, 235, 255];
        const [i, j] = cell(x, y);
        const parts = [finder(i, j, 0, 0), finder(i, j, 4, 0), finder(i, j, 0, 4)];
        const white = parts.includes('ring') ||(i >= 4 && i <= 6 && j >= 4 && j <= 6 && (i + j) % 2 === 0);
        if (white && i >= 0 && j >= 0 && i <= 6 && j <= 6) c = [255, 255, 255, 255];
      }
      png.data.set(c, k);
    }
  }
  return PNG.sync.write(png);
}

for (const s of [16, 32, 48, 128]) writeFileSync(new URL(`../extension/icons/${s}.png`, import.meta.url), icon(s));
console.log('icons written');
