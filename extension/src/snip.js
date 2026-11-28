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
      user-select: none; font: 14px/20px 'QRush Mono', Consolas, monospace; overflow: hidden; color: var(--highlight); }
    .root.mode-click { cursor: pointer; }
    .shot { position: absolute; left: 0; top: 0; width: 100vw; height: 100vh; }
    /* Dithered screen-door over the page (drawn on a canvas, 3px dots); codes and the selection stay clear. */
    .dim { position: absolute; left: 0; top: 0; image-rendering: pixelated; pointer-events: auto; }
    .sel { position: absolute; border: 2px solid var(--highlight); outline: 2px solid var(--base); display: none; }
    .root.selecting .hit, .root.selecting .chip { display: none; }
    .bar { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; align-items: center;
      background: var(--dither); color: var(--base); padding: 2px 4px 2px 8px; border: 2px solid var(--highlight);
      cursor: default; white-space: nowrap; }
    .brand { font-weight: 700; }
    .brand span { color: inherit; }
    .bar button { font: inherit; cursor: pointer; border: 2px solid transparent; border-radius: 0; margin: 0; padding: 0 4px;
      background: var(--dither); color: var(--base); box-shadow: none; }
    .bar button.mode { font-weight: 700; }
    .root button::before { content: '[ ' / ''; }
    .root button::after { content: ' ]' / ''; }
    .bar button:hover, .bar button:focus-visible { background: var(--highlight); color: var(--base); outline: none; }
    .hit { position: absolute; border: 2px solid var(--highlight); outline: 2px solid var(--base); cursor: pointer; }
    .hit:hover { border-color: var(--base); outline-color: var(--highlight); }
    .chip { position: absolute; transform: translate(-50%, 8px); display: flex; flex-direction: column; gap: 4px;
      align-items: center; cursor: default; }
    .chip button { font: inherit; font-weight: 700; cursor: pointer; border: 2px solid var(--highlight); border-radius: 0; margin: 0;
      padding: 2px 4px; background: var(--dither); color: var(--base); box-shadow: none; white-space: nowrap; }
    .chip button:hover, .chip button:focus-visible { background: var(--highlight); outline: none; }
    .chip small { font-size: 13px; background: var(--base); color: var(--highlight); padding: 0 8px; border: 2px solid var(--highlight);
      max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .chip .menu { position: absolute; top: calc(100% + 4px); left: 50%; transform: translateX(-50%); z-index: 2;
      display: flex; flex-direction: column; min-width: 160px; padding: 4px; background: var(--base); border: 2px solid var(--highlight); }
    .chip button.more { display: inline-flex; align-items: center; gap: 4px; }
    .chip button.more svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2;
      stroke-linecap: square; stroke-linejoin: miter; }
    .chip.open button.more svg path { transform: rotate(180deg); transform-origin: 6px 6px; }
    .chip.open { z-index: 10; } /* above codes and chips added after it */
    .chip .menu.up { top: auto; bottom: calc(100% + 4px); }
    .chip .menu button { font-weight: 400; text-align: left; padding: 2px 8px; border: 0; background: var(--base); color: var(--highlight); }
    .chip .menu button::before, .chip .menu button::after { content: none; }
    .chip .menu button:hover, .chip .menu button:focus-visible { background: var(--highlight); color: var(--base); }
    .chip .menu button.go { font-weight: 700; }
    .chip .menu button.cancel { color: var(--dither); }
    .chip .menu button.cancel:hover, .chip .menu button.cancel:focus-visible { color: var(--base); }
    .panel { position: absolute; width: 320px; cursor: default; }
  `;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // Small down-arrow for the "Link options" button (built without innerHTML).
  function chevron() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 12 12');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M2.5 4.5 6 8l3.5-3.5');
    svg.appendChild(p);
    return svg;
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
    sheet.replaceSync(OVERLAY_CSS + QRResultView.CSS + QRShare.CSS);
    shadow.adoptedStyleSheets = [sheet];
    const root = el('div', 'root');
    root.setAttribute('style', QRTheme.cssVars(settings.theme || QRTheme.current()));
    const shot = el('canvas', 'shot'); // frozen screenshot, also used for pixel reads
    const dim = el('canvas', 'dim');

    // The dithered screen over the page, with holes over detected codes (real codes stay
    // clear and solid) and over the box being dragged. One canvas pixel = 3 CSS px.
    const holes = [];      // CSS px boxes { x, y, w, h }
    let dragHole = null;
    let dimPattern = null; // the full screen, cached; holes are cut out of a copy
    function drawDim() {
      const D = QRDither.DOT;
      const w = Math.ceil(innerWidth / D), h = Math.ceil(innerHeight / D);
      const ctx = dim.getContext('2d');
      if (dim.width !== w || dim.height !== h || !dimPattern) {
        dim.width = w;
        dim.height = h;
        dim.style.width = w * D + 'px';
        dim.style.height = h * D + 'px';
        dimPattern = QRDither.screen(dim, 0.5, getComputedStyle(root).getPropertyValue('--base'));
      }
      ctx.putImageData(dimPattern, 0, 0);
      for (const b of dragHole ? [...holes, dragHole] : holes) {
        const x0 = Math.floor(b.x / D), y0 = Math.floor(b.y / D);
        ctx.clearRect(x0, y0, Math.ceil((b.x + b.w) / D) - x0, Math.ceil((b.y + b.h) / D) - y0);
      }
    }
    const stopTheme = QRTheme.onChange((id) => {
      root.setAttribute('style', QRTheme.cssVars(id));
      dimPattern = null;
      drawDim();
    });
    const sel = el('div', 'sel');
    const bar = el('div', 'bar');
    const status = el('span', '', '');
    const modeBtn = el('button', 'mode', '');
    const cancel = el('button', '', 'Cancel (Esc)');
    const brand = el('span', 'brand', 'Q');
    brand.append(el('span', '', 'Rush'));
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
      dragHole = null;
      drawDim();
      root.querySelectorAll('.panel').forEach((n) => n.remove());
      updateBar();
    });
    root.append(shot, dim, sel, bar);
    shadow.append(root);
    updateBar();
    document.documentElement.appendChild(host);
    drawDim();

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
      stopTheme();
    }
    window.__qrSnapClose = close;
    // Esc closes an open chip menu or share panel first, then the overlay.
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (closeMenu()) return;
      const sharePanel = root.querySelector('.panel.share');
      if (sharePanel) return sharePanel.remove();
      close();
    };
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
    if (!img) { status.textContent = QRResultView.errorText('Could not read the screenshot. Press Esc and snip again.'); return; }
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
      drawDim();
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
      if (closeMenu()) return; // a click outside an open menu only closes it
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
      // Links: "Link options ⌄" opens a menu. Other codes: the button shows the contents.
      const btn = el('button', '', info.kind === 'web' ? 'Link options' : label0);
      if (info.kind === 'web') {
        btn.classList.add('more');
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.appendChild(chevron());
      }
      const label = el('small', '', info.kind === 'web' ? new URL(info.url).host : code.text);
      chip.append(btn, label);
      // The mint square acts on the code right away; for links the button opens a menu
      // (open, copy link, share, cancel). Other codes' button just shows the contents.
      const center = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
      const act = () => { closeMenu(); finish(code.text, { x: x0, y: y1 + 8 }, { fromChip: true, center }); };
      for (const target of [chip, hit]) target.addEventListener('mousedown', (e) => e.stopPropagation());
      if (info.kind === 'web') {
        const box = { x0: x0 * toCss, y0: y0 * toCss, x1: x1 * toCss, y1: y1 * toCss };
        btn.addEventListener('click', () => toggleMenu(chip, [
          [label0, 'go', act],
          ['Copy link', '', () => copyLink(info.url, center)],
          ['Share', '', () => openShare(info.url, box, { x: x0, y: y1 + 8 })],
          ['Cancel', 'cancel', () => {}],
        ]));
      } else {
        btn.addEventListener('click', act);
      }
      hit.addEventListener('click', act);
      hit.title = label0;
      root.append(hit, chip);
      holes.push({ x: x0 - 6, y: y0 - 6, w: x1 - x0 + 12, h: y1 - y0 + 12 });
    }

    // --- Chip menu ---
    let menu = null;
    function closeMenu() {
      if (!menu) return false;
      if (menu.parentNode) {
        menu.parentNode.classList.remove('open');
        menu.parentNode.firstChild.setAttribute('aria-expanded', 'false');
      }
      menu.remove();
      menu = null;
      return true;
    }
    // items: [label, className, onPick]
    function toggleMenu(chip, items) {
      const wasHere = menu && menu.parentNode === chip;
      closeMenu();
      if (wasHere) return;
      root.querySelectorAll('.panel').forEach((n) => n.remove());
      menu = el('div', 'menu');
      for (const [label, cls, onPick] of items) {
        const b = el('button', cls, label);
        b.addEventListener('click', (e) => { e.stopPropagation(); closeMenu(); onPick(); });
        menu.appendChild(b);
      }
      chip.appendChild(menu);
      chip.classList.add('open');
      chip.firstChild.setAttribute('aria-expanded', 'true');
      if (menu.getBoundingClientRect().bottom > window.innerHeight - 8) menu.classList.add('up');
      menu.firstChild.focus();
    }

    async function copyLink(url, center) {
      const ok = await QRActions.copyText(url);
      if (!ok) return showMessage("Couldn't copy the link on this page. Use Open link instead.", center.x - 160, center.y);
      QRFeedback.playSound({ kind: 'scan' });
      close(); // the burst then plays on the page itself
      QRFeedback.showImpact(center.x, center.y, 'Link copied');
    }

    function openShare(url, box, anchor) {
      root.querySelectorAll('.panel').forEach((n) => n.remove());
      const panel = el('div', 'panel share');
      panel.addEventListener('mousedown', (e) => e.stopPropagation());
      root.appendChild(panel);
      QRShare.render(panel, {
        text: url,
        url,
        images: [
          { id: 'qrush', label: 'QRush', make: () => QRGen.renderBranded(url) },
          { id: 'snip', label: 'Snip', make: () => QRShare.cropImage(canvas, box) },
        ],
        onDone: close,
      });
      panel.style.left = Math.min(Math.max(8, anchor.x), window.innerWidth - 328) + 'px';
      panel.style.top = Math.min(Math.max(8, anchor.y), window.innerHeight - panel.offsetHeight - 8) + 'px';
    }

    // --- Drag mode: manual box selection ---
    let start = null;
    root.addEventListener('mousedown', (e) => {
      if (mode !== 'drag' || e.button !== 0 || bar.contains(e.composedPath()[0])) return;
      if (closeMenu()) return; // a click outside an open menu only closes it
      e.preventDefault();
      status.textContent = 'Release to scan the selection';
      root.querySelectorAll('.panel').forEach((n) => n.remove());
      start = { x: e.clientX, y: e.clientY };
      root.classList.add('selecting');
      Object.assign(sel.style, { display: 'block', left: start.x + 'px', top: start.y + 'px', width: '0px', height: '0px' });
      dragHole = { x: start.x, y: start.y, w: 0, h: 0 };
      drawDim();
    });
    root.addEventListener('mousemove', (e) => {
      if (!start) return;
      const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
      const w = Math.abs(e.clientX - start.x), h = Math.abs(e.clientY - start.y);
      Object.assign(sel.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      dragHole = { x, y, w, h };
      drawDim();
    });
    root.addEventListener('mouseup', async (e) => {
      if (!start) return;
      const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
      const w = Math.abs(e.clientX - start.x), h = Math.abs(e.clientY - start.y);
      start = null;
      if (w < 8 || h < 8) {
        root.classList.remove('selecting');
        sel.style.display = 'none';
        dragHole = null;
        drawDim();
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
