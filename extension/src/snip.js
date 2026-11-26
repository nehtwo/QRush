// Snipping overlay. Injected into the current tab by background.js (once per extension
// version, see src/inject.js), then started with window.__qrSnapStart(screenshotDataUrl, settings, snipId).
// Decoding happens in the background service worker (content scripts can't run the
// WebAssembly decoder): it auto-detects codes as soon as the screenshot is taken, and
// this overlay sends it clicks and drags. All coordinates sent are screenshot pixels.
(function () {
  const OPEN_DELAY_MS = 150;     // after a copy, a beat for the burst before the new tab takes focus (can be turned off)
  const KEEPALIVE_MS = 20000;    // pings keep the service worker (and the screenshot it holds) alive

  // Sized to innerWidth/innerHeight (100vw/100vh include the scrollbar, like the
  // captured screenshot does) so overlay pixels line up with the capture.
  const OVERLAY_CSS = `
    :host { all: initial; }
    .root { position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; z-index: 2147483647; cursor: crosshair;
      user-select: none; font: 13px/1.4 'QRush Sans', Inter, system-ui, sans-serif; overflow: hidden; }
    .root.mode-click { cursor: pointer; }
    .bar button.mode { background: #2ec4a0; color: #063b30; font-weight: 700; }
    .shot { position: absolute; left: 0; top: 0; width: 100vw; height: 100vh; }
    .dim { position: absolute; inset: 0; background: rgba(34,49,61,.42); }
    .sel { position: absolute; border: 2px dashed #2ec4a0; border-radius: 4px; box-shadow: 0 0 0 99999px rgba(34,49,61,.42); display: none; }
    .brand { font-weight: 800; color: #22313d; }
    .brand span { color: #c2412f; }
    .root.selecting .dim, .root.selecting .hit, .root.selecting .chip { display: none; }
    .bar { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); display: flex; gap: 10px; align-items: center;
      background: #e6ecf1; color: #22313d; padding: 8px 10px 8px 16px; border-radius: 16px;
      box-shadow: 0 10px 30px rgba(20,40,55,.28), inset 1px 1px 0 #ffffff; cursor: default; white-space: nowrap; }
    .bar button { font: inherit; font-weight: 500; cursor: pointer; border: 0; background: #e6ecf1; color: #22313d;
      border-radius: 10px; padding: 5px 11px; box-shadow: 3px 3px 7px #c3ccd5, -3px -3px 7px #ffffff; }
    .bar button:active { box-shadow: inset 2px 2px 5px #c3ccd5, inset -2px -2px 5px #ffffff; }
    .hit { position: absolute; border: 3px solid #2ec4a0; border-radius: 8px; box-shadow: 0 0 0 4px rgba(46,196,160,.3), 0 0 0 7px rgba(255,255,255,.35);
      cursor: pointer; transition: background .12s, box-shadow .12s; }
    .hit:hover { background: rgba(46,196,160,.18); box-shadow: 0 0 0 7px rgba(46,196,160,.45), 0 0 0 10px rgba(255,255,255,.4); }
    .chip { position: absolute; transform: translate(-50%, 8px); display: flex; flex-direction: column; gap: 4px;
      align-items: center; cursor: default; }
    .chip button { font: inherit; font-weight: 600; cursor: pointer; border: 0; border-radius: 999px; padding: 7px 14px;
      background: #2ec4a0; color: #063b30; box-shadow: 0 6px 20px rgba(20,40,55,.3); }
    .chip small { background: #e6ecf1; color: #22313d; padding: 3px 9px; border-radius: 8px; box-shadow: 0 4px 12px rgba(20,40,55,.22); max-width: 280px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .panel { position: absolute; width: 320px; cursor: default; box-shadow: 0 12px 34px rgba(20,40,55,.32); border-radius: 16px; }
    .panel .qr-card { box-shadow: none; } /* no light-side highlight on top of the page */
  `;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Decode the screenshot without any network/img load, so strict page CSPs can't block it.
  function bitmapFromDataUrl(dataUrl) {
    const comma = dataUrl.indexOf(',');
    const type = dataUrl.slice(5, dataUrl.indexOf(';')) || 'image/png';
    const b64 = dataUrl.slice(comma + 1);
    let bytes;
    if (Uint8Array.fromBase64) {
      bytes = Uint8Array.fromBase64(b64); // native, much faster than a JS loop
    } else {
      const bin = atob(b64);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    }
    return createImageBitmap(new Blob([bytes], { type }));
  }

  window.__qrSnapStart = async function (dataUrl, settings, snipId) {
    if (window.__qrSnapClose) window.__qrSnapClose();
    QRFeedback.prepare(); // load sound settings/file now so a copy sounds instantly

    // Connection to the service worker for this snip; closing it frees the screenshot there.
    let port = null, keepalive = 0;
    try {
      port = chrome.runtime.connect({ name: 'qrush-snip' });
      port.postMessage({ snipId });
      keepalive = setInterval(() => { try { port.postMessage({ snipId }); } catch { clearInterval(keepalive); } }, KEEPALIVE_MS);
    } catch { /* extension reloaded: decoding falls back to sending pixels */ }
    const ask = (msg) => chrome.runtime.sendMessage({ ...msg, snipId }).catch(() => null);

    const host = document.createElement('qr-snap-overlay');
    const shadow = host.attachShadow({ mode: 'closed' });
    // Constructed stylesheet: not subject to the page's style-src CSP like a <style> tag could be.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(OVERLAY_CSS + QRResultView.CSS);
    shadow.adoptedStyleSheets = [sheet];
    const root = el('div', 'root');
    const shot = el('canvas', 'shot'); // frozen screenshot, also used for pixel reads
    const dim = el('div', 'dim');
    const sel = el('div', 'sel');
    const bar = el('div', 'bar');
    const status = el('span', '', '');
    const modeBtn = el('button', 'mode', '');
    const cancel = el('button', '', 'Cancel (Esc)');
    const brand = el('span', 'brand', 'QR');
    brand.append(el('span', '', 'ush'));
    bar.append(brand, status, modeBtn, cancel);

    // 'click': click on a QR code to grab it (default). 'drag': draw a box around it.
    let mode = settings.snipMode === 'drag' ? 'drag' : 'click';
    let scanning = true;
    let found = 0;
    function updateBar() {
      root.classList.toggle('mode-click', mode === 'click');
      modeBtn.textContent = mode === 'click' ? 'Drag a box instead' : 'Click mode';
      const n = found ? `Found ${found} QR code${found > 1 ? 's' : ''}` : '';
      if (mode === 'click') {
        status.textContent = n ? `${n} — click one` : scanning ? 'Click a QR code' : 'Click on a QR code';
      } else {
        status.textContent = n ? `${n} — click one, or drag a box` : 'Drag a box around a QR code';
      }
    }
    modeBtn.addEventListener('click', () => {
      mode = mode === 'click' ? 'drag' : 'click';
      root.classList.remove('selecting');
      sel.style.display = 'none';
      root.querySelectorAll('.panel').forEach((n) => n.remove());
      updateBar();
    });
    root.append(shot, dim, sel, bar);
    shadow.append(root);
    updateBar();
    document.documentElement.appendChild(host);

    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      host.remove();
      clearInterval(keepalive);
      try { if (port) port.disconnect(); } catch { /* already gone */ }
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('wheel', blockScroll, { capture: true });
      delete window.__qrSnapClose;
    }
    window.__qrSnapClose = close;
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    const blockScroll = (e) => e.preventDefault();
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('wheel', blockScroll, { capture: true, passive: false });
    cancel.addEventListener('click', close);

    // After a decode: run the actions, then close or show the result card.
    // fromChip: the user clicked a detected code (its button or mint square), which means
    //   "open it" regardless of autoOpen.
    // center: where the "Copied to Clipboard" burst appears (viewport CSS px).
    async function finish(text, anchor, { fromChip = false, center = anchor } = {}) {
      const s = fromChip ? { ...settings, autoOpen: true } : settings;
      QRFeedback.scanned(text, s);
      const leaving = QRActions.willOpen(text, s) || QRActions.pumpCopyOnly(text, s);
      const result = await QRActions.handle(text, s, {
        onCopied: async () => {
          if (leaving) close(); // the burst then plays on the page itself
          QRFeedback.celebrate(center.x, center.y);
          await QRActions.pauseBeforeOpen(text, s, OPEN_DELAY_MS);
        },
      });
      if (result.opened || (result.copied && QRActions.pumpCopyOnly(text, s))) return close();
      root.querySelectorAll('.panel').forEach((n) => n.remove());
      const panel = el('div', 'panel');
      panel.addEventListener('mousedown', (e) => e.stopPropagation());
      root.appendChild(panel);
      QRResultView.render(panel, result, {
        onOpen: async (r) => {
          await QRActions.openUrl(r.url);
          close();
        },
        onDone: close,
      });
      const left = Math.min(Math.max(8, anchor.x), window.innerWidth - 328);
      const top = Math.min(Math.max(8, anchor.y), window.innerHeight - panel.offsetHeight - 8);
      panel.style.left = left + 'px';
      panel.style.top = top + 'px';
    }

    // Screenshot pixels per CSS pixel (devicePixelRatio and zoom).
    const img = await bitmapFromDataUrl(dataUrl).catch(() => null);
    if (!img) { status.textContent = 'Could not read the screenshot.'; return; }
    // Screenshot pixels per CSS pixel, from the height: vertical scrollbars are
    // common and may or may not be in the capture, horizontal ones are rare.
    const scale = img.height / window.innerHeight;
    const canvas = shot;
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.style.width = img.width / scale + 'px';
    canvas.style.height = img.height / scale + 'px';
    const ctx = canvas.getContext('2d'); // pixels are only read back in the rare fallback
    ctx.drawImage(img, 0, 0);
    img.close();

    // --- Auto-detect: the service worker scans the full-resolution screenshot as soon as
    // it's taken (off this page's main thread); this just shows what it found.
    ask({ type: 'snip-codes' }).then((res) => {
      if (closed) return;
      const codes = (res && res.codes) || [];
      for (const code of codes) showCode(code, scale);
      found = codes.length;
      scanning = false;
      updateBar();
    });

    // Fallback when the service worker no longer has the screenshot (it was restarted):
    // send it this part of the screenshot as a PNG.
    function cropPng(x, y, w, h) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);
      return c.toDataURL('image/png');
    }
    function clampBox(x, y, w, h) {
      const x0 = Math.max(0, Math.min(canvas.width - 1, Math.round(x))), y0 = Math.max(0, Math.min(canvas.height - 1, Math.round(y)));
      return [x0, y0, Math.max(1, Math.min(canvas.width - x0, Math.round(w))), Math.max(1, Math.min(canvas.height - y0, Math.round(h)))];
    }
    async function decode(msg, box) {
      let res = await ask(msg);
      if (res && res.missing) {
        const [x, y, w, h] = clampBox(...box);
        res = await ask({ ...msg, image: cropPng(x, y, w, h), origin: [x, y] });
      }
      return res && res.hit;
    }

    // Panel with a message (nothing decoded), placed near a point.
    function showMessage(message, x, y) {
      root.querySelectorAll('.panel').forEach((n) => n.remove());
      const panel = el('div', 'panel');
      panel.addEventListener('mousedown', (ev) => ev.stopPropagation());
      panel.addEventListener('click', (ev) => ev.stopPropagation());
      root.appendChild(panel);
      QRResultView.render(panel, null, { emptyMessage: message });
      panel.style.left = Math.min(Math.max(8, x), window.innerWidth - 328) + 'px';
      panel.style.top = Math.min(Math.max(8, y), window.innerHeight - panel.offsetHeight - 8) + 'px';
    }

    // --- Click mode: decode the code under the cursor straight from the full-resolution
    // screenshot (works before, or without, the auto-detect scan finding it).
    async function grabAt(x, y) {
      const sizes = [200, 400, 700].map((s) => Math.round(s * scale));
      const px = x * scale, py = y * scale, big = sizes[sizes.length - 1];
      const hit = await decode({ type: 'snip-decode-at', x: px, y: py, sizes }, [px - big / 2, py - big / 2, big, big]);
      if (closed) return;
      if (!hit) {
        return showMessage('No QR code there. Click right on one, or use "Drag a box instead".', x - 160, y + 16);
      }
      const pts = Object.values(hit.location).map((p) => ({ x: p.x / scale, y: p.y / scale }));
      const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x));
      const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
      finish(hit.text, { x: x0, y: y1 + 8 }, { fromChip: true, center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } });
    }
    root.addEventListener('click', (e) => {
      // Only clicks on the screenshot itself (not the bar, a mint square, a chip or a panel).
      if (mode !== 'click' || e.button !== 0 || (e.target !== shot && e.target !== dim && e.target !== root)) return;
      root.querySelectorAll('.panel').forEach((n) => n.remove());
      grabAt(e.clientX, e.clientY);
    });

    // Highlight a detected code with an "Open link" chip. toCss: screenshot pixels per CSS pixel.
    function showCode(code, toCss) {
      const pts = Object.values(code.location).map((p) => ({ x: p.x / toCss, y: p.y / toCss }));
      const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x));
      const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
      const hit = el('div', 'hit');
      Object.assign(hit.style, { left: x0 - 6 + 'px', top: y0 - 6 + 'px', width: x1 - x0 + 12 + 'px', height: y1 - y0 + 12 + 'px' });
      const info = QRCore.classify(code.text);
      const chip = el('div', 'chip');
      Object.assign(chip.style, { left: (x0 + x1) / 2 + 'px', top: y1 + 6 + 'px' });
      const label0 = QRActions.pumpCopyOnly(code.text, settings) ? 'Copy address'
        : info.kind === 'web' ? 'Open link' : 'Show contents';
      const btn = el('button', '', label0);
      const label = el('small', '', info.kind === 'web' ? new URL(info.url).host : code.text);
      chip.append(btn, label);
      // The button and the mint square itself both act on the code.
      const act = () => finish(code.text, { x: x0, y: y1 + 8 },
        { fromChip: true, center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } });
      for (const target of [chip, hit]) target.addEventListener('mousedown', (e) => e.stopPropagation());
      btn.addEventListener('click', act);
      hit.addEventListener('click', act);
      hit.title = label0;
      root.append(hit, chip);
    }

    // --- Drag mode: manual box selection ---
    let start = null;
    root.addEventListener('mousedown', (e) => {
      if (mode !== 'drag' || e.button !== 0 || bar.contains(e.composedPath()[0])) return;
      e.preventDefault();
      status.textContent = 'Release to scan the selection';
      root.querySelectorAll('.panel').forEach((n) => n.remove());
      start = { x: e.clientX, y: e.clientY };
      root.classList.add('selecting');
      Object.assign(sel.style, { display: 'block', left: start.x + 'px', top: start.y + 'px', width: '0px', height: '0px' });
    });
    root.addEventListener('mousemove', (e) => {
      if (!start) return;
      const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
      Object.assign(sel.style, { left: x + 'px', top: y + 'px',
        width: Math.abs(e.clientX - start.x) + 'px', height: Math.abs(e.clientY - start.y) + 'px' });
    });
    root.addEventListener('mouseup', async (e) => {
      if (!start) return;
      const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
      const w = Math.abs(e.clientX - start.x), h = Math.abs(e.clientY - start.y);
      start = null;
      if (w < 8 || h < 8) {
        root.classList.remove('selecting');
        sel.style.display = 'none';
        updateBar();
        return;
      }
      const sx = Math.round(x * scale), sy = Math.round(y * scale);
      const sw = Math.max(1, Math.round(w * scale)), sh = Math.max(1, Math.round(h * scale));
      const decoded = await decode({ type: 'snip-decode-rect', rect: [sx, sy, sw, sh] }, [sx, sy, sw, sh]);
      if (closed) return;
      const anchor = { x, y: y + h + 8 };
      if (decoded) finish(decoded.text, anchor, { center: { x: x + w / 2, y: y + h / 2 } });
      else showMessage('No QR code found. Try a tighter or larger selection.', anchor.x, anchor.y);
    });
  };
})();
