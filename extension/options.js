const saved = document.getElementById('saved');
const $ = (id) => document.getElementById(id);
let timer;

// The pump.fun section starts closed; remember if the user opens it (a page convenience only).
const pumpSection = $('pumpSection');
try { pumpSection.open = localStorage.getItem('pumpSectionOpen') === '1'; } catch { /* storage blocked */ }
pumpSection.addEventListener('toggle', () => {
  try { localStorage.setItem('pumpSectionOpen', pumpSection.open ? '1' : '0'); } catch { /* storage blocked */ }
});

// --- Theme: text-mode choices, [x] Blue Screen  [ ] Terminal ... (a native radio group, so
// arrow keys move between them and screen readers announce the selection).
const themeChoices = $('themeChoices');
for (const t of QRTheme.THEMES) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'theme';
  input.value = t.id;
  input.className = 'box';
  input.checked = t.id === QRTheme.current();
  input.addEventListener('change', async () => {
    if (!input.checked) return;
    await QRTheme.save(t.id);
    flashSaved();
  });
  label.append(input, document.createTextNode(t.name));
  themeChoices.appendChild(label);
}
// Follow changes made elsewhere (another settings tab) and the saved value once it's read.
QRTheme.onChange((id) => { for (const r of themeChoices.querySelectorAll('input')) r.checked = r.value === id; });
QRTheme.load().then((id) => { for (const r of themeChoices.querySelectorAll('input')) r.checked = r.value === id; });

// The pixel-art logo in the theme's colours (3px dots), redrawn for each theme.
const logoArt = $('logoArt');
logoArt.width = logoArt.height = QRLogo.GRID;
const drawLogo = () => {
  const ctx = logoArt.getContext('2d');
  ctx.clearRect(0, 0, logoArt.width, logoArt.height);
  QRLogo.draw(ctx, QRTheme.colors());
};
drawLogo();
QRTheme.onChange(drawLogo);

function flashSaved() {
  saved.textContent = 'Saved.';
  clearTimeout(timer);
  timer = setTimeout(() => { saved.textContent = ''; }, 1500);
}

// The two sounds share the same controls; element ids differ by prefix.
//  copy: pump.fun address copied (ids: soundEnabled, volume, soundName, chooseSound, ...)
//  scan: any QR code read (ids: scanSoundEnabled, scanVolume, scanSoundName, chooseScanSound, ...)
const SOUNDS = {
  copy: { enabled: 'soundEnabled', volume: 'volume', volumeVal: 'volumeVal', rows: 'soundRows', name: 'soundName',
    choose: 'chooseSound', file: 'soundFile', reset: 'resetSound', test: 'testSound', msg: 'soundMsg',
    builtInName: 'Built-in cha-ching', burst: true },
  scan: { enabled: 'scanSoundEnabled', volume: 'scanVolume', volumeVal: 'scanVolumeVal', rows: 'scanSoundRows',
    name: 'scanSoundName', choose: 'chooseScanSound', file: 'scanSoundFile', reset: 'resetScanSound',
    test: 'testScanSound', msg: 'scanSoundMsg', builtInName: 'Built-in chime (90s synth)', burst: false },
};

// Options that only make sense while another one is on.
function updateDependent() {
  const pumpOn = $('pumpCopy').checked;
  $('pumpNoOpen').disabled = !pumpOn;
  $('pumpNoOpenRow').classList.toggle('disabled', !pumpOn);
  // The pause only matters when an address is copied and the page then opens.
  const pauseApplies = pumpOn && !$('pumpNoOpen').checked;
  $('copyFeedbackDelay').disabled = !pauseApplies;
  $('copyFeedbackDelayRow').classList.toggle('disabled', !pauseApplies);
  for (const ids of Object.values(SOUNDS)) {
    const on = $(ids.enabled).checked;
    $(ids.volume).disabled = !on;
    $(ids.rows).classList.toggle('disabled', !on);
  }
}

