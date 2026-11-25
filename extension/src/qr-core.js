// Shared QR logic: used by the popup, the snip overlay and the Node tests.
(function (root) {
  const PUMP_HOSTS = new Set(['pump.fun', 'www.pump.fun']);
  const PUMP_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{28,40}pump$/; // base58, 32–44 chars total

  function parseUrl(text) {
    try { return new URL(String(text).trim()); } catch { return null; }
  }

  // Only http(s) links are treated as openable web links.
  function classify(text) {
    const url = parseUrl(text);
    if (url && (url.protocol === 'http:' || url.protocol === 'https:')) {
      return { kind: 'web', text, url: url.href };
    }
    return { kind: 'other', text };
  }

  // https://pump.fun/coin/<address ending in "pump"> -> address, else null.
  function extractPumpAddress(text) {
    const url = parseUrl(text);
    if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) return null;
    if (!PUMP_HOSTS.has(url.hostname.toLowerCase())) return null;
    const m = url.pathname.match(/^\/coin\/([^/]+)\/?$/);
    if (!m) return null;
    return PUMP_ADDRESS.test(m[1]) ? m[1] : null;
  }

  function upscale(img, factor) {
    const w = img.width * factor, h = img.height * factor;
    const out = new Uint8ClampedArray(w * h * 4);
    const src = new Uint32Array(img.data.buffer, img.data.byteOffset, img.width * img.height);
    const dst = new Uint32Array(out.buffer);
    for (let y = 0; y < h; y++) {
      const row = ((y / factor) | 0) * img.width;
      for (let x = 0; x < w; x++) dst[y * w + x] = src[row + ((x / factor) | 0)];
    }
    return { data: out, width: w, height: h };
  }

  // Decode a QR from ImageData-like {data, width, height}. Small images are
  // upscaled and retried, since jsQR struggles with very few pixels per module.
  function decodeImageData(img, jsQR) {
    const opts = { inversionAttempts: 'attemptBoth' };
    const hit = jsQR(img.data, img.width, img.height, opts);
    if (hit && hit.data) return { text: hit.data, location: hit.location };
    const minSide = Math.min(img.width, img.height);
    if (minSide > 0 && minSide < 400) {
      const factor = Math.min(Math.ceil(400 / minSide), 16);
      const big = upscale(img, factor);
      const hit2 = jsQR(big.data, big.width, big.height, opts);
      if (hit2 && hit2.data) {
        const loc = {};
        for (const [k, p] of Object.entries(hit2.location)) loc[k] = { x: p.x / factor, y: p.y / factor };
        return { text: hit2.data, location: loc };
      }
    }
    return null;
  }

  function crop(img, x, y, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let r = 0; r < h; r++) {
      const s = ((y + r) * img.width + x) * 4;
      out.set(img.data.subarray(s, s + w * 4), r * w * 4);
    }
    return { data: out, width: w, height: h };
  }

  // jsQR reads one code per image and gets confused when several are visible,
  // so a screenshot is scanned as 9 overlapping half-size tiles (any code smaller
  // than half the screen fits wholly inside one). Returns [x, y, w, h] regions.
  function scanRegions(width, height) {
    const tw = Math.ceil(width / 2), th = Math.ceil(height / 2);
    const sx = Math.ceil(tw / 2), sy = Math.ceil(th / 2);
    const out = [];
    for (let y = 0; y < height - sy; y += sy) {
      for (let x = 0; x < width - sx; x += sx) out.push([x, y, Math.min(tw, width - x), Math.min(th, height - y)]);
    }
    return out;
  }

  // Decode one region; location is returned in full-image pixels.
  function decodeRegion(img, [x, y, w, h], jsQR) {
    const t = x === 0 && y === 0 && w === img.width && h === img.height ? img : crop(img, x, y, w, h);
    const hit = jsQR(t.data, w, h, { inversionAttempts: 'dontInvert' });
    if (!hit || !hit.data) return null;
    const loc = {};
    for (const [k, p] of Object.entries(hit.location)) loc[k] = { x: p.x + x, y: p.y + y };
    return { text: hit.data, location: loc };
  }

  // Paint a decoded code white (in place) so the next pass can see codes next to it.
  function maskLocation(img, loc) {
    const pts = Object.values(loc);
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const pad = 0.08 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const x0 = Math.max(0, Math.floor(Math.min(...xs) - pad)), x1 = Math.min(img.width, Math.ceil(Math.max(...xs) + pad));
    const y0 = Math.max(0, Math.floor(Math.min(...ys) - pad)), y1 = Math.min(img.height, Math.ceil(Math.max(...ys) + pad));
    for (let y = y0; y < y1; y++) img.data.fill(255, (y * img.width + x0) * 4, (y * img.width + x1) * 4);
  }

  // All codes in one region: decode, blank it out, decode again (jsQR reads only one
  // code at a time, so a second code in the same tile would otherwise be missed).
  // Mutates img. Extra passes only happen when something was found.
  function decodeAllInRegion(img, region, jsQR, maxPerRegion = 3) {
    const hits = [];
    for (let i = 0; i < maxPerRegion; i++) {
      const hit = decodeRegion(img, region, jsQR);
      if (!hit) break;
      hits.push(hit);
      maskLocation(img, hit.location);
    }
    return hits;
  }

  // Synchronous scan of a whole screenshot. Returns [{text, location}], one per distinct code.
  // (A code bigger than half the screen isn't auto-detected; dragging a box still decodes it.)
  function findAllCodes(img, jsQR, max = 6) {
    const work = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
    const found = new Map();
    for (const region of scanRegions(work.width, work.height)) {
      if (found.size >= max) break;
      for (const hit of decodeAllInRegion(work, region, jsQR)) {
        if (!found.has(hit.text) && found.size < max) found.set(hit.text, hit);
      }
    }
    return [...found.values()];
  }

  // Element rect (CSS px, viewport-relative) -> [x, y, w, h] in screenshot pixels,
  // with 8 CSS px of padding for the QR's quiet zone, clamped to the image.
  // Scale comes from the height (see snip.js). Returns null if nothing is on screen.
  function cropRegion(rect, viewportHeight, imgW, imgH, pad = 8) {
    const s = imgH / viewportHeight;
    const x0 = Math.max(0, Math.round((rect.left - pad) * s));
    const y0 = Math.max(0, Math.round((rect.top - pad) * s));
    const x1 = Math.min(imgW, Math.round((rect.left + rect.width + pad) * s));
    const y1 = Math.min(imgH, Math.round((rect.top + rect.height + pad) * s));
    return x1 - x0 > 0 && y1 - y0 > 0 ? [x0, y0, x1 - x0, y1 - y0] : null;
  }

  // Half-size copy (2x2 box average).
  function halve(img) {
    const w = img.width >> 1, h = img.height >> 1;
    const out = new Uint8ClampedArray(w * h * 4);
    const s = img.data, sw = img.width * 4;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * 2) * sw + x * 8, o = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) out[o + c] = (s[i + c] + s[i + 4 + c] + s[i + sw + c] + s[i + sw + 4 + c]) >> 2;
        out[o + 3] = 255;
      }
    }
    return { data: out, width: w, height: h };
  }

  // The code under a click at (px, py) in image pixels. Tries growing squares around
  // the point (small first: fast, and least likely to include a neighbouring code)
  // and only accepts a code whose outline covers the click. Returns {text, location} or null.
  function decodeAt(img, px, py, jsQR, sizes = [200, 400, 700]) {
    for (const [i, size] of sizes.entries()) {
      const w = Math.min(size, img.width), h = Math.min(size, img.height);
      const x = Math.max(0, Math.min(img.width - w, Math.round(px - w / 2)));
      const y = Math.max(0, Math.min(img.height - h, Math.round(py - h / 2)));
      const part = crop(img, x, y, w, h);
      // Only the smallest crop gets the thorough (upscaled, inverted-colour) pass: tiny
      // codes live there. A code that needs a bigger crop is big, so those crops are read
      // at half resolution — about 4x less work, which keeps a click on empty space quick.
      const read = i === 0 ? (p) => decodeImageData(p, jsQR) : (p) => {
        const half = halve(p);
        const r = jsQR(half.data, half.width, half.height, { inversionAttempts: 'dontInvert' });
        if (!r || !r.data) return null;
        const loc = {};
        for (const [k, q] of Object.entries(r.location)) loc[k] = { x: q.x * 2, y: q.y * 2 };
        return { text: r.data, location: loc };
      };
      for (let attempt = 0; attempt < 3; attempt++) {
        const hit = read(part);
        if (!hit) break;
        const pts = Object.values(hit.location);
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        const pad = 0.15 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
        const lx = px - x, ly = py - y;
        if (lx >= Math.min(...xs) - pad && lx <= Math.max(...xs) + pad && ly >= Math.min(...ys) - pad && ly <= Math.max(...ys) + pad) {
          const loc = {};
          for (const [k, p] of Object.entries(hit.location)) loc[k] = { x: p.x + x, y: p.y + y };
          return { text: hit.text, location: loc };
        }
        maskLocation(part, hit.location); // a neighbour, not the clicked code: hide it and look again
      }
    }
    return null;
  }

  // Centre of a decoded code's four corners.
  function locationCenter(loc) {
    const pts = Object.values(loc);
    return { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
  }

  // Where a code decoded from a screenshot crop sits on screen (viewport CSS px).
  function codeCenterInView(region, loc, viewportHeight, imgH) {
    const s = imgH / viewportHeight;
    const c = locationCenter(loc);
    return { x: (region[0] + c.x) / s, y: (region[1] + c.y) / s };
  }

  const api = { classify, extractPumpAddress, decodeImageData, scanRegions, decodeRegion, decodeAllInRegion,
    findAllCodes, cropRegion, decodeAt, locationCenter, codeCenterInView };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QRCore = api;
})(typeof self !== 'undefined' ? self : this);
