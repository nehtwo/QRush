const resultBox = document.getElementById('result');
const drop = document.getElementById('drop');

// Inject the result card's styles into the popup page once.
const style = document.createElement('style');
style.textContent = QRResultView.CSS + QRShare.CSS;
document.head.appendChild(style);

// The artwork, and the room it needs: it steps aside while the QR maker or a result is
// showing, so the popup stays within Chrome's 600px height.
const art = QRArtwork.mount(document.getElementById('art'), document.getElementById('artToggle'));
function updateCompact() {
  const compact = !document.getElementById('maker').hidden || !resultBox.hidden;
  document.body.classList.toggle('compact', compact);
  art.setHidden(compact);
}

// Stepped progress bar while a pasted image is read (only if that takes a moment).
const progressBox = document.getElementById('progress');
const progressCanvas = document.getElementById('progressBar');
progressCanvas.width = 105; // 315px at 3px per dot
progressCanvas.height = 3; // 9px inside the 2px border
const progressBar = QRDither.progress(progressCanvas);
async function withProgress(work) {
  const show = setTimeout(() => { progressBox.hidden = false; progressBar.start(); }, 120);
  try {
    return await work();
  } finally {
    clearTimeout(show);
    progressBar.stop().set(0);
    progressBox.hidden = true;
  }
}

document.getElementById('settings').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

// Show the shortcuts the user has actually set (they can be changed in Settings).
chrome.commands.getAll().then((cmds) => {
  const hint = document.getElementById('hint');
  const shown = [['start-snip', 'Snip'], ['make-qr', 'Make QR']]
    .map(([name, label]) => [cmds.find((c) => c.name === name), label])
    .filter(([cmd]) => cmd && cmd.shortcut);
  if (!shown.length) return void (hint.textContent = 'No shortcuts set. Add them in Settings.');
  shown.forEach(([cmd, label], n) => {
    if (n) hint.append(' · ');
    hint.append(label + ' ');
    cmd.shortcut.split('+').forEach((k, i) => {
      if (i) hint.append('+');
      const kbd = document.createElement('kbd');
      kbd.textContent = k;
      hint.append(kbd);
    });
  });
});

document.getElementById('snip').addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({ type: 'start-snip' });
  if (res && res.ok) window.close();
  else showError((res && res.error) || 'Could not start the snipping tool. Reload the page and try again.');
});

function showError(msg) {
  resultBox.hidden = false;
  resultBox.replaceChildren();
  const card = document.createElement('div');
  card.className = 'qr-card';
  const note = document.createElement('div');
  note.className = 'qr-note qr-err';
  note.textContent = QRResultView.errorText(msg);
  card.appendChild(note);
  resultBox.appendChild(card);
  updateCompact();
}

async function imageDataFromBlob(blob) {
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; // transparent PNGs: give the QR a white background
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

// The QR decoder (WebAssembly, ~0.9 MB) loads right after the popup is drawn, not before
// it, so the popup opens instantly; a paste waits for it only if it's somehow not ready.
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
}
let decoderReady = null;
function loadDecoder() {
  return (decoderReady ||= loadScript('lib/zxing-reader.js')
    .then(() => loadScript('src/decoder.js'))
    .then(() => QRDecoder.init())
    .catch((e) => { decoderReady = null; throw e; }));
}
requestAnimationFrame(() => setTimeout(() => { loadDecoder().catch(() => {}); QRFeedback.prepare(); }, 0));

// Opening a tab closes the popup (and its sound), so wait just long enough for the
// built-in sound (~0.25 s) to finish. Skipped when the user turns the pause off in Settings.
const POPUP_OPEN_DELAY_MS = 250;
// Same for the scan chime (~0.2 s) before a link opens. Only when the chime is turned on.
const POPUP_SCAN_SOUND_MS = 180;

