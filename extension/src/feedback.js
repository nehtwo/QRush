// "Copied" feedback: a short sound plus a small impact burst with "Copied to Clipboard".
// Used on web pages (snip overlay, right-click menu), in the popup and in Settings.
// Needs QRSettings. Sound is played with Web Audio from decoded bytes, so page CSPs can't block it.
(function (root) {
  const MAX_SOUND_SECONDS = 4;
  let audioCtx = null;
  let prepared = null; // Promise<{ s: settings, sound, buffer }> — warmed ahead of the first copy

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

  // Loads settings and the custom sound (decoded) so playSound() can start instantly.
  function prepare() {
    prepared = (async () => {
      const [s, sound] = await Promise.all([QRSettings.load(), QRSettings.loadSound()]);
      let buffer = null;
      if (sound && s.soundEnabled) { try { buffer = await decode(sound); } catch { /* bad file */ } }
      return { s, sound, buffer };
    })().catch(() => null);
    return prepared;
  }
  try { chrome.storage.onChanged.addListener(() => { prepared = null; }); } catch { /* no storage events here */ }

  // Built-in sound: a quick rising "pop" and a bright "ding", about a quarter second.
  function playDefault(ac, volume) {
    const t = ac.currentTime + 0.005;
    const blip = (start, f0, f1, dur, type, peak) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, start);
      o.frequency.exponentialRampToValueAtTime(f1, start + dur * 0.4);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * volume), start + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.connect(g).connect(ac.destination);
      o.start(start);
      o.stop(start + dur + 0.02);
    };
    blip(t, 420, 900, 0.07, 'triangle', 0.9);
    blip(t + 0.045, 1568, 1568, 0.2, 'sine', 0.5);
    blip(t + 0.045, 3136, 3136, 0.12, 'sine', 0.12);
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

  // Plays the copy sound per settings. force: play even if sound is turned off (Settings preview).
  async function playSound({ force = false } = {}) {
    try {
      const p = await (prepared || prepare());
      if (!p || (!p.s.soundEnabled && !force)) return;
      const volume = Math.max(0, Math.min(1, Number(p.s.volume)));
      const ac = ctx();
      if (p.sound) {
        try { return playBuffer(ac, p.buffer || (p.buffer = await decode(p.sound)), volume); } catch { /* bad file: fall back */ }
      }
      playDefault(ac, volume);
    } catch { /* audio unavailable: stay silent */ }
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

  root.QRFeedback = { prepare, playSound, showImpact, celebrate, toast, MAX_SOUND_SECONDS };
})(typeof self !== 'undefined' ? self : this);
