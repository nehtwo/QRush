// Right-click menu on images:
//   "Open QR code link"                  (setting: contextMenuOpen)
//   "Copy pump.fun contract address"     (setting: contextMenu)
// Runs in the background service worker (needs QRDecoder, QRCore, QRSettings, QRInject loaded first).
(function (root) {
  const MENU_PUMP = 'qr-copy-pump-address';
  const MENU_OPEN = 'qr-open-link';
  // Highlighted text and links: "Make QR code" (setting: contextMenuMake), handled in background.js.
  const MENU_MAKE_SEL = 'qr-make-selection';
  const MENU_MAKE_LINK = 'qr-make-link';

  async function sync() {
    const s = await QRSettings.load();
    await chrome.contextMenus.removeAll();
    if (s.contextMenuMake) {
      chrome.contextMenus.create({ id: MENU_MAKE_SEL, title: 'Make QR code for "%s"', contexts: ['selection'] });
      chrome.contextMenus.create({ id: MENU_MAKE_LINK, title: 'Make QR code for this link', contexts: ['link'] });
    }
    if (s.contextMenuOpen) {
      chrome.contextMenus.create({ id: MENU_OPEN, title: 'Open QR code link', contexts: ['image'] });
    }
    if (s.contextMenu) {
      chrome.contextMenus.create({ id: MENU_PUMP, title: 'Copy pump.fun contract address from QR', contexts: ['image'] });
    }
  }

  // Decode a region of a bitmap. Resolves to { text, location } (location relative to the region) or null.
  async function decodeBitmapRegion(bitmap, region) {
    const [x, y, w, h] = region || [0, 0, bitmap.width, bitmap.height];
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, x, y, w, h, 0, 0, w, h);
    const [hit] = await QRDecoder.read(ctx.getImageData(0, 0, w, h), 1);
    return hit || null;
  }

  // Injected into the page: finds the right-clicked image (by URL) that is most visible.
  function locateImage(src) {
    const matches = [...document.images].filter((i) => i.currentSrc === src || i.src === src);
    let best = null, bestArea = 0;
    for (const img of matches) {
      const r = img.getBoundingClientRect();
      const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
      const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      if (w > 0 && h > 0 && w * h > bestArea) { bestArea = w * h; best = r; }
    }
    return best && { rect: { left: best.left, top: best.top, width: best.width, height: best.height }, vh: innerHeight };
  }

  // 1st choice: screenshot the tab and crop the clicked image — decodes exactly what's on
  // screen, needs no access to the image's server, and tells us where the code is on screen.
  // Returns { text, at: {x, y} } (viewport CSS px of the code's centre) or null.
  async function decodeFromScreen(info, tab) {
    if (info.frameId) return null; // images inside iframes: positions aren't in top-page coordinates
    const [{ result: where } = {}] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [0] },
      args: [info.srcUrl],
      func: locateImage,
    });
    if (!where) return null;
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 92 });
    const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const region = QRCore.cropRegion(where.rect, where.vh, bitmap.width, bitmap.height);
    const hit = region && await decodeBitmapRegion(bitmap, region);
    return hit && { text: hit.text, at: QRCore.codeCenterInView(region, hit.location, where.vh, bitmap.height) };
  }

  // Fallback: read the image itself (works for data: URLs and servers that allow it).
  // Privacy: only http(s)/data images; no cookies, no referrer, and the browser's cached
  // copy is used when there is one (the page has usually just loaded it).
  // Returns { text, frac: {x, y} } (code centre as a fraction of the image) or null.
  async function decodeFromUrl(src) {
    if (!/^(https?:|data:image\/)/i.test(src)) return null;
    const res = await fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'force-cache' });
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const hit = await decodeBitmapRegion(bitmap);
    if (!hit) return null;
    const c = QRCore.locationCenter(hit.location);
    return { text: hit.text, frac: { x: c.x / bitmap.width, y: c.y / bitmap.height } };
  }

  async function decodeClicked(info, tab) {
    try {
      const r = await decodeFromScreen(info, tab);
      if (r) return r;
    } catch { /* try the URL next */ }
    if (!info.srcUrl) return null;
    try { return await decodeFromUrl(info.srcUrl); } catch { return null; }
  }

  // Injected into the page after settings/actions/feedback scripts. Copies `address` (if any)
  // and plays the burst on the QR code itself, or shows `message`.
  // at: code centre in viewport px; frac: code centre as a fraction of the image (URL fallback).
  async function pageCopy(address, message, src, at, frac) {
    if (!address) return QRFeedback.toast(message, false);
    if (!(await QRActions.copyText(address))) return QRFeedback.toast("Couldn't copy to the clipboard. Click the page and try again.", false);
    let x, y;
    if (at) {
      ({ x, y } = at);
    } else {
      const img = [...document.images].find((i) => i.currentSrc === src || i.src === src);
      const r = img && img.getBoundingClientRect();
      if (r && r.width && r.height) {
        x = r.left + r.width * (frac ? frac.x : 0.5);
        y = r.top + r.height * (frac ? frac.y : 0.5);
      }
    }
    const onScreen = x != null && x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight;
    if (onScreen) QRFeedback.celebrate(x, y);
    else QRFeedback.celebrate(innerWidth / 2, innerHeight - 60);
  }

  // Injected into the page: the scan chime (after the feedback bundle is in).
  function pageScanSound() {
    if (window.QRFeedback) QRFeedback.playSound({ kind: 'scan' });
  }

  async function onClicked(info, tab) {
    if ((info.menuItemId !== MENU_PUMP && info.menuItemId !== MENU_OPEN) || !tab) return;
    const target = { tabId: tab.id, frameIds: [info.frameId || 0] };
    QRDecoder.init().catch(() => {}); // compile the decoder while the page is being looked at
    // Get the copy/sound/burst code into the page while the image is being decoded.
    const injected = QRInject.ensure(target, 'feedback').then(() => true, () => false);
    const decoded = await decodeClicked(info, tab);
    const text = decoded && decoded.text;

    let address = null, message = '';
    if (info.menuItemId === MENU_OPEN) {
      const link = text && QRCore.classify(text);
      if (link && link.kind === 'web') {
        chrome.tabs.create({ url: link.url, index: tab.index + 1 });
        // The chime plays from the page the code was on; it keeps playing after the new tab opens.
        if (await injected) chrome.scripting.executeScript({ target, func: pageScanSound }).catch(() => {});
        return;
      }
      if (text && (await injected)) chrome.scripting.executeScript({ target, func: pageScanSound }).catch(() => {});
      message = !text ? 'No QR code found in that image. Try Snip in the QRush popup instead.'
        : `That QR code isn't a web link, so nothing was opened: ${text.length > 80 ? text.slice(0, 80) + '…' : text}`;
    } else {
      address = text && QRCore.extractPumpAddress(text);
      message = !text ? 'No QR code found in that image. Try Snip in the QRush popup instead.'
        : address ? '' : "That QR code isn't a pump.fun coin link. Use Open QR code link instead.";
    }

    if (!(await injected)) return; // page doesn't allow scripts (e.g. chrome:// pages)
    try {
      await chrome.scripting.executeScript({
        target, func: pageCopy,
        args: [address || null, message, info.srcUrl, decoded && decoded.at || null, decoded && decoded.frac || null],
      });
    } catch { /* tab closed or navigated away */ }
  }

  root.QRContextMenu = { MENU_PUMP, MENU_OPEN, MENU_MAKE_SEL, MENU_MAKE_LINK, MENU_ID: MENU_PUMP, sync, onClicked, pageCopy, pageScanSound };
})(typeof self !== 'undefined' ? self : this);
