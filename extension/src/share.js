// Share panel for the snip overlay: a picture of the QR code (cut from the screenshot) plus
// ways to pass it on. Rendered inside the overlay's shadow DOM, styled by QRResultView.CSS + CSS.
(function (root) {
  const CSS = `
    .qr-share .qr-pic { display: block; margin: 2px auto 10px; width: 132px; height: 132px; border-radius: 12px;
      background: #fff; box-shadow: 3px 3px 8px #c3ccd5, -3px -3px 8px #ffffff; image-rendering: pixelated; }
    .qr-share .qr-text { max-height: 48px; }
    .qr-share .qr-sub { font-size: 11px; font-weight: 700; color: #5f6f7d; margin: 12px 0 6px; letter-spacing: .04em; text-transform: uppercase; }
    .qr-share .qr-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .qr-share .qr-grid button { padding: 6px 4px; font-size: 12px; }
    .qr-share .qr-row { margin-top: 10px; }
    .qr-share .qr-note:empty { display: none; }
    .qr-share .qr-hint { font-size: 11.5px; font-weight: 400; color: #5f6f7d; }
  `;

  const enc = encodeURIComponent;

  // Sites that take a link to post. None of them can take an image this way, so the
  // panel copies the QR image first for the user to paste in.
  function shareLinks(url) {
    return [
      { id: 'x', name: 'X', href: `https://x.com/intent/tweet?url=${enc(url)}` },
      { id: 'whatsapp', name: 'WhatsApp', href: `https://wa.me/?text=${enc(url)}` },
      { id: 'telegram', name: 'Telegram', href: `https://t.me/share/url?url=${enc(url)}` },
      { id: 'facebook', name: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
      { id: 'reddit', name: 'Reddit', href: `https://www.reddit.com/submit?url=${enc(url)}` },
      { id: 'linkedin', name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}` },
      { id: 'email', name: 'Email', href: `mailto:?subject=${enc('QR code link')}&body=${enc(url)}` },
    ];
  }

  // The QR code cut out of the screenshot, on a white margin, scaled up (by whole pixels,
  // so modules stay sharp) to at least ~360 px. box: screenshot pixels {x0, y0, x1, y1}.
  function cropImage(source, box) {
    const x0 = Math.max(0, Math.floor(box.x0) - 1), y0 = Math.max(0, Math.floor(box.y0) - 1);
    const x1 = Math.min(source.width, Math.ceil(box.x1) + 1), y1 = Math.min(source.height, Math.ceil(box.y1) + 1);
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
    const scale = Math.max(1, Math.ceil(360 / Math.max(w, h)));
    const margin = Math.round(Math.max(w, h) * scale * 0.1);
    const out = document.createElement('canvas');
    out.width = w * scale + margin * 2;
    out.height = h * scale + margin * 2;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, x0, y0, w, h, margin, margin, w * scale, h * scale);
    return out;
  }

  const toBlob = (canvas) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/png'));

  async function copyImage(blob) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // url: the link in the code. image: canvas from cropImage().
  // onDone: close the overlay (after a site opens, or Close).
  function render(container, { url, image, onDone }) {
    container.replaceChildren();
    const card = el('div', 'qr-card qr-share');
    container.appendChild(card);
    card.appendChild(el('div', 'qr-label', 'Share QR code'));

    const pic = el('canvas', 'qr-pic');
    pic.width = image.width;
    pic.height = image.height;
    pic.getContext('2d').drawImage(image, 0, 0);
    card.appendChild(pic);
    card.appendChild(el('div', 'qr-text', url));

    const blobP = toBlob(image);
    blobP.catch(() => {});
    const file = blobP.then((b) => new File([b], fileName(url), { type: 'image/png' })).catch(() => null);
    const note = el('div', 'qr-note');
    const say = (text, cls = 'qr-ok') => { note.className = 'qr-note ' + cls; note.textContent = text; };

    const row = el('div', 'qr-row');
    const sys = el('button', 'qr-go', 'Share…');
    sys.hidden = true; // shown once the browser says it can share an image here (https pages)
    file.then((f) => { if (f && navigator.canShare && navigator.canShare({ files: [f] })) sys.hidden = false; });
    sys.addEventListener('click', async () => {
      const f = await file;
      try {
        await navigator.share({ files: [f], title: 'QR code', text: url });
      } catch (e) {
        if (e && e.name !== 'AbortError') say("Couldn't open the share menu on this page.", 'qr-err');
      }
    });
    const copyBtn = el('button', '', 'Copy image');
    copyBtn.addEventListener('click', async () => {
      const ok = await copyImage(await blobP);
      copyBtn.textContent = ok ? 'Copied ✓' : 'Copy failed';
      if (!ok) say("This page doesn't allow copying images. Use Save image.", 'qr-err');
    });
    const saveBtn = el('button', '', 'Save image');
    saveBtn.addEventListener('click', async () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await blobP);
      a.download = fileName(url);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      say('✓ Saved to your downloads');
    });
    row.append(sys, copyBtn, saveBtn);
    card.appendChild(row);

    card.appendChild(el('div', 'qr-sub', 'Post the link'));
    const grid = el('div', 'qr-grid');
    for (const site of shareLinks(url)) {
      const b = el('button', '', site.name);
      b.addEventListener('click', async () => {
        await copyImage(await blobP.catch(() => null)); // to paste into the post; fine if it fails
        if (site.href.startsWith('mailto:')) {
          const a = document.createElement('a');
          a.href = site.href;
          a.click();
        } else {
          await QRActions.openUrl(site.href);
        }
        if (onDone) onDone();
      });
      grid.appendChild(b);
    }
    card.appendChild(grid);
    card.appendChild(el('div', 'qr-note qr-hint', 'These also copy the QR image, so you can paste it into your post.'));
    card.appendChild(note);

    const end = el('div', 'qr-row');
    const close = el('button', '', 'Close');
    close.addEventListener('click', () => onDone && onDone());
    end.appendChild(close);
    card.appendChild(end);
    setTimeout(() => (sys.hidden ? copyBtn : sys).focus(), 0);
    return card;
  }

  function fileName(url) {
    let host = 'link';
    try { host = new URL(url).hostname.replace(/^www\./, '').replace(/[^a-z0-9.-]/gi, '') || host; } catch { /* keep */ }
    return `qr-${host}.png`;
  }

  root.QRShare = { CSS, shareLinks, cropImage, render, fileName };
  if (typeof module !== 'undefined') module.exports = { QRShare: root.QRShare };
})(typeof self !== 'undefined' ? self : this);
