// The QRush logo: chunky, bevelled pixel letters in the three theme colours. A big "QR" on top
// with checkerboard faces, a slightly smaller "ush" underneath in solid light faces, each letter
// outlined in --base on a transparent background. 32x32 pixels; at 16px there's only room for
// a simplified "QR". Scaled by whole pixels so it stays crisp.
// Used for the toolbar icon (recoloured whenever the theme changes), Settings, and the middle of
// branded QR images. Works in pages, the background worker and Node.
(function (root) {
  const GRID = 32, SMALL = 16;

  // 5x7 letter shapes; each column and row is stretched to the widths and heights given.
  const GLYPH = {
    Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
    R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    u: ['.....', '.....', '#...#', '#...#', '#...#', '#..##', '.##.#'],
    s: ['.....', '.....', '.####', '#....', '.###.', '....#', '####.'],
    h: ['#....', '#....', '#.##.', '##..#', '#...#', '#...#', '#...#'],
  };
  function glyph(ch, x0, y0, cw, rh) {
    const pts = [];
    let y = y0;
    GLYPH[ch].forEach((row, r) => {
      let x = x0;
      [...row].forEach((c, k) => {
        if (c === '#') for (let yy = 0; yy < rh[r]; yy++) for (let xx = 0; xx < cw[k]; xx++) pts.push([x + xx, y + yy]);
        x += cw[k];
      });
      y += rh[r];
    });
    return pts;
  }

  // Turns letter shapes into pixels: each shape is bevelled (lighter top and left edge, darker
  // bottom and right edge) and the space around all of them gets a 1-pixel --base outline.
  // face: 'h' light, 'c' checkerboard, 'flat' a plain --dither face (small sizes).
  function render(size, shapes) {
    const owner = new Map();
    shapes.forEach((s, i) => s.pts.forEach(([x, y]) => owner.set(x + ',' + y, i)));
    const at = (x, y) => owner.get(x + ',' + y);
    const px = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = at(x, y);
        let k = null;
        if (i !== undefined) {
          const f = shapes[i].face;
          const light = at(x, y - 1) !== i || at(x - 1, y) !== i;
          const dark = at(x, y + 1) !== i || at(x + 1, y) !== i;
          if (f === 'flat') k = 'dither';
          else if (f === 'h') k = dark ? 'dither' : 'highlight';
          else k = light ? 'dither' : dark ? 'base' : (x + y) % 2 ? 'dither' : 'base';
        } else {
          outline: for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) !== undefined) { k = 'base'; break outline; }
          }
        }
        px.push(k);
      }
    }
    return px;
  }

  // The full logo, 32x32: colour key ('base' | 'dither' | 'highlight') or null (clear) per pixel.
  function pixels() {
    const top = { cw: [3, 3, 2, 3, 3], rh: [2, 2, 2, 2, 2, 2, 2] }; // 14x14 letters
    const bot = { cw: [2, 2, 1, 2, 2], rh: [1, 1, 2, 2, 2, 2, 2] }; // 9x12 letters
    return render(GRID, [
      { face: 'c', pts: glyph('Q', 1, 2, top.cw, top.rh) },
      { face: 'c', pts: glyph('R', 17, 2, top.cw, top.rh) },
      { face: 'h', pts: glyph('u', 1, 18, bot.cw, bot.rh) },
      { face: 'h', pts: glyph('s', 11, 18, bot.cw, bot.rh) },
      { face: 'h', pts: glyph('h', 21, 18, bot.cw, bot.rh) },
    ]);
  }

  // The 16px version: "QR" alone, in plain --dither letters (too small for bevels).
  function smallPixels() {
    const rh = [2, 2, 2, 2, 2, 2, 2];
    return render(SMALL, [
      { face: 'flat', pts: glyph('Q', 1, 1, [2, 1, 1, 1, 2], rh) },
      { face: 'flat', pts: glyph('R', 9, 1, [2, 1, 1, 1, 1], rh) },
    ]);
  }

  const cache = {};
  // Which pixels to draw for a square of `size` px: under 32 the small version, otherwise the
  // full logo at the largest whole-pixel scale that fits, centred.
  // icon: the 128px icon follows the Chrome Web Store guideline of 96x96 artwork with 16px of
  // clear space around it.
  function layout(size, { icon = false } = {}) {
    const small = size < GRID;
    const grid = small ? SMALL : GRID;
    const px = small ? (cache.small ||= smallPixels()) : (cache.full ||= pixels());
    const room = icon && size >= 128 ? size * 0.75 : size;
    const scale = Math.max(1, Math.floor(room / grid));
    return { px, grid, scale, offset: Math.floor((size - grid * scale) / 2) };
  }

  // Draws the logo in a `size` px square at (x, y). colors: { base, dither, highlight }.
  function draw(ctx, colors, size = GRID, x = 0, y = 0) {
    const { px, grid, scale, offset } = layout(size);
    for (let i = 0; i < px.length; i++) {
      if (!px[i]) continue;
      ctx.fillStyle = colors[px[i]];
      ctx.fillRect(x + offset + (i % grid) * scale, y + offset + Math.floor(i / grid) * scale, scale, scale);
    }
  }

  // ImageData at each size, for chrome.action.setIcon (background worker: OffscreenCanvas).
  function imageData(colors, sizes = [16, 32, 48, 128]) {
    const out = {};
    for (const size of sizes) {
      const c = new OffscreenCanvas(size, size);
      const ctx = c.getContext('2d');
      draw(ctx, colors, size);
      out[size] = ctx.getImageData(0, 0, size, size);
    }
    return out;
  }

  root.QRLogo = { GRID, SMALL, pixels, smallPixels, layout, draw, imageData };
  if (typeof module === 'object' && module.exports) module.exports = root.QRLogo;
})(typeof self !== 'undefined' ? self : globalThis);
