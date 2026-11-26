const resultBox = document.getElementById('result');
const drop = document.getElementById('drop');

// Inject the result card's styles into the popup page once.
const style = document.createElement('style');
style.textContent = QRResultView.CSS;
document.head.appendChild(style);

document.getElementById('settings').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

// Show the snip shortcut the user has actually set (it can be changed in Settings).
chrome.commands.getAll().then((cmds) => {
  const snip = cmds.find((c) => c.name === 'start-snip');
  const hint = document.getElementById('hint');
  if (snip && snip.shortcut) {
    hint.append('Shortcut: ');
    snip.shortcut.split('+').forEach((k, i) => {
      if (i) hint.append('+');
      const kbd = document.createElement('kbd');
      kbd.textContent = k;
      hint.append(kbd);
    });
  } else {
    hint.textContent = 'No shortcut set — add one in Settings';
  }
});

document.getElementById('snip').addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({ type: 'start-snip' });
  if (res && res.ok) window.close();
  else showError((res && res.error) || 'Could not start the snipping tool.');
});

function showError(msg) {
  resultBox.hidden = false;
  resultBox.replaceChildren();
  const card = document.createElement('div');
  card.className = 'qr-card';
  const note = document.createElement('div');
  note.className = 'qr-note qr-err';
  note.textContent = msg;
  card.appendChild(note);
  resultBox.appendChild(card);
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
  try {
    const pixels = await imageDataFromBlob(blob);
    try {
      await loadDecoder();
      [decoded] = await QRDecoder.read(pixels, 1);
    } catch {
      return showError("The QR reader couldn't start. Try reloading QRush.");
    }
  } catch {
    return showError("That file couldn't be read as an image.");
  }
  resultBox.hidden = false;
  if (!decoded) return QRResultView.render(resultBox, null, { emptyMessage: 'No QR code found in that image.' });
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
  else showError('The clipboard has no image. Copy a QR image first, or use Snip.');
});

drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
  if (file) processBlob(file); else showError('Drop an image file.');
});
document.getElementById('file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) processBlob(file);
});

drop.focus();
