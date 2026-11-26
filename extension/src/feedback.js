// Feedback: a chime when a QR code is read; for pump.fun copies a "cha-ching" plus a small
// impact burst with "Copied to Clipboard".
// Used on web pages (snip overlay, right-click menu), in the popup and in Settings.
// Needs QRSettings. Sound is played with Web Audio from decoded bytes, so page CSPs can't block it.
(function (root) {
  const MAX_SOUND_SECONDS = 4;
  let audioCtx = null;

  // Two sounds, each with its own switch, volume and optional custom file:
  //  copy: a pump.fun contract address was copied (built-in: cash-register "cha-ching")
  //  scan: any other QR code was read (built-in: a short bright chime)
  const KINDS = {
    copy: { enabled: 'soundEnabled', volume: 'volume', builtIn: playChaChing },
    scan: { enabled: 'scanSoundEnabled', volume: 'scanVolume', builtIn: playChime },
  };
  const prepared = {}; // kind -> Promise<{ s: settings, sound, buffer }>, warmed ahead of use

  function ctx() {
    if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AudioContext();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function dataUrlToArrayBuffer(dataUrl) {
    const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64).buffer;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  // Decoding needs no live AudioContext (which would want a user gesture first).
  function decode(sound) {
    return new OfflineAudioContext(1, 1, 44100).decodeAudioData(dataUrlToArrayBuffer(sound.dataUrl));
  }

  // Loads settings and a custom sound (decoded) so playSound() can start instantly.
  function prepareKind(kind) {
    prepared[kind] = (async () => {
      const [s, sound] = await Promise.all([QRSettings.load(), QRSettings.loadSound(kind)]);
      let buffer = null;
      if (sound && s[KINDS[kind].enabled]) { try { buffer = await decode(sound); } catch { /* bad file */ } }
      return { s, sound, buffer };
    })().catch(() => null);
    return prepared[kind];
  }
  function prepare() {
    return Promise.all(Object.keys(KINDS).map(prepareKind));
  }
  try { chrome.storage.onChanged.addListener(() => { for (const k in prepared) delete prepared[k]; }); } catch { /* no storage events here */ }

  // A tone with a fast attack and exponential decay. partials: [frequency ratio, level].
  function tone(ac, out, start, freq, dur, peak, { type = 'sine', partials = [[1, 1]], glide = 0 } = {}) {
    for (const [ratio, level] of partials) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq * ratio * (1 - glide), start);
      if (glide) o.frequency.exponentialRampToValueAtTime(freq * ratio, start + 0.03);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * level), start + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur / Math.sqrt(ratio));
      o.connect(g).connect(out);
      o.start(start);
      o.stop(start + dur + 0.05);
    }
  }

  // A short burst of band-passed noise: the mechanical "cha" of a till drawer.
  function noise(ac, out, start, dur, peak, freq) {
    const len = Math.ceil(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = ac.createBufferSource();
    const bp = ac.createBiquadFilter();
    const g = ac.createGain();
    src.buffer = buf;
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 1.4;
    g.gain.value = peak;
    src.connect(bp).connect(g).connect(out);
    src.start(start);
  }

  function output(ac, volume) {
    const out = ac.createGain();
    out.gain.value = volume;
    out.connect(ac.destination);
    return out;
  }

  // Built-in scan sound: two quick, bright notes a fifth apart (E6 then B6), about 0.2 s.
  function playChime(ac, volume) {
    const out = output(ac, volume);
    const t = ac.currentTime + 0.005;
    const bell = [[1, 1], [2, 0.18], [3, 0.06]];
    tone(ac, out, t, 1318.5, 0.16, 0.42, { partials: bell, glide: 0.04 });
    tone(ac, out, t + 0.065, 1975.5, 0.26, 0.4, { partials: bell });
  }

  // Built-in copy sound: a cash-register "cha-ching" (drawer clack, then a bright bell), about 0.7 s.
  function playChaChing(ac, volume) {
    const out = output(ac, volume);
    const t = ac.currentTime + 0.005;
    noise(ac, out, t, 0.045, 0.9, 3200);                                // "cha"
    noise(ac, out, t + 0.05, 0.035, 0.6, 2400);
    tone(ac, out, t + 0.012, 180, 0.07, 0.35, { type: 'triangle' });     // body of the clack
    const bell = [[1, 1], [2.76, 0.45], [5.4, 0.25], [8.93, 0.12]];      // metallic, inharmonic partials
    tone(ac, out, t + 0.1, 2093, 0.75, 0.32, { partials: bell });        // "ching" (C7)...
    tone(ac, out, t + 0.1, 2637, 0.6, 0.2, { partials: bell });          // ...with an E7 on top
  }

  function playBuffer(ac, buffer, volume) {
    const src = ac.createBufferSource();
    const g = ac.createGain();
    src.buffer = buffer;
    g.gain.value = volume;
    src.connect(g).connect(ac.destination);
    src.start();
    src.stop(ac.currentTime + MAX_SOUND_SECONDS);
  }

  // Plays a sound per settings. kind: 'copy' (pump.fun address copied) or 'scan' (a code was read).
  // force: play even if that sound is turned off (Settings preview).
  async function playSound({ kind = 'copy', force = false } = {}) {
    try {
      const k = KINDS[kind];
      const p = await (prepared[kind] || prepareKind(kind));
      if (!k || !p || (!p.s[k.enabled] && !force)) return;
      const volume = Math.max(0, Math.min(1, Number(p.s[k.volume])));
      const ac = ctx();
      if (p.sound) {
        try { return playBuffer(ac, p.buffer || (p.buffer = await decode(p.sound)), volume); } catch { /* bad file: fall back */ }
      }
      k.builtIn(ac, volume);
    } catch { /* audio unavailable: stay silent */ }
  }

  // True when reading this code will copy a pump.fun address (which plays the cha-ching instead).
  function pumpCopies(text, settings) {
    return !!(settings && settings.pumpCopy && QRCore.extractPumpAddress(text));
  }

  // A QR code was read: play the scan sound, unless the cha-ching is about to play for it.
  function scanned(text, settings) {
    if (!pumpCopies(text, settings)) playSound({ kind: 'scan' });
  }

  // True when scanned() will make a sound for this code (the popup waits for it before closing).
  function scanWillPlay(text, settings) {
    return !!(settings && settings.scanSoundEnabled && !pumpCopies(text, settings));
  }

  const CSS = `
    :host { all: initial; }
    .fx { position: fixed; width: 0; height: 0; z-index: 2147483647; pointer-events: none; }
    .ring { position: absolute; left: -14px; top: -14px; width: 28px; height: 28px; border-radius: 50%;
      border: 3px solid #2ec4a0; animation: ring .5s cubic-bezier(.2,.8,.3,1) forwards; }
    .flash { position: absolute; left: -9px; top: -9px; width: 18px; height: 18px; border-radius: 50%;
      background: radial-gradient(circle, #fff 0%, #c9f1e6 45%, rgba(46,196,160,0) 72%); animation: flash .35s ease-out forwards; }
    .ray { position: absolute; left: -2px; top: -2px; width: 4px; height: 12px; border-radius: 2px; background: var(--c, #2ec4a0);
      transform-origin: 2px 2px; animation: ray .45s cubic-bezier(.2,.8,.3,1) forwards; }
    .label { position: absolute; left: 0; top: 0; white-space: nowrap; font: 600 12px/1 'QRush Sans', Inter, system-ui, sans-serif;
      color: #063b30; background: #2ec4a0; padding: 7px 12px; border-radius: 999px; box-shadow: 0 6px 18px rgba(20,40,55,.28);
      animation: label 1.25s cubic-bezier(.2,.8,.3,1) forwards; }
    @keyframes ring { from { transform: scale(.2); opacity: 1; } to { transform: scale(3.2); opacity: 0; } }
    @keyframes flash { from { transform: scale(.3); opacity: 1; } to { transform: scale(2.4); opacity: 0; } }
    @keyframes ray {
      from { transform: rotate(var(--a)) translateY(8px) scaleY(.4); opacity: 1; }
      to { transform: rotate(var(--a)) translateY(34px) scaleY(1); opacity: 0; } }
    @keyframes label {
      0% { transform: translate(-50%, 8px) scale(.4); opacity: 0; }
      18% { transform: translate(-50%, -34px) scale(1.12); opacity: 1; }
      30% { transform: translate(-50%, -32px) scale(1); opacity: 1; }
      75% { transform: translate(-50%, -38px) scale(1); opacity: 1; }
      100% { transform: translate(-50%, -50px) scale(1); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) {
      .ring, .flash, .ray { display: none; }
      .label { animation: none; transform: translate(-50%, -34px); }
    }
  `;

  function host(name) {
    const h = document.createElement(name);
    const shadow = h.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS + TOAST_CSS);
    shadow.adoptedStyleSheets = [sheet];
    document.documentElement.appendChild(h);
    return { h, shadow };
  }

  // Impact burst centred on (x, y) in viewport CSS px.
  function showImpact(x, y, text = 'Copied to Clipboard') {
    const vw = document.documentElement.clientWidth || innerWidth;
    const vh = document.documentElement.clientHeight || innerHeight;
    x = Math.min(Math.max(x, 80), vw - 80);
    y = Math.min(Math.max(y, 60), vh - 20);
    const { h, shadow } = host('qr-snap-impact');
    const fx = document.createElement('div');
    fx.className = 'fx';
    fx.style.left = x + 'px';
    fx.style.top = y + 'px';
    fx.append(Object.assign(document.createElement('div'), { className: 'flash' }));
    fx.append(Object.assign(document.createElement('div'), { className: 'ring' }));
    for (let i = 0; i < 8; i++) {
      const ray = document.createElement('div');
      ray.className = 'ray';
      ray.style.setProperty('--a', i * 45 + 22 + 'deg');
      if (i % 2) ray.style.setProperty('--c', '#ff7a6b'); // alternate mint and coral rays
      fx.append(ray);
    }
    const label = document.createElement('div');
    label.className = 'label';
    label.textContent = text;
    fx.append(label);
    shadow.append(fx);
    setTimeout(() => h.remove(), 1400);
  }

  // Sound + burst. Resolves right away; the effect keeps playing on its own.
  function celebrate(x, y) {
    playSound();
    showImpact(x, y);
  }

  const TOAST_CSS = `
    .toast { position: fixed; z-index: 2147483647; bottom: 24px; left: 50%; transform: translateX(-50%);
      background: #e6ecf1; color: #22313d; padding: 10px 16px; border-radius: 14px;
      font: 13px/1.4 'QRush Sans', Inter, system-ui, sans-serif; box-shadow: 0 10px 30px rgba(20,40,55,.28), inset 1px 1px 0 #fff; }
    .toast.err { color: #c62f2f; }
  `;

  function toast(message, ok = true) {
    document.querySelectorAll('qr-snap-toast').forEach((n) => n.remove());
    const { h, shadow } = host('qr-snap-toast');
    const box = document.createElement('div');
    box.className = ok ? 'toast' : 'toast err';
    box.textContent = message;
    shadow.append(box);
    setTimeout(() => h.remove(), 2500);
  }

  root.QRFeedback = { prepare, playSound, scanned, scanWillPlay, showImpact, celebrate, toast, MAX_SOUND_SECONDS };
})(typeof self !== 'undefined' ? self : this);
