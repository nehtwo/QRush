importScripts('lib/zxing-reader.js', 'src/decoder.js', 'src/qr-core.js', 'src/settings.js', 'src/inject.js',
  'src/context-menu.js');

// Screenshots are JPEG: much faster to encode, transfer and decode than PNG, and at
// this quality QR codes still decode reliably (checked against the test fixtures).
const CAPTURE = { format: 'jpeg', quality: 92 };
const MAX_AUTO_CODES = 4;

// Right-click menu: create/remove it to match the setting.
chrome.runtime.onInstalled.addListener(() => QRContextMenu.sync());
chrome.runtime.onStartup.addListener(() => QRContextMenu.sync());
chrome.storage.onChanged.addListener((changes) => {
  if (changes.contextMenu || changes.contextMenuOpen) QRContextMenu.sync();
});
chrome.contextMenus.onClicked.addListener((info, tab) => QRContextMenu.onClicked(info, tab));

// --- Snips. Content scripts can't run the WebAssembly decoder, so all decoding happens
// here: the screenshot's pixels are kept (in memory only) while the snip overlay is open,
// and the overlay sends its clicks and drags to be decoded. Freed when the overlay closes.
const snips = new Map(); // tabId -> { id, pixels: Promise<ImageData>, codes: Promise<[...]> }
let lastSnipId = 0;

async function pixelsFromDataUrl(dataUrl) {
  const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; // transparent PNGs: give the QR a white background
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

// Capture first (nothing may be drawn on the page before it), while scripts are
// injected, settings loaded and the decoder compiled in parallel. onCaptured fires as
// soon as the screenshot exists, so the popup can close without waiting for the overlay.
// Auto-detect starts straight after the capture, while the overlay is still opening.
async function startSnip(tab, onCaptured = () => {}) {
  if (!tab || tab.id == null) throw new Error('No active tab.');
  const target = { tabId: tab.id };
  QRDecoder.init().catch(() => {});
  const injected = QRInject.ensure(target, 'snip').then(() => true, () => false);
  const settings = QRSettings.load();
  let dataUrl;
  try {
    dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, CAPTURE);
  } catch {
    throw new Error("Chrome doesn't allow capturing this page (e.g. chrome:// pages or the Web Store). Try a normal website.");
  }
  onCaptured();
  const id = ++lastSnipId;
  const pixels = pixelsFromDataUrl(dataUrl);
  const codes = pixels.then((img) => QRCore.findAllCodes(img, QRDecoder.read, MAX_AUTO_CODES)).catch(() => []);
  snips.set(tab.id, { id, pixels, codes });
  if (!(await injected)) {
    snips.delete(tab.id);
    throw new Error("The snipping tool can't run on this page. Try a normal website.");
  }
  try {
    await chrome.scripting.executeScript({
      target,
      func: (url, s, snipId) => window.__qrSnapStart(url, s, snipId),
      args: [dataUrl, await settings, id],
    });
  } catch (e) {
    // No overlay means no port will ever close this snip: free the screenshot now.
    if (snips.get(tab.id) && snips.get(tab.id).id === id) snips.delete(tab.id);
    throw e;
  }
}

// The overlay holds a port open while it's showing: closing it frees the screenshot, and
// its pings keep this worker (and so the screenshot) alive while the user looks around.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'qroink-snip' || !port.sender || !port.sender.tab) return;
  const tabId = port.sender.tab.id;
  let id = null;
  port.onMessage.addListener((m) => { if (m && m.snipId) id = m.snipId; });
  port.onDisconnect.addListener(() => {
    const s = snips.get(tabId);
    if (s && s.id === id) snips.delete(tabId);
  });
});

// Decoding requests from the snip overlay. Coordinates are screenshot pixels.
// If this worker restarted and lost the screenshot, the overlay sends the pixels
// itself (`image`: PNG data URL of a crop, `origin`: where that crop starts).
async function snipRequest(msg, tabId) {
  const s = snips.get(tabId);
  const own = s && s.id === msg.snipId ? s : null;
  if (msg.type === 'snip-codes') return own ? { codes: await own.codes } : { codes: [] };

  let img, ox = 0, oy = 0;
  if (msg.image) {
    img = await pixelsFromDataUrl(msg.image);
    [ox, oy] = msg.origin || [0, 0];
  } else if (own) {
    img = await own.pixels;
  } else {
    return { missing: true };
  }
  if (msg.type === 'snip-decode-at') {
    const hit = await QRCore.decodeAt(img, msg.x - ox, msg.y - oy, QRDecoder.read, msg.sizes);
    return { hit: hit && { text: hit.text, location: shift(hit.location, ox, oy) } };
  }
  if (msg.type === 'snip-decode-rect') {
    const [x, y, w, h] = msg.image ? [0, 0, img.width, img.height] : clampRect(msg.rect, img);
    if (w < 1 || h < 1) return { hit: null };
    const [hit] = await QRDecoder.read(QRCore.crop(img, x, y, w, h), 1);
    return { hit: hit || null };
  }
  return { hit: null };
}
function shift(loc, dx, dy) {
  const out = {};
  for (const [k, p] of Object.entries(loc)) out[k] = { x: p.x + dx, y: p.y + dy };
  return out;
}
function clampRect([x, y, w, h], img) {
  const x0 = Math.max(0, Math.min(img.width, Math.round(x))), y0 = Math.max(0, Math.min(img.height, Math.round(y)));
  const x1 = Math.max(x0, Math.min(img.width, Math.round(x + w))), y1 = Math.max(y0, Math.min(img.height, Math.round(y + h)));
  return [x0, y0, x1 - x0, y1 - y0];
}

function flashErrorBadge() {
  chrome.action.setBadgeText({ text: '!' });
  chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 3000);
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'start-snip') startSnip(tab).catch(flashErrorBadge);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'start-snip') {
    let answered = false;
    const answer = (r) => { if (!answered) { answered = true; sendResponse(r); } };
    chrome.tabs.query({ active: true, currentWindow: true })
      .then(([tab]) => startSnip(tab, () => answer({ ok: true })))
      .catch((e) => { if (answered) flashErrorBadge(); else answer({ ok: false, error: e.message }); });
    return true;
  }
  if (typeof msg.type === 'string' && msg.type.startsWith('snip-')) {
    if (!sender.tab) return;
    snipRequest(msg, sender.tab.id).then(sendResponse, () => sendResponse({ hit: null, codes: [] }));
    return true;
  }
  if (msg.type === 'open-url') {
    const url = String(msg.url || '');
    if (!/^https?:\/\//i.test(url)) { sendResponse({ ok: false }); return; }
    const opts = { url };
    if (sender.tab) opts.index = sender.tab.index + 1;
    chrome.tabs.create(opts).then(() => sendResponse({ ok: true }));
    return true;
  }
});
