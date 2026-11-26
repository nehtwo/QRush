const saved = document.getElementById('saved');
const $ = (id) => document.getElementById(id);
let timer;

// The pump.fun section starts closed; remember if the user opens it (a page convenience only).
const pumpSection = $('pumpSection');
try { pumpSection.open = localStorage.getItem('pumpSectionOpen') === '1'; } catch { /* storage blocked */ }
pumpSection.addEventListener('toggle', () => {
  try { localStorage.setItem('pumpSectionOpen', pumpSection.open ? '1' : '0'); } catch { /* storage blocked */ }
});

function flashSaved() {
  saved.textContent = 'Saved ✓';
  clearTimeout(timer);
  timer = setTimeout(() => { saved.textContent = ''; }, 1500);
}

// Options that only make sense while another one is on.
function updateDependent() {
  const pumpOn = $('pumpCopy').checked;
  $('pumpNoOpen').disabled = !pumpOn;
  $('pumpNoOpenRow').classList.toggle('disabled', !pumpOn);
  // The pause only matters when an address is copied and the page then opens.
  const pauseApplies = pumpOn && !$('pumpNoOpen').checked;
  $('copyFeedbackDelay').disabled = !pauseApplies;
  $('copyFeedbackDelayRow').classList.toggle('disabled', !pauseApplies);
  const soundOn = $('soundEnabled').checked;
  $('volume').disabled = !soundOn;
  $('soundRows').classList.toggle('disabled', !soundOn);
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
  const vol = $('volume');
  vol.value = s.volume;
  const showVol = () => { $('volumeVal').textContent = Math.round(vol.value * 100) + '%'; };
  showVol();
  vol.addEventListener('input', showVol);
  vol.addEventListener('change', async () => {
    await QRSettings.save({ volume: Number(vol.value) });
    flashSaved();
    QRFeedback.prepare();
    QRFeedback.playSound();
  });
  updateDependent();
});

// --- Custom sound ---
function soundMsg(text, isError = false) {
  $('soundMsg').textContent = text;
  $('soundMsg').className = isError ? 'desc err' : 'desc';
}

async function renderSound() {
  const sound = await QRSettings.loadSound();
  $('soundName').textContent = sound ? sound.name : 'Built-in pop';
  $('resetSound').hidden = !sound;
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

$('chooseSound').addEventListener('click', () => $('soundFile').click());
$('soundFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > QRSettings.MAX_SOUND_BYTES) {
    return soundMsg(`That file is ${(file.size / 1048576).toFixed(1)} MB. Please pick one under 2 MB.`, true);
  }
  let duration;
  try {
    const ac = new AudioContext();
    duration = (await ac.decodeAudioData(await file.arrayBuffer())).duration;
    ac.close();
  } catch {
    return soundMsg("That file couldn't be played. Try an MP3, WAV or OGG file.", true);
  }
  await QRSettings.saveSound({ name: file.name, dataUrl: await readAsDataUrl(file) });
  QRFeedback.prepare();
  await renderSound();
  soundMsg(duration > QRFeedback.MAX_SOUND_SECONDS
    ? `Saved. It's ${duration.toFixed(1)} s long, so only the first ${QRFeedback.MAX_SOUND_SECONDS} s will play.`
    : 'Saved.');
  QRFeedback.playSound({ force: true });
});

$('resetSound').addEventListener('click', async () => {
  await QRSettings.clearSound();
  QRFeedback.prepare();
  await renderSound();
  soundMsg('Back to the built-in sound.');
});

$('testSound').addEventListener('click', () => {
  const r = $('testSound').getBoundingClientRect();
  QRFeedback.playSound({ force: true });
  QRFeedback.showImpact(r.left + r.width / 2, r.top + r.height / 2);
});

renderSound();

const LABELS = {
  'start-snip': 'Snip a QR code from the current tab',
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
      keys.innerHTML = '<span class="unset">Not set</span>';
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
