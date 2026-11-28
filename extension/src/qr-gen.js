// QR code generator: text -> module grid (byte mode, UTF-8, versions 1-40, all four error
// correction levels, automatic mask choice), plus canvas renderers for a plain code and a
// QRush-branded one with the logo in the middle. Pure JS and synchronous, so a code is ready
// in well under a millisecond, in the popup and in content scripts alike.
//
// QRGen.encode(text, { ecl: 'L'|'M'|'Q'|'H', boost = true, mask = -1 }) -> { version, size, ecl, mask, modules }
//   modules: Uint8Array(size * size), 1 = dark, row by row. Throws RangeError if the text is too long.
(function (root) {
  const ECL = { L: 0, M: 1, Q: 2, H: 3 };
  const FORMAT_BITS = [1, 0, 3, 2]; // L, M, Q, H
  // Per error correction level (L, M, Q, H), indexed by version (index 0 unused).
  const ECC_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  const NUM_BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];

  function rawDataModules(ver) {
    let n = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const align = Math.floor(ver / 7) + 2;
      n -= (25 * align - 10) * align - 55;
      if (ver >= 7) n -= 36;
    }
    return n;
  }
  const dataCodewords = (ver, e) => Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[e][ver] * NUM_BLOCKS[e][ver];
  const countBits = (ver) => (ver < 10 ? 8 : 16); // byte mode
  const dataBitsNeeded = (ver, len) => 4 + countBits(ver) + len * 8;

  // --- Reed-Solomon over GF(256), polynomial 0x11D ---
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let i = 0, v = 1; i < 255; i++) {
    EXP[i] = v;
    LOG[v] = i;
    v = (v << 1) ^ (v & 0x80 ? 0x11d : 0);
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const gfMul = (x, y) => (x && y ? EXP[LOG[x] + LOG[y]] : 0);
  function rsDivisor(degree) {
    const r = new Array(degree).fill(0);
    r[degree - 1] = 1;
    let rootVal = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < r.length; j++) {
        r[j] = gfMul(r[j], rootVal);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      rootVal = gfMul(rootVal, 0x02);
    }
    return r;
  }
  function rsRemainder(data, divisor) {
    const n = divisor.length;
    const r = new Uint8Array(n);
    for (const b of data) {
      const factor = b ^ r[0];
      r.copyWithin(0, 1);
      r[n - 1] = 0;
      if (factor) for (let i = 0; i < n; i++) r[i] ^= gfMul(divisor[i], factor);
    }
    return Array.from(r);
  }

  function addEccAndInterleave(data, ver, e) {
    const numBlocks = NUM_BLOCKS[e][ver];
    const eccLen = ECC_PER_BLOCK[e][ver];
    const raw = Math.floor(rawDataModules(ver) / 8);
    const numShort = numBlocks - (raw % numBlocks);
    const shortLen = Math.floor(raw / numBlocks);
    const div = rsDivisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < numBlocks; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRemainder(dat, div);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const out = [];
    for (let i = 0; i < blocks[0].length; i++) {
      for (let j = 0; j < blocks.length; j++) {
        if (i !== shortLen - eccLen || j >= numShort) out.push(blocks[j][i]);
      }
    }
    return out;
  }

  function alignmentPositions(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2;
    const size = ver * 4 + 17;
    const step = Math.floor((ver * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
    const out = [6];
    for (let pos = size - 7; out.length < n; pos -= step) out.splice(1, 0, pos);
    return out;
  }

  const MASKS = [
    (x, y) => (x + y) % 2 === 0,
    (x, y) => y % 2 === 0,
    (x, y) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];

  function build(ver, e, codewords, mask) {
    const size = ver * 4 + 17;
    const m = new Uint8Array(size * size);
    const fn = new Uint8Array(size * size);
    const set = (x, y, dark) => { m[y * size + x] = dark ? 1 : 0; fn[y * size + x] = 1; };

    // Timing patterns, finders, alignment patterns.
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          set(x, y, d !== 2 && d !== 4);
        }
      }
    }
    const al = alignmentPositions(ver);
    for (let i = 0; i < al.length; i++) {
      for (let j = 0; j < al.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
    // Reserve the format areas (written for real once the mask is known) and version info.
    drawFormat(set, size, e, 0);
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const bits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const dark = ((bits >>> i) & 1) === 1;
        const a = size - 11 + (i % 3), b = Math.floor(i / 3);
        set(a, b, dark);
        set(b, a, dark);
      }
    }

    // Data, in the zigzag order.
    let i = 0;
    const total = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!fn[y * size + x] && i < total) {
            m[y * size + x] = (codewords[i >>> 3] >>> (7 - (i & 7))) & 1;
            i++;
          }
        }
      }
    }

    const apply = (k) => {
      const f = MASKS[k];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) if (!fn[y * size + x] && f(x, y)) m[y * size + x] ^= 1;
      }
    };
    if (mask < 0) {
      let best = 0, bestScore = Infinity;
      for (let k = 0; k < 8; k++) {
        apply(k);
        drawFormat(set, size, e, k);
        const score = penalty(m, size);
        if (score < bestScore) { best = k; bestScore = score; }
        apply(k); // undo (XOR)
      }
      mask = best;
    }
    apply(mask);
    drawFormat(set, size, e, mask);
    return { version: ver, size, mask, modules: m };
  }

  function drawFormat(set, size, e, mask) {
    const data = (FORMAT_BITS[e] << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  }

  // Standard mask penalty (lower is better). Any mask gives a valid code; this picks the
  // easiest one to scan.
  const line = new Uint8Array(177 + 8); // one row or column, with 4 light modules padded on each side
  function lineScore(n) {
    let score = 0, run = 1;
    for (let b = 5; b <= n + 4; b++) {
      if (b < n + 4 && line[b] === line[b - 1]) { run++; continue; }
      if (run >= 5) score += run - 2;
      run = 1;
    }
    // Finder-like 1:1:3:1:1 with four light modules on one side (outside counts as light).
    for (let b = 4; b + 7 <= n + 4; b++) {
      if (line[b] && !line[b + 1] && line[b + 2] && line[b + 3] && line[b + 4] && !line[b + 5] && line[b + 6]
        && ((!line[b - 1] && !line[b - 2] && !line[b - 3] && !line[b - 4])
          || (!line[b + 7] && !line[b + 8] && !line[b + 9] && !line[b + 10]))) score += 40;
    }
    return score;
  }
  function penalty(m, size) {
    let score = 0;
    line.fill(0);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) line[x + 4] = m[y * size + x];
      line[size + 4] = line[size + 5] = line[size + 6] = line[size + 7] = 0;
      score += lineScore(size);
    }
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) line[y + 4] = m[y * size + x];
      score += lineScore(size);
    }
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0, i = y * size; x < size - 1; x++, i++) {
        const c = m[i];
        if (c === m[i + 1] && c === m[i + size] && c === m[i + size + 1]) score += 3;
      }
    }
    let dark = 0;
    for (let i = 0; i < m.length; i++) dark += m[i];
    const k = Math.ceil(Math.abs(dark * 20 - m.length * 10) / m.length) - 1;
    return score + Math.max(0, k) * 10;
  }

  function utf8(text) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(text));
    return Array.from(Buffer.from(text, 'utf8'));
  }

  function encode(text, { ecl = 'M', boost = true, mask = -1, minVersion = 1 } = {}) {
    const bytes = utf8(String(text));
    let e = ECL[ecl] ?? 1;
    let ver = minVersion;
    for (; ver <= 40; ver++) {
      if (dataBitsNeeded(ver, bytes.length) <= dataCodewords(ver, e) * 8) break;
    }
    if (ver > 40) throw new RangeError('Too long for a QR code');
    if (boost) {
      while (e < 3 && dataBitsNeeded(ver, bytes.length) <= dataCodewords(ver, e + 1) * 8) e++;
    }
    // Bit stream: mode, length, data, terminator, padding.
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(0b0100, 4);
    push(bytes.length, countBits(ver));
    for (const b of bytes) push(b, 8);
    const capacity = dataCodewords(ver, e) * 8;
    push(0, Math.min(4, capacity - bits.length));
    push(0, (8 - (bits.length % 8)) % 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      data.push(v);
    }
    for (let pad = 0xec; data.length < capacity / 8; pad ^= 0xec ^ 0x11) data.push(pad);
    const qr = build(ver, e, addEccAndInterleave(data, ver, e), mask);
    return { ...qr, ecl: 'LMQH'[e] };
  }

  // Largest number of UTF-8 bytes that fit in this version (default: 40) at this level.
  const maxBytes = (ecl = 'M', ver = 40) => Math.floor((dataCodewords(ver, ECL[ecl]) * 8 - 4 - countBits(ver)) / 8);

  // ---------- Rendering (browser only) ----------
  // Branded codes use the current theme (src/theme.js): --base modules on a --highlight
  // background, which is dark-on-light with strong contrast in every theme.
  const FALLBACK = { base: '#000000', dither: '#AAAAAA', highlight: '#FFFFFF' };
  function themeColors(theme) {
    const T = root.QRTheme;
    if (!T) return FALLBACK;
    const id = theme || T.current();
    return T.THEMES.find((t) => t.id === id) || T.THEMES[0];
  }

  function newCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // Plain black-on-white code with the standard 4-module quiet zone.
  function renderPlain(text, { target = 720 } = {}) {
    const qr = encode(text, { ecl: 'M' });
    const px = Math.max(4, Math.round(target / (qr.size + 8)));
    const c = newCanvas((qr.size + 8) * px, (qr.size + 8) * px);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#000';
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) if (qr.modules[y * qr.size + x]) ctx.fillRect((x + 4) * px, (y + 4) * px, px, px);
    }
    return c;
  }

  // Modules left blank under the logo: a square in the middle, about 26% of the width (plus a
  // 1-module border: under 10% of the area; level H codes survive up to ~30% damage).
  function logoArea(size) {
    let n = Math.round(size * 0.26);
    if ((size - n) % 2) n++;
    n = Math.max(5, n);
    const start = (size - n) / 2;
    return { start, n };
  }

  // The 5x7 pixel font, drawn with whole-pixel squares (no anti-aliasing).
  function drawPixelText(ctx, text, x, y, scale) {
    QRDither.pixelText(text, (dx, dy) => ctx.fillRect(x + dx * scale, y + dy * scale, scale, scale));
  }

  // The QRush logo for the middle of a code: the pixel-art logo (src/logo.js) at a whole-pixel
  // scale, or, where that isn't loaded, a --base tile with a pixel "Q". s: space in px.
  function drawLogo(ctx, x, y, s, colors = themeColors()) {
    if (root.QRLogo) return QRLogo.draw(ctx, colors, Math.floor(s), x, y); // whole-pixel scale, centred
    const unit = Math.max(1, Math.floor(s / 11)); // 11 units: frame, padding, 7-pixel glyph
    const size = unit * 11;
    x += Math.floor((s - size) / 2);
    y += Math.floor((s - size) / 2);
    ctx.fillStyle = colors.dither;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = colors.base;
    ctx.fillRect(x + unit, y + unit, size - unit * 2, size - unit * 2);
    ctx.fillStyle = colors.highlight;
    drawPixelText(ctx, 'Q', x + unit * 3, y + unit * 2, unit);
  }

  // QRush-branded code: level H, square modules in the theme's --base on --highlight, the
  // mark in the middle and the name in pixel letters underneath. Dark on light, so every
  // phone can read it. theme: a theme id (defaults to the current one).
  function renderBranded(text, { target = 760, theme } = {}) {
    const colors = themeColors(theme);
    const qr = encode(text, { ecl: 'H', minVersion: 4 }); // version 4+: the logo covers a small share
    const { size, modules } = qr;
    const quiet = 4;
    const px = Math.max(6, Math.round(target / (size + quiet * 2)));
    const w = (size + quiet * 2) * px;
    const scale = Math.max(2, Math.round((w * 0.05) / 7)); // name: 7 pixels tall, same size at any density
    const nameH = 7 * scale;
    // The name sits 2 modules under the code, inside the bottom margin.
    const nameY = (quiet + size + 2) * px;
    const c = newCanvas(w, Math.max(w, nameY + nameH + px));
    const ctx = c.getContext('2d');
    ctx.fillStyle = colors.highlight;
    ctx.fillRect(0, 0, c.width, c.height);
    const ox = quiet * px, oy = quiet * px;
    const { start, n } = logoArea(size);
    const inLogo = (x, y) => x >= start - 1 && x < start + n + 1 && y >= start - 1 && y < start + n + 1;

    ctx.fillStyle = colors.base;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (modules[y * size + x] && !inLogo(x, y)) ctx.fillRect(ox + x * px, oy + y * px, px, px);
      }
    }
    // The logo fills the blank square, leaving half a module clear on each side.
    drawLogo(ctx, ox + (start - 0.5) * px, oy + (start - 0.5) * px, (n + 1) * px, colors);

    const name = 'QRush';
    const tw = (name.length * 6 - 1) * scale;
    ctx.fillStyle = colors.base;
    drawPixelText(ctx, name, Math.round((w - tw) / 2), nameY, scale);
    return c;
  }

  const api = { encode, maxBytes, logoArea, renderPlain, renderBranded, drawLogo };
  root.QRGen = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
