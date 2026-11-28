// Ordered dithering (4x4 Bayer matrix) in two colours: --base for dark pixels, --dither for
// light ones. Every shade in QRush's artwork, dividers, progress bars and empty states is
// drawn with it: pixels are either one colour or the other, never blended. Canvases are
// drawn at low resolution and scaled up with image-rendering: pixelated (one dot = 3 px).
(function (root) {
  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const DOT = 3; // CSS pixels per canvas pixel

  // 5x7 pixel font: the letters of the name (popup artwork, branded QR images).
  const FONT = {
    Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
    R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    u: ['.....', '.....', '#...#', '#...#', '#...#', '#..##', '.##.#'],
    s: ['.....', '.....', '.####', '#....', '.###.', '....#', '####.'],
    h: ['#....', '#....', '#.##.', '##..#', '#...#', '#...#', '#...#'],
  };
  // Calls dot(x, y) for every lit pixel of `text` (5x7 glyphs, 1 pixel apart). Returns its size.
  function pixelText(text, dot) {
    [...text].forEach((ch, i) => (FONT[ch] || []).forEach((row, y) => {
      [...row].forEach((c, x) => { if (c === '#') dot(i * 6 + x, y); });
    }));
    return { w: text.length * 6 - 1, h: 7 };
  }

  // Threshold for pixel (x, y), between 0 and 1. Brightness 0 is all dark, 1 all light.
  const threshold = (x, y) => (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
  const isLight = (x, y, b) => b > threshold(x, y);

  // '#rgb', '#rrggbb' or 'rgb(r, g, b)' -> [r, g, b]
  function rgb(color) {
    const c = String(color).trim();
    let m = /^#([0-9a-f]{3})$/i.exec(c);
    if (m) return [...m[1]].map((h) => parseInt(h + h, 16));
    m = /^#([0-9a-f]{6})$/i.exec(c);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
    if (m) return [+m[1], +m[2], +m[3]];
    return [0, 0, 0];
  }

  // Theme colours from CSS (see QRTheme.colors), or the default theme outside a page.
  function themeColors(el) {
    if (root.QRTheme && typeof document !== 'undefined') return QRTheme.colors(el);
    return { base: '#000000', dither: '#AAAAAA', highlight: '#FFFFFF' };
  }

  // Fills `canvas` from brightness(x, y) -> 0..1. colors: { base, dither } (or a third
  // colour per pixel: return a string from brightness to paint that colour solid).
  function paint(canvas, brightness, colors = themeColors(canvas)) {
    const { width: w, height: h } = canvas;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    const dark = rgb(colors.base), light = rgb(colors.dither);
    const solid = {};
    const d = img.data;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        const b = brightness(x, y);
        const c = typeof b === 'string' ? (solid[b] ||= rgb(colors[b] || b)) : isLight(x, y, b) ? light : dark;
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  // A see-through screen: `color` where density beats the threshold, clear elsewhere
  // (pixels are either fully on or fully off, never semi-transparent).
  function screen(canvas, density, color) {
    const { width: w, height: h } = canvas;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    const c = rgb(color);
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        if (!isLight(x, y, density)) continue;
        img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
      }
    }
    return img;
  }

  // Converts any image (img, canvas, bitmap) to two-colour dithered art at width x height
  // canvas pixels. Transparent parts count as dark. contrast > 1 pushes shades apart.
  function ditherImage(source, { width, height, colors = themeColors(), contrast = 1, invert = false } = {}) {
    const sw = source.naturalWidth || source.width, sh = source.naturalHeight || source.height;
    width = width || sw;
    height = height || Math.round((width * sh) / sw);
    const src = document.createElement('canvas');
    src.width = width;
    src.height = height;
    const sctx = src.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(source, 0, 0, width, height);
    const px = sctx.getImageData(0, 0, width, height).data;
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    return paint(out, (x, y) => {
      const i = (y * width + x) * 4;
      let b = ((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255) * (px[i + 3] / 255);
      if (invert) b = 1 - b;
      return (b - 0.5) * contrast + 0.5;
    }, colors);
  }

  // A small dithered tile as a data: URL, for CSS backgrounds (dividers, empty states).
  function tileUrl(w, h, brightness, colors) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return paint(c, brightness, colors).toDataURL('image/png');
  }

  // CSS variables used by ui.css: --rule-img (divider) and --empty-img (empty states).
  // Redrawn whenever the theme changes.
  function installCss() {
    if (typeof document === 'undefined') return;
    const colors = themeColors();
    const s = document.documentElement.style;
    s.setProperty('--rule-img', `url(${tileUrl(4, 2, (x, y) => (y ? 0.25 : 0.5), colors)})`);
    s.setProperty('--empty-img', `url(${tileUrl(16, 4, (x) => 0.08 + 0.5 * Math.abs(((x + 0.5) / 16) * 2 - 1), colors)})`);
  }

  // Stepped progress bar on a canvas (CSS adds the --highlight border). The filled part
  // brightens towards its leading edge; it moves in whole steps of `step` canvas pixels.
  function progress(canvas, { step = 4 } = {}) {
    let value = 0, timer = 0;
    const draw = () => {
      const w = canvas.width;
      const fill = Math.min(w, Math.round((value * w) / step) * step);
      paint(canvas, (x) => (x < fill ? 0.2 + 0.8 * ((x + 1) / fill) : 0));
    };
    const api = {
      set(v) { value = Math.max(0, Math.min(1, v)); draw(); return api; },
      // Creeps towards 90% while the work's length is unknown.
      start(interval = 90) {
        clearInterval(timer);
        value = 0;
        draw();
        timer = setInterval(() => api.set(value + (0.9 - value) * 0.18 + 0.01), interval);
        return api;
      },
      stop() { clearInterval(timer); timer = 0; return api; },
      redraw: draw,
    };
    if (root.QRTheme) QRTheme.onChange(draw);
    draw();
    return api;
  }

  root.QRDither = { BAYER4, DOT, FONT, pixelText, threshold, isLight, rgb, paint, screen, ditherImage, tileUrl, installCss, progress };
  if (typeof module === 'object' && module.exports) module.exports = root.QRDither;
  if (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-qrush-page')) {
    installCss();
    if (root.QRTheme) QRTheme.onChange(installCss);
  }
})(typeof self !== 'undefined' ? self : globalThis);
