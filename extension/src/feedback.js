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

  // Built-in scan sound, in the style of a 90s desktop synth (an original sound): a warm,
  // slightly detuned pad chord (E major 9) swelling through an opening low-pass filter, under
  // two soft FM bell notes (E6 then B6) with a short echo. About 1 s; the bells and the start
  // of the swell come first, so it still reads when the popup closes after ~0.2 s.
  function playChime(ac, volume) {
    const out = output(ac, volume);
    const t = ac.currentTime + 0.005;
    const END = 1.05;

    // Echo: a feedback delay, mixed in quietly.
    const echo = ac.createDelay(1);
    echo.delayTime.value = 0.14;
    const fb = ac.createGain();
    fb.gain.value = 0.32;
    const wet = ac.createGain();
    wet.gain.value = 0.3;
    echo.connect(fb).connect(echo);
    echo.connect(wet).connect(out);
    const mix = ac.createGain();
    mix.gain.value = 1.6; // about as loud as the other built-in sounds at the same volume
    mix.connect(out);
    mix.connect(echo);

    // Pad: two sawtooths per note, 7 cents apart, through a filter that opens then settles.
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.exponentialRampToValueAtTime(2800, t + 0.22);
    lp.frequency.exponentialRampToValueAtTime(900, t + END);
    const pad = ac.createGain();
    pad.gain.setValueAtTime(0.0001, t);
    pad.gain.exponentialRampToValueAtTime(1, t + 0.06);
    pad.gain.setValueAtTime(1, t + 0.35);
    pad.gain.exponentialRampToValueAtTime(0.0001, t + END);
    lp.connect(pad).connect(mix);
    for (const f of [164.81, 246.94, 311.13, 369.99, 415.3]) { // E3 B3 D#4 F#4 G#4
      for (const cents of [-7, 7]) {
        const o = ac.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = cents;
        const g = ac.createGain();
        g.gain.value = 0.028;
        o.connect(g).connect(lp);
        o.start(t);
        o.stop(t + END + 0.05);
      }
    }

    // Bells: a sine carrier with a sine modulator at 3.5x (a glassy FM tone) whose brightness fades.
    const bell = (start, freq, peak, dur) => {
      const car = ac.createOscillator(), mod = ac.createOscillator();
      const depth = ac.createGain(), env = ac.createGain();
      car.frequency.value = freq;
      mod.frequency.value = freq * 3.5;
      depth.gain.setValueAtTime(freq * 1.2, start);
      depth.gain.exponentialRampToValueAtTime(freq * 0.05, start + dur);
      mod.connect(depth).connect(car.frequency);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(peak, start + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      car.connect(env).connect(mix);
      for (const o of [car, mod]) { o.start(start); o.stop(start + dur + 0.05); }
    };
    bell(t, 1318.5, 0.2, 0.7);         // E6
    bell(t + 0.09, 1975.5, 0.16, 0.8); // B6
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


  // Burst and toasts in theme colours only: pixel art on a low-resolution canvas (3px dots),
  // drawn frame by frame in hard steps. No gradients, transparency or shadows.
  const DOT = 3, BURST = 48; // burst canvas: 48x48 dots
  const CSS = `
    :host { all: initial; }
    .fx { position: fixed; width: 0; height: 0; z-index: 2147483647; pointer-events: none; }
    .fx canvas { position: absolute; left: ${(-BURST * DOT) / 2}px; top: ${(-BURST * DOT) / 2}px;
      width: ${BURST * DOT}px; height: ${BURST * DOT}px; image-rendering: pixelated; }
    .label { position: absolute; left: 0; top: -48px; transform: translateX(-50%); white-space: nowrap;
      font: 700 14px/20px 'QRush Mono', Consolas, monospace; color: var(--base); background: var(--dither);
      border: 2px solid var(--highlight); padding: 0 8px; animation: label 1.25s steps(1, end) forwards; }
    /* Rises in three hard steps. */
    @keyframes label { 0% { top: -36px; } 12% { top: -44px; } 24% { top: -48px; } 76% { top: -48px; } 88% { top: -56px; } 100% { top: -56px; } }
    @media (prefers-reduced-motion: reduce) { .fx canvas { display: none; } .label { animation: none; } }
  `;

  const themeVars = () => (root.QRTheme ? QRTheme.cssVars() : '--base: #000000; --dither: #AAAAAA; --highlight: #FFFFFF;');

  function host(name) {
    const h = document.createElement(name);
    h.setAttribute('style', themeVars());
    const shadow = h.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS + TOAST_CSS);
    shadow.adoptedStyleSheets = [sheet];
    document.documentElement.appendChild(h);
    return { h, shadow };
  }

  // One frame of the burst: a flash, then a pixel ring and eight rays moving outwards.
  function drawBurst(ctx, frame, colors) {
    const c = BURST / 2;
    ctx.clearRect(0, 0, BURST, BURST);
    if (frame === 0) {
      ctx.fillStyle = colors.base;
      ctx.fillRect(c - 4, c - 4, 8, 8);
      ctx.fillStyle = colors.highlight;
      ctx.fillRect(c - 3, c - 3, 6, 6);
      return;
    }
    const r = 3 + frame * 2.4;
    const ring = frame % 2 ? colors.highlight : colors.dither;
    for (let y = 0; y < BURST; y++) {
      for (let x = 0; x < BURST; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (d < r - 1 || d >= r + 1) continue;
        ctx.fillStyle = d < r ? ring : colors.base; // a --base edge keeps it visible on light pages
        ctx.fillRect(x, y, 1, 1);
      }
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      ctx.fillStyle = i % 2 ? colors.dither : colors.highlight;
      for (let k = 0; k < 3; k++) {
        const d = r + 3 + k;
        ctx.fillRect(Math.floor(c + Math.cos(a) * d), Math.floor(c + Math.sin(a) * d), 1, 1);
      }
    }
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
    fx.style.left = Math.round(x) + 'px';
    fx.style.top = Math.round(y) + 'px';
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = BURST;
    const label = document.createElement('div');
    label.className = 'label';
    label.textContent = text;
    fx.append(canvas, label);
    shadow.append(fx);

    const cs = getComputedStyle(fx);
    const colors = { base: cs.getPropertyValue('--base').trim(), dither: cs.getPropertyValue('--dither').trim(),
      highlight: cs.getPropertyValue('--highlight').trim() };
    const ctx = canvas.getContext('2d');
    let frame = 0;
    drawBurst(ctx, frame, colors);
    const timer = setInterval(() => {
      frame++;
      if (frame > 7) { clearInterval(timer); ctx.clearRect(0, 0, BURST, BURST); return; }
      drawBurst(ctx, frame, colors);
    }, 55);
    setTimeout(() => { clearInterval(timer); h.remove(); }, 1400);
  }

  // Sound + burst. Resolves right away; the effect keeps playing on its own.
  function celebrate(x, y) {
    playSound();
    showImpact(x, y);
  }

  const TOAST_CSS = `
    .toast { position: fixed; z-index: 2147483647; bottom: 24px; left: 50%; transform: translateX(-50%); max-width: 90vw;
      background: var(--base); color: var(--highlight); border: 2px solid var(--highlight); padding: 8px 12px;
      font: 14px/20px 'QRush Mono', Consolas, monospace; }
    .toast.err { font-weight: 700; }
  `;

  function toast(message, ok = true) {
    document.querySelectorAll('qr-snap-toast').forEach((n) => n.remove());
    const { h, shadow } = host('qr-snap-toast');
    const box = document.createElement('div');
    box.className = ok ? 'toast' : 'toast err';
    box.setAttribute('role', ok ? 'status' : 'alert');
    box.textContent = ok || String(message).startsWith('*** ERROR:') ? message : '*** ERROR: ' + message;
    shadow.append(box);
    setTimeout(() => h.remove(), 2500);
  }

  root.QRFeedback = { prepare, playSound, scanned, scanWillPlay, showImpact, celebrate, toast, MAX_SOUND_SECONDS };
})(typeof self !== 'undefined' ? self : this);