QRSettings.load().then((s) => {
  for (const [key, def] of Object.entries(QRSettings.DEFAULTS)) {
    if (typeof def !== 'boolean') continue;
    const box = $(key);
    box.checked = !!s[key];
    box.addEventListener('change', async () => {
      await QRSettings.save({ [key]: box.checked });
      QRFeedback.prepare();
      updateDependent();
      flashSaved();
    });
  }
  for (const radio of document.querySelectorAll('input[name=snipMode]')) {
    radio.checked = radio.value === s.snipMode;
    radio.addEventListener('change', async () => {
      if (!radio.checked) return;
      await QRSettings.save({ snipMode: radio.value });
      flashSaved();
    });
  }
  for (const [kind, ids] of Object.entries(SOUNDS)) {
    const vol = $(ids.volume);
    vol.value = s[ids.volume];
    const showVol = () => { $(ids.volumeVal).textContent = Math.round(vol.value * 100) + '%'; };
    showVol();
    vol.addEventListener('input', showVol);
    vol.addEventListener('change', async () => {
      await QRSettings.save({ [ids.volume]: Number(vol.value) });
      flashSaved();
      QRFeedback.prepare();
      QRFeedback.playSound({ kind });
    });
  }
  updateDependent();
});

// --- Custom sounds ---
function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function setupSound(kind, ids) {
  const msg = (text, isError = false) => {
    $(ids.msg).textContent = isError ? '*** ERROR: ' + text : text;
    $(ids.msg).className = isError ? 'desc err' : 'desc';
  };
  const render = async () => {
    const sound = await QRSettings.loadSound(kind);
    $(ids.name).textContent = sound ? sound.name : ids.builtInName;
    $(ids.reset).hidden = !sound;
  };
  const test = () => {
    QRFeedback.playSound({ kind, force: true });
    if (ids.burst) {
      const r = $(ids.test).getBoundingClientRect();
      QRFeedback.showImpact(r.left + r.width / 2, r.top + r.height / 2);
    }
  };

  $(ids.choose).addEventListener('click', () => $(ids.file).click());
  $(ids.file).addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > QRSettings.MAX_SOUND_BYTES) {
      return msg(`That file is ${(file.size / 1048576).toFixed(1)} MB. Please pick one under 2 MB.`, true);
    }
    let duration;
    try {
      const ac = new AudioContext();
      duration = (await ac.decodeAudioData(await file.arrayBuffer())).duration;
      ac.close();
    } catch {
      return msg("That file couldn't be played. Try an MP3, WAV or OGG file.", true);
    }
    await QRSettings.saveSound({ name: file.name, dataUrl: await readAsDataUrl(file) }, kind);
    QRFeedback.prepare();
    await render();
    msg(duration > QRFeedback.MAX_SOUND_SECONDS
      ? `Saved. It's ${duration.toFixed(1)} s long, so only the first ${QRFeedback.MAX_SOUND_SECONDS} s will play.`
      : 'Saved.');
    QRFeedback.playSound({ kind, force: true });
  });
  $(ids.reset).addEventListener('click', async () => {
    await QRSettings.clearSound(kind);
    QRFeedback.prepare();
    await render();
    msg('Back to the built-in sound.');
  });
  $(ids.test).addEventListener('click', test);
  render();
}
for (const [kind, ids] of Object.entries(SOUNDS)) setupSound(kind, ids);

const LABELS = {
  'start-snip': 'Snip a QR code from the current tab',
  'make-qr': 'Make a QR code from the highlighted link (or the page)',
  _execute_action: 'Open the popup (paste a QR image)',
};

async function renderShortcuts() {
  const table = document.getElementById('shortcuts');
  table.replaceChildren();
  for (const cmd of await chrome.commands.getAll()) {
    const tr = document.createElement('tr');
    const name = document.createElement('td');
    name.textContent = LABELS[cmd.name] || cmd.description || cmd.name;
    const keys = document.createElement('td');
    keys.className = 'keys';
    if (cmd.shortcut) {
      const k = document.createElement('kbd');
      k.textContent = cmd.shortcut;
      keys.appendChild(k);
    } else {
      const unset = document.createElement('span');
      unset.className = 'unset';
      unset.textContent = 'Not set';
      keys.appendChild(unset);
    }
    tr.append(name, keys);
    table.appendChild(tr);
  }
}

document.getElementById('changeKeys').addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});
// Refresh when coming back from Chrome's shortcut page.
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderShortcuts(); });
renderShortcuts();
