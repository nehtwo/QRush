// Share panel: a picture of the QR code plus ways to pass it on. Used in the snip overlay
// (shadow DOM) and in the popup's QR maker. Styled by QRResultView.CSS + CSS.
(function (root) {
  // Theme colours only, except the QR picture itself: a real code stays solid dark-on-light.
  // The social icons are redrawn in theme colours (disc --dither, glyph --base).
  const CSS = `
    .qr-share .qr-seg { display: flex; gap: 4px; margin: 0 0 12px; border: 2px solid var(--dither); }
    .qr-share .qr-seg button { flex: 1; padding: 2px 4px; color: var(--dither); }
    .qr-share .qr-seg button[aria-pressed="true"] { background: var(--dither); color: var(--base); font-weight: 700; }
    .qr-share .qr-seg button[aria-pressed="true"]:hover, .qr-share .qr-seg button:focus-visible { background: var(--highlight); color: var(--base); }
    .qr-share .qr-pic { display: block; margin: 0 auto 12px; max-width: 152px; max-height: 172px; background: #fff;
      border: 2px solid var(--highlight); }
    .qr-share .qr-text { max-height: 48px; }
    .qr-share .qr-sub { font-size: 13px; font-weight: 700; color: var(--dither); margin: 12px 0 8px; letter-spacing: .04em; text-transform: uppercase; }
    .qr-share .qr-social { display: flex; justify-content: space-between; gap: 4px; }
    .qr-share .qr-social button { width: 36px; height: 36px; padding: 0; display: grid; place-items: center; }
    .qr-share .qr-social button::before, .qr-share .qr-social button::after { content: none; }
    .qr-share .qr-social svg { width: 32px; height: 32px; display: block; }
    .qr-share .qr-social svg > :first-child { fill: var(--dither); }
    .qr-share .qr-social svg [fill="#fff"] { fill: var(--base); }
    .qr-share .qr-social svg [stroke="#fff"] { stroke: var(--base); }
    .qr-share .qr-social svg [fill="#ff4500"] { fill: var(--dither); }
    .qr-share .qr-social svg [stroke="#ff4500"] { stroke: var(--dither); }
    .qr-share .qr-social button:hover svg > :first-child, .qr-share .qr-social button:focus-visible svg > :first-child,
    .qr-share .qr-social button:hover svg [fill="#ff4500"], .qr-share .qr-social button:focus-visible svg [fill="#ff4500"] { fill: var(--highlight); }
    .qr-share .qr-social button:hover svg [stroke="#ff4500"], .qr-share .qr-social button:focus-visible svg [stroke="#ff4500"] { stroke: var(--highlight); }
    .qr-share .qr-social button:hover, .qr-share .qr-social button:focus-visible { background: var(--base); }
    .qr-share .qr-row { margin-top: 12px; }
    .qr-share .qr-note:empty { display: none; }
    .qr-share .qr-hint { font-size: 12px; line-height: 16px; color: var(--dither); }
  `;

  const enc = encodeURIComponent;

  // Brand-coloured round icons (24x24 view box, white glyph on a coloured disc).
  const ICONS = {
    x: '<circle cx="12" cy="12" r="12" fill="#0f1419"/><path fill="#fff" d="M15.6 6.5h1.8l-3.9 4.5 4.6 6.1h-3.6l-2.8-3.7-3.2 3.7H6.7l4.2-4.8-4.4-5.8h3.7l2.5 3.4Zm-.6 9.5h1L9.1 7.5H8Z"/>',
    whatsapp: '<circle cx="12" cy="12" r="12" fill="#25d366"/><path fill="none" stroke="#fff" stroke-width="1.5" stroke-linejoin="round" d="M12 5.6a6.3 6.3 0 0 0-5.4 9.6l-.9 3.3 3.4-.9A6.3 6.3 0 1 0 12 5.6Z"/><path fill="#fff" d="M9.9 9c.2-.4.4-.4.6-.4h.4c.1 0 .3 0 .4.3l.5 1.2c.1.2 0 .3 0 .4l-.4.5c-.1.1-.1.2 0 .4.3.5.7 1 1.2 1.4.3.2.5.3.8.4.1.1.3 0 .4-.1l.4-.5c.1-.2.3-.2.5-.1l1.2.6c.2.1.3.1.3.3 0 .4-.1.8-.5 1.1-.4.3-.9.4-1.4.3-1.1-.2-2.2-.8-3.1-1.7-.8-.8-1.4-1.8-1.5-2.6-.1-.4 0-.8.2-1.1Z"/>',
    telegram: '<circle cx="12" cy="12" r="12" fill="#229ed9"/><path fill="#fff" d="m5.7 11.7 10.8-4.2c.5-.2.9.1.8.8l-1.8 8.6c-.1.6-.5.8-1 .5l-2.8-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-2.9 5.2-4.7c.2-.2 0-.3-.4-.1l-6.4 4-2.8-.9c-.6-.2-.6-.6.2-.6Z"/>',
    facebook: '<circle cx="12" cy="12" r="12" fill="#1877f2"/><path fill="#fff" d="M13.3 19v-6h2l.3-2.4h-2.3V9.2c0-.7.2-1.2 1.2-1.2h1.2V5.9c-.2 0-.9-.1-1.8-.1-1.8 0-3 1.1-3 3.1v1.7h-2V13h2v6Z"/>',
    reddit: '<circle cx="12" cy="12" r="12" fill="#ff4500"/><ellipse cx="12" cy="13.6" rx="5.6" ry="3.9" fill="#fff"/><circle cx="17.2" cy="11" r="1.3" fill="#fff"/><circle cx="6.8" cy="11" r="1.3" fill="#fff"/><circle cx="15.6" cy="6.4" r="1.1" fill="#fff"/><path fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round" d="M12 9.7l.9-3.7 2.7.4"/><circle cx="9.9" cy="13" r=".95" fill="#ff4500"/><circle cx="14.1" cy="13" r=".95" fill="#ff4500"/><path fill="none" stroke="#ff4500" stroke-width=".8" stroke-linecap="round" d="M10 15.3c1.2.7 2.8.7 4 0"/>',
    linkedin: '<circle cx="12" cy="12" r="12" fill="#0a66c2"/><rect x="7.2" y="10" width="2.2" height="7" rx=".3" fill="#fff"/><circle cx="8.3" cy="7.6" r="1.3" fill="#fff"/><path fill="#fff" d="M11 10h2.1v1c.4-.7 1.2-1.1 2.1-1.1 1.8 0 2.5 1.1 2.5 2.9V17h-2.2v-3.7c0-.9-.2-1.5-1-1.5s-1.2.6-1.2 1.5V17H11Z"/>',
    email: '<circle cx="12" cy="12" r="12" fill="#5f6f7d"/><rect x="6.2" y="8" width="11.6" height="8.4" rx="1.4" fill="none" stroke="#fff" stroke-width="1.4"/><path d="m6.8 8.8 5.2 4 5.2-4" fill="none" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/>',
  };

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

  // Builds an icon with createElementNS (no innerHTML, which some pages lock down).
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function icon(id) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const [, tag, attrs] of ICONS[id].matchAll(/<(\w+)([^>]*)\/>/g)) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [, k, v] of attrs.matchAll(/([\w-]+)="([^"]*)"/g)) node.setAttribute(k, v);
      svg.appendChild(node);
    }
    return svg;
  }

  function canShareImages() {
    try {
      return !!(navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], 'qr.png', { type: 'image/png' })] }));
    } catch {
      return false;
    }
  }

  let lastChoice = 'qrush'; // the image kind picked last, kept while the page is open

  // text: what the code holds; url: set when it's a web link (enables the social buttons).
  // images: [{ id, label, make: () => canvas }]; a toggle appears when there's more than one.
  // title: heading; showText: show the text under the picture; onDone: Close / after a site opens.
  function render(container, { text, url = null, images, title = 'Share QR code', showText = true, onDone }) {
    container.replaceChildren();
    const card = el('div', 'qr-card qr-share');
    container.appendChild(card);
    card.appendChild(el('div', 'qr-label', title));

    // id -> { canvas, blob }: each image is drawn when first shown, and turned into a PNG
    // only when it's copied, saved or shared (keeps live typing in the popup fast).
    const cache = {};
    const get = (id) => {
      if (!cache[id]) {
        const canvas = images.find((i) => i.id === id).make();
        let blob = null;
        cache[id] = { canvas, get blob() { if (!blob) { blob = toBlob(canvas); blob.catch(() => {}); } return blob; } };
      }
      return cache[id];
    };
    let current = images.some((i) => i.id === lastChoice) ? lastChoice : images[0].id;

    const pic = el('canvas', 'qr-pic');
    const show = () => {
      const { canvas } = get(current);
      // Encode the PNG shortly after it's shown, so Copy/Share don't wait for it (skipped if
      // the popup redraws first because the user is still typing).
      clearTimeout(container.__qrBlobTimer);
      container.__qrBlobTimer = setTimeout(() => { if (container.contains(card)) get(current).blob; }, 250);
      pic.width = canvas.width;
      pic.height = canvas.height;
      pic.getContext('2d').drawImage(canvas, 0, 0);
    };
    if (images.length > 1) {
      const seg = el('div', 'qr-seg');
      seg.setAttribute('role', 'group');
      for (const img of images) {
        const b = el('button', '', img.label);
        b.setAttribute('aria-pressed', String(img.id === current));
        b.addEventListener('click', () => {
          current = lastChoice = img.id;
          for (const o of seg.children) o.setAttribute('aria-pressed', String(o === b));
          show();
          copyBtn.textContent = 'Copy image';
        });
        seg.appendChild(b);
      }
      card.appendChild(seg);
    }
    card.appendChild(pic);
    show();
    if (showText) card.appendChild(el('div', 'qr-text', text));

    const note = el('div', 'qr-note');
    const say = (msg, cls = 'qr-ok') => {
      note.className = 'qr-note ' + cls;
      note.textContent = cls === 'qr-err' && root.QRResultView ? QRResultView.errorText(msg) : msg;
    };
    const fileFor = async () => new File([await get(current).blob], fileName(url || text, current), { type: 'image/png' });

    const row = el('div', 'qr-row');
    const sys = el('button', 'qr-go', 'Share…');
    sys.hidden = !canShareImages(); // https pages and extension pages only
    sys.addEventListener('click', async () => {
      try {
        const data = { files: [await fileFor()], title: 'QR code' };
        if (url) data.text = url;
        await navigator.share(data);
      } catch (e) {
        if (e && e.name !== 'AbortError') say("Couldn't open the share menu here. Use Copy image instead.", 'qr-err');
      }
    });
    const copyBtn = el('button', '', 'Copy image');
    copyBtn.addEventListener('click', async () => {
      const ok = await copyImage(await get(current).blob);
      copyBtn.textContent = ok ? 'Copied ✓' : 'Copy failed';
      if (!ok) say("This page doesn't allow copying images. Use Save image.", 'qr-err');
    });
    const saveBtn = el('button', '', 'Save image');
    saveBtn.addEventListener('click', async () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await get(current).blob);
      a.download = fileName(url || text, current);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      say('✓ Saved to your downloads');
    });
    row.append(sys, copyBtn, saveBtn);
    card.appendChild(row);

    if (url) {
      card.appendChild(el('div', 'qr-sub', 'Post the link'));
      const social = el('div', 'qr-social');
      for (const site of shareLinks(url)) {
        const b = el('button');
        b.title = site.name;
        b.setAttribute('aria-label', site.name);
        b.appendChild(icon(site.id));
        b.addEventListener('click', async () => {
          // Copy the image to paste into the post, but don't hold the site up for long if the
          // clipboard is slow (or refuses).
          const copied = get(current).blob.then(copyImage, () => false);
          await Promise.race([copied, new Promise((r) => setTimeout(r, 300))]);
          if (site.href.startsWith('mailto:')) {
            const a = document.createElement('a');
            a.href = site.href;
            a.click();
          } else {
            await QRActions.openUrl(site.href);
          }
          if (onDone) onDone();
        });
        social.appendChild(b);
      }
      card.appendChild(social);
      card.appendChild(el('div', 'qr-note qr-hint', 'These also copy the QR image, so you can paste it into your post.'));
    }
    card.appendChild(note);

    if (onDone) {
      const end = el('div', 'qr-row');
      const close = el('button', '', 'Close');
      close.addEventListener('click', () => onDone());
      end.appendChild(close);
      card.appendChild(end);
    }
    return card;
  }

  function fileName(text, kind = '') {
    let host = 'code';
    try { host = new URL(text).hostname.replace(/^www\./, '').replace(/[^a-z0-9.-]/gi, '') || host; } catch { /* keep */ }
    return `qr-${host}${kind === 'qrush' ? '-qrush' : ''}.png`;
  }

  root.QRShare = { CSS, ICONS, shareLinks, cropImage, render, fileName };
  if (typeof module !== 'undefined') module.exports = { QRShare: root.QRShare };
})(typeof self !== 'undefined' ? self : this);
