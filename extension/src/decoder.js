// QR decoder: zxing-cpp compiled to WebAssembly (lib/zxing-reader.js + lib/zxing_reader.wasm).
// Runs in the background service worker and the popup. Content scripts can't run
// WebAssembly, so the snip overlay asks the service worker instead.
//
// QRDecoder.read(imageData, max) -> Promise<[{ text, location }]>, where location has
// topLeftCorner/topRightCorner/bottomRightCorner/bottomLeftCorner in image pixels.
(function (root) {
  const WASM_FILE = 'lib/zxing_reader.wasm';
  let ready = null;

  // Load and compile the decoder once. The .wasm comes from the extension's own files
  // (never the library's default CDN), so decoding makes no network requests.
  // opts.wasmBinary: the .wasm bytes, for environments without chrome.runtime (tests).
  function init(opts = {}) {
    return (ready ||= (async () => {
      const Z = root.ZXingWASM;
      if (!Z) throw new Error('lib/zxing-reader.js is not loaded');
      const wasmBinary = opts.wasmBinary
        || await (await fetch(chrome.runtime.getURL(WASM_FILE))).arrayBuffer();
      await Z.prepareZXingModule({
        overrides: { wasmBinary, locateFile: (path) => path }, // never resolves to a remote URL
        fireImmediately: true,
      });
    })().catch((e) => { ready = null; throw e; }));
  }

  // formats: plain QR codes only (faster than scanning for every barcode type).
  // tryInvert (default on) also finds light-on-dark codes, e.g. on dark-mode pages.
  const OPTIONS = { formats: ['QRCode'], tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true };

  async function read(img, max = 1) {
    await init();
    const input = img instanceof ImageData ? img : new ImageData(img.data, img.width, img.height);
    const results = await root.ZXingWASM.readBarcodes(input, { ...OPTIONS, maxNumberOfSymbols: max });
    const out = [];
    for (const r of results) {
      if (!r.isValid || !r.text) continue; // two codes with the same link are both kept: each gets its own square
      const p = r.position;
      out.push({
        text: r.text,
        location: {
          topLeftCorner: { x: p.topLeft.x, y: p.topLeft.y },
          topRightCorner: { x: p.topRight.x, y: p.topRight.y },
          bottomRightCorner: { x: p.bottomRight.x, y: p.bottomRight.y },
          bottomLeftCorner: { x: p.bottomLeft.x, y: p.bottomLeft.y },
        },
      });
    }
    return out;
  }

  const api = { init, read };
  root.QRDecoder = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
