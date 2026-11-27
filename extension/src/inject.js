// Background helper: inject a bundle of scripts into a tab once per extension version.
// Re-snipping the same tab then skips re-parsing the scripts, and after an update
// (new version) the new code is always injected. No decoder is injected: decoding
// happens in the service worker.
(function (root) {
  const VERSION = chrome.runtime.getManifest().version;
  const FONT_FAMILY = 'QRush Sans';

  const BUNDLES = {
    snip: ['src/qr-core.js', 'src/settings.js', 'src/actions.js', 'src/feedback.js',
      'src/result-view.js', 'src/qr-gen.js', 'src/share.js', 'src/snip.js'],
    feedback: ['src/qr-core.js', 'src/settings.js', 'src/actions.js', 'src/feedback.js'],
  };

  // The UI font (Inter, ~48 KB), read once from the extension and handed to pages as data.
  // Installing it from bytes (not a URL) means page security rules can't block it and no
  // extension files have to be exposed to websites.
  let fontB64 = null;
  function fontData() {
    return (fontB64 ||= fetch(chrome.runtime.getURL('fonts/inter.woff2'))
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        if (bytes.toBase64) return bytes.toBase64();
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(bin);
      })
      .catch(() => null));
  }

  // Injected: registers the font for our overlay/burst only (unique family name, so the page's own text is unaffected).
  function installFont(family, b64) {
    if (!b64 || window.__qrushFont) return;
    window.__qrushFont = true;
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(b64) : Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const face = new FontFace(family, bytes.buffer, { weight: '100 900' });
    document.fonts.add(face);
    face.load().catch(() => {});
  }

  async function ensure(target, bundle) {
    const flag = '__qrush_' + bundle;
    const font = fontData();
    const [{ result: loaded } = {}] = await chrome.scripting.executeScript({
      target, args: [flag, VERSION], func: (f, v) => window[f] === v,
    });
    if (loaded) return;
    await chrome.scripting.executeScript({ target, files: BUNDLES[bundle] });
    await chrome.scripting.executeScript({ target, args: [flag, VERSION], func: (f, v) => { window[f] = v; } });
    // Font after the scripts: text just falls back to the system font for the first few ms.
    chrome.scripting.executeScript({ target, args: [FONT_FAMILY, await font], func: installFont }).catch(() => {});
  }

  root.QRInject = { ensure, VERSION, FONT_FAMILY };
})(typeof self !== 'undefined' ? self : this);
