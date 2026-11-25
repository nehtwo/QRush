// Service-worker check: loads the real background.js (and through it the zxing decoder) inside an
// actual service worker, as Chrome does for the extension, then decodes screenshots sent to it.
// Register from a harness page: navigator.serviceWorker.register('/tools/harness/sw-test.js').
// It can't cover the manifest CSP, real extension messaging/ports or worker restarts.
const loadFiles = self.importScripts.bind(self);
const noop = { addListener() {} };
self.chrome = {
  runtime: {
    getURL: (p) => '/extension/' + p,
    getManifest: () => ({ version: 'sw-test' }),
    onInstalled: noop, onStartup: noop, onMessage: noop, onConnect: noop,
  },
  storage: { onChanged: noop, sync: { get: async (d) => d } },
  contextMenus: { onClicked: noop },
  commands: { onCommand: noop },
  action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
};
// background.js imports paths relative to the extension root.
self.importScripts = (...files) => loadFiles(...files.map((f) => '/extension/' + f));
self.importScripts('background.js');

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', async (e) => {
  const reply = e.ports[0];
  try {
    const t0 = performance.now();
    const px = await pixelsFromDataUrl(e.data.jpeg); // from background.js
    const t1 = performance.now();
    const codes = await QRCore.findAllCodes(px, QRDecoder.read, 4);
    const t2 = performance.now();
    const hit = await QRCore.decodeAt(px, e.data.x, e.data.y, QRDecoder.read, [200, 400, 700]);
    reply.postMessage({
      ok: true, scope: self.constructor.name, size: [px.width, px.height],
      codes: codes.map((c) => c.text), hit: hit && hit.text,
      pixelsMs: +(t1 - t0).toFixed(1), detectMs: +(t2 - t1).toFixed(1),
    });
  } catch (err) {
    reply.postMessage({ ok: false, error: String((err && err.stack) || err) });
  }
});
