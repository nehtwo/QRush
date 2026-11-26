// Builds the result card (used in the popup and inside the snip overlay's shadow DOM).
(function (root) {
  const CSS = `
    .qr-card { border-radius: 16px; padding: 12px 14px; background: #e6ecf1; color: #22313d;
      box-shadow: 6px 6px 14px #c3ccd5, -6px -6px 14px #ffffff; font: 13px/1.4 'QRush Sans', Inter, system-ui, sans-serif; }
    .qr-card .qr-label { font-size: 11px; font-weight: 700; color: #0f7a62; margin-bottom: 6px; letter-spacing: .04em; text-transform: uppercase; }
    .qr-card .qr-text { word-break: break-all; font-family: ui-monospace, monospace; font-size: 12px; max-height: 90px; overflow: auto;
      background: #e6ecf1; border-radius: 10px; padding: 8px 10px; box-shadow: inset 2px 2px 5px #c3ccd5, inset -2px -2px 5px #ffffff; }
    .qr-card .qr-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .qr-card .qr-row button { white-space: nowrap; }
    .qr-card button { font: inherit; font-weight: 500; cursor: pointer; border: 0; border-radius: 10px; padding: 6px 12px;
      background: #e6ecf1; color: #22313d; box-shadow: 3px 3px 7px #c3ccd5, -3px -3px 7px #ffffff; }
    .qr-card button:active { box-shadow: inset 2px 2px 5px #c3ccd5, inset -2px -2px 5px #ffffff; }
    .qr-card button.qr-go { background: #2ec4a0; color: #063b30; font-weight: 700; }
    .qr-card button.qr-go:hover { background: #3fd0ad; }
    .qr-card .qr-note { margin-top: 8px; font-size: 12px; font-weight: 500; }
    .qr-card .qr-ok { color: #0f7a62; } .qr-card .qr-err { color: #c62f2f; } .qr-card .qr-warn { color: #a35a00; }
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