async function processBlob(blob) {
  const settingsP = QRSettings.load();
  let decoded;
  const failed = await withProgress(async () => {
    try {
      const pixels = await imageDataFromBlob(blob);
      try {
        await loadDecoder();
        [decoded] = await QRDecoder.read(pixels, 1);
      } catch {
        return "The QR reader couldn't start. Reload QRush and try again.";
      }
    } catch {
      return "That file couldn't be read as an image. Try a PNG or JPG.";
    }
    return null;
  });
  if (failed) return showError(failed);
  resultBox.hidden = false;
  updateCompact();
  if (!decoded) {
    return QRResultView.render(resultBox, null, { emptyMessage: 'No QR code found in that image. Try a sharper or larger picture.' });
  }
  const settings = await settingsP;
  QRFeedback.scanned(decoded.text, settings);
  if (QRActions.willOpen(decoded.text, settings) && QRFeedback.scanWillPlay(decoded.text, settings)) {
    await new Promise((res) => setTimeout(res, POPUP_SCAN_SOUND_MS));
  }
  const result = await QRActions.handle(decoded.text, settings, {
    onCopied: async () => {
      const r = drop.getBoundingClientRect();
      QRFeedback.celebrate(r.left + r.width / 2, r.top + r.height / 2);
      await QRActions.pauseBeforeOpen(decoded.text, settings, POPUP_OPEN_DELAY_MS);
    },
  });
  QRResultView.render(resultBox, result, {
    onOpen: async (r) => { await QRActions.openUrl(r.url); window.close(); },
  });
}

function firstImage(items) {
  for (const item of items || []) {
    if (item.kind === 'file' && item.type.startsWith('image/')) return item.getAsFile();
  }
  return null;
}

document.addEventListener('paste', (e) => {
  const blob = firstImage(e.clipboardData && e.clipboardData.items);
  if (blob) { e.preventDefault(); processBlob(blob); }
  else if (e.target.id === 'makeText') return; // text pasted into the QR maker
  else showError('The clipboard has no image. Copy a QR image first, or use Snip.');
});

drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
  if (file) processBlob(file); else showError("That isn't an image. Drop a PNG or JPG file.");
});
document.getElementById('file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) processBlob(file);
});

drop.focus();

// --- QR maker: a code for the current page (or anything typed), redrawn as you type. ---
const createBtn = document.getElementById('create');
const maker = document.getElementById('maker');
const makeText = document.getElementById('makeText');
const makerOut = document.getElementById('makerOut');
// Fetched now so the maker opens instantly (activeTab lets the popup see the page's address).
let pageUrl = '';
chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => { pageUrl = (tab && tab.url) || ''; }).catch(() => {});

function openMaker() {
  createBtn.hidden = true;
  drop.hidden = true;
  resultBox.hidden = true;
  maker.hidden = false;
  if (!makeText.value && /^https?:\/\//i.test(pageUrl)) makeText.value = pageUrl;
  drawCode();
  updateCompact();
  makeText.focus();
  makeText.select(); // typing replaces the page address
}
function closeMaker() {
  maker.hidden = true;
  createBtn.hidden = false;
  drop.hidden = false;
  updateCompact();
}

function makerMessage(text) {
  const m = document.createElement('div');
  m.className = 'qr-msg';
  m.textContent = text;
  makerOut.replaceChildren(m);
}

function drawCode() {
  const text = makeText.value;
  if (!text.trim()) return makerMessage('Type or paste a link, or any text.');
  const bytes = new TextEncoder().encode(text).length;
  const images = [];
  // The QRush version needs the strongest error correction (room for the logo), so it holds less.
  if (bytes <= QRGen.maxBytes('H')) images.push({ id: 'qrush', label: 'QRush', make: () => QRGen.renderBranded(text) });
  if (bytes <= QRGen.maxBytes('M')) images.push({ id: 'plain', label: 'Plain', make: () => QRGen.renderPlain(text) });
  if (!images.length) {
    return makerMessage(QRResultView.errorText(`Too long for a QR code (${bytes} of ${QRGen.maxBytes('M')} bytes). Shorten the text.`));
  }
  const info = QRCore.classify(text);
  QRShare.render(makerOut, {
    text,
    url: info.kind === 'web' ? info.url : null,
    images,
    title: 'Your QR code',
    showText: false,
    onDone: closeMaker,
  });
}

let drawPending = 0;
makeText.addEventListener('input', () => {
  cancelAnimationFrame(drawPending);
  drawPending = requestAnimationFrame(drawCode);
});
createBtn.addEventListener('click', openMaker);

// Branded codes are drawn in the theme's colours: redraw when it changes.
QRTheme.onChange(() => { if (!maker.hidden) drawCode(); });

// Alt+R or the right-click item on a page where QRush can't show its panel (chrome:// pages,
// the Web Store) hands the text over here instead.
try {
  chrome.storage.session.get('pendingMake').then(({ pendingMake }) => {
    if (typeof pendingMake !== 'string') return;
    chrome.storage.session.remove('pendingMake');
    makeText.value = pendingMake;
    openMaker();
  }).catch(() => {});
} catch { /* no session storage here */ }
