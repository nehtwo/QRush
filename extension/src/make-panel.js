// "Make a QR code" panel shown on a web page, for the right-click menu item and the Alt+R
// shortcut. Injected by background.js (bundle 'make'), then opened with
// window.__qrMakeShow(text, theme). Uses the share panel (QRShare) in theme colours.
(function () {
  const CSS = `
    :host { all: initial; }
    .wrap { position: fixed; z-index: 2147483647; width: 320px; font: 14px/20px 'QRush Mono', Consolas, monospace; }
    .inner { color: var(--highlight); }
  `;

  // Images that fit this text, as in the popup's QR maker.
  function imagesFor(text, theme) {
    const bytes = new TextEncoder().encode(text).length;
    const images = [];
    if (bytes <= QRGen.maxBytes('H')) images.push({ id: 'qrush', label: 'QRush', make: () => QRGen.renderBranded(text, { theme }) });
    if (bytes <= QRGen.maxBytes('M')) images.push({ id: 'plain', label: 'Plain', make: () => QRGen.renderPlain(text) });
    return { images, bytes };
  }

  // Where to put the panel: under the selection if there is one on screen, else top right.
  function anchor() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) {
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (r.width || r.height) return { x: r.left, y: r.bottom + 8 };
    }
    return { x: innerWidth - 336, y: 16 };
  }

  window.__qrMakeShow = function (text, theme) {
    if (window.__qrMakeClose) window.__qrMakeClose();
    text = String(text || '').trim();
    const host = document.createElement('qr-make-panel');
    const shadow = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS + QRResultView.CSS + QRShare.CSS);
    shadow.adoptedStyleSheets = [sheet];
    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'QR code');
    const inner = document.createElement('div'); // carries the theme colours
    inner.className = 'inner';
    wrap.append(inner);
    shadow.append(wrap);

    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      host.remove();
      document.removeEventListener('keydown', onKey, true);
      stopTheme();
      delete window.__qrMakeClose;
    }
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKey, true);
    window.__qrMakeClose = close;

    function draw(themeId) {
      inner.setAttribute('style', QRTheme.cssVars(themeId));
      const { images, bytes } = imagesFor(text, themeId);
      if (!text || !images.length) {
        const card = QRResultView.render(inner, null, {
          emptyMessage: !text ? 'Nothing selected. Highlight a link first.'
            : `Too long for a QR code (${bytes} of ${QRGen.maxBytes('M')} bytes). Select less text.`,
        });
        const close1 = document.createElement('button');
        close1.textContent = 'Close';
        close1.addEventListener('click', close);
        const row = document.createElement('div');
        row.className = 'qr-row';
        row.append(close1);
        card.append(row);
        return;
      }
      const info = QRCore.classify(text);
      QRShare.render(inner, { text, url: info.kind === 'web' ? info.url : null, images, title: 'QR code', onDone: close });
    }
    const stopTheme = QRTheme.onChange((id) => { if (!closed) draw(id); });

    const at = anchor();
    document.documentElement.appendChild(host);
    draw(theme || QRTheme.current());
    const h = wrap.offsetHeight;
    wrap.style.left = Math.min(Math.max(8, at.x), innerWidth - 328) + 'px';
    wrap.style.top = Math.min(Math.max(8, at.y), Math.max(8, innerHeight - h - 8)) + 'px';
    const first = wrap.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  };
})();
