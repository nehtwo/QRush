// Background helper: inject a bundle of scripts into a tab once per extension version.
// Re-snipping the same tab then skips re-parsing the scripts, and after an update
// (new version) the new code is always injected. No decoder is injected: decoding
// happens in the service worker.
(function (root) {
  const VERSION = chrome.runtime.getManifest().version;
  const FONT_FAMILY = 'QRush Mono';

  const BUNDLES = {
    snip: ['src/qr-core.js', 'src/settings.js', 'src/actions.js', 'src/theme.js', 'src/dither.js', 'src/logo.js', 'src/feedback.js',
      'src/result-view.js', 'src/qr-gen.js', 'src/share.js', 'src/snip.js'],
    feedback: ['src/qr-core.js', 'src/settings.js', 'src/actions.js', 'src/theme.js', 'src/feedback.js'],
    make: ['src/qr-core.js', 'src/settings.js', 'src/actions.js', 'src/theme.js', 'src/dither.js', 'src/logo.js', 'src/feedback.js',
      'src/result-view.js', 'src/qr-gen.js', 'src/share.js', 'src/make-panel.js'],
  };

  // The interface font (IBM Plex Mono, ~15 KB per weight), read once from the extension and
  // handed to pages as data. Installing it from bytes (not a URL) means page security rules
  // can't block it and no extension files have to be exposed to websites.
  const FONTS = [
    { family: FONT_FAMILY, file: 'fonts/plex-mono-400.woff2', weight: '400' },
    { family: FONT_FAMILY, file: 'fonts/plex-mono-700.woff2', weight: '700' },
  ];
  let fontB64 = null;
  function fontData() {
    return (fontB64 ||= Promise.all(FONTS.map((f) => fetch(chrome.runtime.getURL(f.file))
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        let b64;
        if (bytes.toBase64) b64 = bytes.toBase64();
        else {
          let bin = '';
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          b64 = btoa(bin);
        }
        return { family: f.family, weight: f.weight, b64 };
      })
      .catch(() => null))).then((list) => list.filter(Boolean)));
  }

  // Injected: registers the fonts for our overlay/burst only (unique family names, so the page's own text is unaffected).
  function installFonts(fonts) {
    if (!fonts || !fonts.length || window.__qrushFonts) return;
    window.__qrushFonts = true;
    for (const { family, weight, b64 } of fonts) {
      const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(b64) : Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const face = new FontFace(family, bytes.buffer, { weight });
      document.fonts.add(face);
      face.load().catch(() => {});
    }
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
    chrome.scripting.executeScript({ target, args: [await font], func: installFonts }).catch(() => {});
  }

  root.QRInject = { ensure, VERSION, FONT_FAMILY };
})(typeof self !== 'undefined' ? self : this);
