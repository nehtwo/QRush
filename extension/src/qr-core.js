// Shared QR logic: used by the background service worker, the popup, the snip overlay
// and the Node tests. Decoding itself is done by QRDecoder (src/decoder.js); functions
// here that decode take its `read(imageData, max)` function as a parameter.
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

  // Highlighted text -> what to put in a QR code. A link keeps its address (wrapping quotes,
  // brackets and trailing punctuation are dropped); a bare address such as "example.com/page"
  // or "www.example.com" gets https:// so phones open it; any other text is kept as it is.
  function linkFromSelection(text) {
    let t = String(text || '').trim();
    const bare = t.replace(/^[<("'“‘\[]+/, '').replace(/[>)"'”’\].,;:!?]+$/, '');
    if (/^https?:\/\/\S+$/i.test(bare)) return bare;
    if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(bare)) return 'https://' + bare;
    return t;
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

  // Copy of a rectangle of an RGBA image ({data, width, height}).
  function crop(img, x, y, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let r = 0; r < h; r++) {
      const s = ((y + r) * img.width + x) * 4;
      out.set(img.data.subarray(s, s + w * 4), r * w * 4);
    }
    return { data: out, width: w, height: h };
  }

  function shiftLocation(loc, dx, dy) {
    const out = {};
    for (const [k, p] of Object.entries(loc)) out[k] = { x: p.x + dx, y: p.y + dy };
    return out;
  }

  // Does a code's outline (plus 15% slack) cover the point?
  function covers(loc, x, y) {
    const pts = Object.values(loc);
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const pad = 0.15 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    return x >= Math.min(...xs) - pad && x <= Math.max(...xs) + pad && y >= Math.min(...ys) - pad && y <= Math.max(...ys) + pad;
  }

  // Every code in an image (up to `max`). Returns [{text, location}] in image pixels.
  function findAllCodes(img, read, max = 4) {
    return read(img, max);
  }

  // The code under a click at (px, py) in image pixels. Tries growing squares around the
  // point (small first: fastest) and only accepts a code whose outline covers the click,
  // so a neighbouring code is never returned. Resolves to {text, location} or null.
  async function decodeAt(img, px, py, read, sizes = [200, 400, 700]) {
    let lastArea = 0;
    for (const size of sizes) {
      const w = Math.min(size, img.width), h = Math.min(size, img.height);
      if (w * h <= lastArea) continue; // the image is smaller than this crop: already tried
      lastArea = w * h;
      const x = Math.max(0, Math.min(img.width - w, Math.round(px - w / 2)));
      const y = Math.max(0, Math.min(img.height - h, Math.round(py - h / 2)));
      for (const hit of await read(crop(img, x, y, w, h), 4)) {
        if (covers(hit.location, px - x, py - y)) return { text: hit.text, location: shiftLocation(hit.location, x, y) };
      }
    }
    return null;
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

  const api = { classify, linkFromSelection, extractPumpAddress, crop, covers, findAllCodes, decodeAt, cropRegion,
    locationCenter, codeCenterInView };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QRCore = api;
})(typeof self !== 'undefined' ? self : this);
