// Builds the result card (used in the popup and inside the snip overlay's shadow DOM).
(function (root) {
  // Theme colours come from --base / --dither / --highlight (theme.css in the popup, set on the
  // overlay root on web pages). Square corners, 2px borders, no shadows.
  const CSS = `
    .qr-card { padding: 8px 12px 12px; background: var(--base); color: var(--highlight); border: 2px solid var(--highlight);
      border-radius: 0; font: 14px/20px 'QRush Mono', Consolas, monospace; text-align: left; }
    .qr-card .qr-label { margin: -8px -12px 8px; padding: 2px 8px; background: var(--dither); color: var(--base);
      font-size: 13px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
    .qr-card .qr-text { word-break: break-all; font-size: 13px; max-height: 92px; overflow: auto;
      padding: 4px 8px; border: 2px solid var(--dither); }
    .qr-card .qr-row { display: flex; flex-wrap: wrap; gap: 4px 8px; margin-top: 12px; }
    .qr-card button { font: inherit; cursor: pointer; margin: 0; border: 2px solid transparent; border-radius: 0; padding: 2px 4px;
      background: var(--base); color: var(--highlight); white-space: nowrap; box-shadow: none; }
    .qr-card button::before { content: '[ ' / ''; }
    .qr-card button::after { content: ' ]' / ''; }
    .qr-card button:hover, .qr-card button:focus-visible { background: var(--highlight); color: var(--base); }
    .qr-card button:focus-visible { outline: 2px solid var(--highlight); outline-offset: 2px; }
    .qr-card button:active { background: var(--dither); color: var(--base); }
    .qr-card button.qr-go { background: var(--dither); color: var(--base); font-weight: 700; border-color: var(--dither); }
    .qr-card button.qr-go:hover, .qr-card button.qr-go:focus-visible { background: var(--highlight); border-color: var(--highlight); }
    .qr-card .qr-note { margin-top: 8px; font-size: 13px; }
    .qr-card .qr-ok { color: var(--highlight); } .qr-card .qr-err { color: var(--highlight); font-weight: 700; }
    .qr-card .qr-warn { color: var(--highlight); }
    .qr-card .qr-warn::before { content: '** '; }
  `;

  // Errors read like system messages and say what to do next.
  const ERROR_PREFIX = '*** ERROR: ';
  const errorText = (msg) => (String(msg).startsWith(ERROR_PREFIX) ? String(msg) : ERROR_PREFIX + msg);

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
      card.appendChild(el('div', 'qr-note qr-err', errorText(emptyMessage || 'No QR code found. Try a tighter or larger selection.')));
      return card;
    }

    card.appendChild(el('div', 'qr-label', result.kind === 'web' ? 'Link' : 'QR contents (not a web link)'));
    card.appendChild(el('div', 'qr-text', result.text));

    if (result.pumpAddress) {
      card.appendChild(el('div', result.copied ? 'qr-note qr-ok' : 'qr-note qr-err',
        result.copied ? '✓ Contract address copied to clipboard'
          : errorText('Could not copy the contract address. Use Copy address below.')));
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

  root.QRResultView = { CSS, render, errorText };
})(typeof self !== 'undefined' ? self : this);
