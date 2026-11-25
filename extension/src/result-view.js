// Builds the result card (used in the popup and inside the snip overlay's shadow DOM).
(function (root) {
  const CSS = `
    .qr-card { border: 1px solid #262c35; border-radius: 12px; padding: 10px 12px; background: #161a20;
      color: #e8eaed; font: 13px/1.4 'QROINK Sans', Inter, system-ui, sans-serif; }
    .qr-card .qr-label { font-size: 11px; color: #8b95a1; margin-bottom: 4px; text-transform: uppercase; letter-spacing: .06em; }
    .qr-card .qr-text { word-break: break-all; font-family: ui-monospace, monospace; font-size: 12px; max-height: 90px; overflow: auto; }
    .qr-card .qr-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    .qr-card .qr-row button { white-space: nowrap; }
    .qr-card button { font: inherit; cursor: pointer; border-radius: 8px; border: 1px solid #2f3742;
      background: #0d1014; color: #e8eaed; padding: 5px 10px; }
    .qr-card button:hover { border-color: #4a5462; }
    .qr-card button.qr-go { background: #22c55e; color: #04210d; border: 0; font-weight: 700; }
    .qr-card .qr-note { margin-top: 6px; font-size: 12px; }
    .qr-card .qr-ok { color: #4ade80; } .qr-card .qr-err { color: #ff7b72; } .qr-card .qr-warn { color: #e3b341; }
  `;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // result: from QRActions.handle, or null for "nothing found".
  function render(container, result, { onOpen, onDone, emptyMessage } = {}) {
    container.replaceChildren();
    const card = el('div', 'qr-card');
    container.appendChild(card);

    if (!result) {
      card.appendChild(el('div', 'qr-note qr-err', emptyMessage || 'No QR code found. Try a tighter or larger selection.'));
      return card;
    }

    card.appendChild(el('div', 'qr-label', result.kind === 'web' ? 'Link' : 'QR contents (not a web link)'));
    card.appendChild(el('div', 'qr-text', result.text));

    if (result.pumpAddress) {
      card.appendChild(el('div', result.copied ? 'qr-note qr-ok' : 'qr-note qr-err',
        result.copied ? '✓ Contract address copied to clipboard' : 'Could not copy the contract address — use Copy below.'));
    }
    if (result.opened) card.appendChild(el('div', 'qr-note qr-ok', '✓ Opened in a new tab'));
    if (result.kind === 'other' && /^\s*javascript:/i.test(result.text)) {
      card.appendChild(el('div', 'qr-note qr-warn', 'This code contains a script link. It was not opened.'));
    }

    const row = el('div', 'qr-row');
    if (result.kind === 'web' && !result.opened) {
      const go = el('button', 'qr-go', 'Open link');
      go.addEventListener('click', () => onOpen && onOpen(result));
      row.appendChild(go);
    }
    const copyBtn = el('button', '', result.pumpAddress ? 'Copy address' : 'Copy');
    copyBtn.addEventListener('click', async () => {
      const ok = await QRActions.copyText(result.pumpAddress || result.text);
      copyBtn.textContent = ok ? 'Copied ✓' : 'Copy failed';
      if (ok && result.pumpAddress && root.QRFeedback) {
        const r = copyBtn.getBoundingClientRect();
        QRFeedback.celebrate(r.left + r.width / 2, r.top + r.height / 2);
      }
    });
    row.appendChild(copyBtn);
    if (result.pumpAddress) {
      const copyLink = el('button', '', 'Copy link');
      copyLink.addEventListener('click', async () => {
        const ok = await QRActions.copyText(result.text);
        copyLink.textContent = ok ? 'Copied ✓' : 'Copy failed';
      });
      row.appendChild(copyLink);
    }
    if (onDone) {
      const close = el('button', '', 'Close');
      close.addEventListener('click', onDone);
      row.appendChild(close);
    }
    card.appendChild(row);
    return card;
  }

  root.QRResultView = { CSS, render };
})(typeof self !== 'undefined' ? self : this);
