// The popup artwork: a decorative (not scannable) QR-style graphic with ragged edges and the
// "QRush" lettering, in front of a dithered cosine wave that sweeps left to right. The letters
// pop out and settle; the pointer adds a little parallax, and clicking the graphic pops it up.
// 107x83 canvas pixels, drawn with QRDither (two theme colours, 4x4 Bayer, nothing blended).
(function (root) {
  const W = 107, H = 83;
  const N = 21, MOD = 3;                    // 21x21 modules, 3 canvas pixels each
  const MARGIN = 7;                         // panel margin around the modules
  const PANEL = N * MOD + MARGIN * 2;       // 77
  const PX = Math.floor((W - PANEL) / 2), PY = Math.floor((H - PANEL) / 2);
  const QX = PX + MARGIN, QY = PY + MARGIN; // top-left of the modules

  const STEP_MS = 110;      // the wave and the letters advance once per step
  const WAVE_PERIOD = 72, WAVE_STEP = 2;
  const POP_FRAMES = 36;    // letters: one pop-and-settle cycle, ~4 s
  const FRAME_MS = 1000 / 30;
  const CLICK_MS = 400;

  const TEXT = 'QRush', SCALE = 2; // 5x7 pixel font (QRDither.FONT) at 2x

  // Fixed-seed random numbers, so the graphic and its edges are the same every time.
  function rng(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Everything that never changes, at the graphic's resting (centred) position.
  function build() {
    const at = (x, y) => y * W + x;
    const rand = rng(0x5152);

    // Modules: three corner squares, timing lines, the rest random.
    const dark = new Uint8Array(N * N);
    const finder = new Uint8Array(N * N);
    for (const [fx, fy] of [[0, 0], [N - 7, 0], [0, N - 7]]) {
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 7; x++) {
          const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
          dark[(fy + y) * N + fx + x] = ring !== 2 ? 1 : 0;
          finder[(fy + y) * N + fx + x] = 1;
        }
      }
    }
    const reserved = (x, y) => (x < 8 && y < 8) || (x >= N - 8 && y < 8) || (x < 8 && y >= N - 8);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (reserved(x, y)) continue;
        dark[y * N + x] = x === 6 || y === 6 ? (x + y + 1) % 2 : rand() < 0.48 ? 1 : 0;
      }
    }

    // Ragged panel: each edge trimmed by 0, 2 or 4 pixels, changing every few pixels.
    const trim = (len) => {
      const t = [];
      let v = 0;
      for (let i = 0; i < len; i++) {
        if (i % 3 === 0) v = [0, 0, 2, 2, 4][Math.floor(rand() * 5)];
        t.push(v);
      }
      return t;
    };
    const top = trim(PANEL), bottom = trim(PANEL), left = trim(PANEL), right = trim(PANEL);
    const panel = new Uint8Array(W * H);
    for (let y = 0; y < PANEL; y++) {
      for (let x = 0; x < PANEL; x++) {
        if (y < top[x] || PANEL - 1 - y < bottom[x] || x < left[y] || PANEL - 1 - x < right[y]) continue;
        panel[at(PX + x, PY + y)] = 1;
      }
    }

    // Dark module pixels; the outermost modules (not the corner squares) jitter by a pixel.
    const ink = new Uint8Array(W * H);
    for (let my = 0; my < N; my++) {
      for (let mx = 0; mx < N; mx++) {
        if (!dark[my * N + mx]) continue;
        let dx = 0, dy = 0;
        if (!finder[my * N + mx]) {
          const j = () => Math.floor(rand() * 3) - 1;
          if (mx === 0 || mx === N - 1) dx = j();
          if (my === 0 || my === N - 1) dy = j();
        }
        for (let y = 0; y < MOD; y++) {
          for (let x = 0; x < MOD; x++) ink[at(QX + mx * MOD + x + dx, QY + my * MOD + y + dy)] = 1;
        }
      }
    }

    // Static shading: a gentle diagonal gradient across the panel, 0.15 to 0.40.
    const grad = new Float32Array(W * H);
    for (let y = 0; y < PANEL; y++) {
      for (let x = 0; x < PANEL; x++) grad[at(PX + x, PY + y)] = 0.15 + 0.25 * ((x + y) / (2 * (PANEL - 1)));
    }

    // Lettering at rest, centred.
    const tw = (TEXT.length * 6 - 1) * SCALE, th = 7 * SCALE;
    const tx = Math.round((W - tw) / 2), ty = Math.round((H - th) / 2);
    const letter = new Uint8Array(W * H);
    QRDither.pixelText(TEXT, (x, y) => {
      for (let sy = 0; sy < SCALE; sy++) {
        for (let sx = 0; sx < SCALE; sx++) letter[at(tx + x * SCALE + sx, ty + y * SCALE + sy)] = 1;
      }
    });

    // Letter shadows for each lift d (0, 1 or 2): a solid band from the lifted face
    // (d pixels up and left) down to 2 pixels below and right of the resting position.
    const shadow = [0, 1, 2].map((d) => {
      const m = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (!letter[at(x, y)]) continue;
          for (let k = -d; k <= 2; k++) {
            const sx = x + k, sy = y + k;
            if (sx >= 0 && sy >= 0 && sx < W && sy < H) m[at(sx, sy)] = 1;
          }
        }
      }
      return m;
    });
    return { panel, ink, grad, letter, shadow, text: { x: tx, y: ty, w: tw, h: th } };
  }

  let layers = null;

  // How far the letter faces are lifted (0-2 px) on frame f of the pop cycle.
  const liftAt = (f) => Math.round(1 - Math.cos((2 * Math.PI * (f % POP_FRAMES)) / POP_FRAMES));

  // Brightness of every canvas pixel for one moment:
  //   phase    wave offset (px along x), f pop-cycle frame
  //   gx, gy   graphic offset (whole px; parallax and the click pop)
  //   bx, by   backdrop offset (whole px)
  //   pop      click lift in px (0-2): the graphic's resting outline becomes its shadow
  function brightness({ phase = 0, f = 0, gx = 0, gy = 0, bx = 0, by = 0, pop = 0 } = {}) {
    layers ||= build();
    const { panel, ink, grad, letter, shadow } = layers;
    const d = liftAt(f), sh = shadow[d];
    const k = (2 * Math.PI) / WAVE_PERIOD;
    return (x, y) => {
      const lx = x - gx, ly = y - gy; // graphic-local
      if (lx >= 0 && ly >= 0 && lx < W && ly < H) {
        const i = ly * W + lx;
        const fx = lx + d, fy = ly + d; // the face is drawn d px up and left of rest
        if (fx < W && fy < H && letter[fy * W + fx]) return ink[i] ? 0.9 : 1;
        if (sh[i]) return 0;
        if (panel[i]) return ink[i] ? 0.6 * grad[i] : 1 - 0.35 * grad[i];
      }
      if (pop) {
        const rx = lx - pop, ry = ly - pop; // where the graphic rests when not lifted
        if (rx >= 0 && ry >= 0 && rx < W && ry < H && panel[ry * W + rx]) return 0;
      }
      const u = x - bx + 0.5 * (y - by) - phase;
      return 0.05 + 0.25 * (1 + Math.cos(k * u));
    };
  }

  // True when canvas pixel (x, y) is on the graphic at offset (gx, gy).
  function onGraphic(x, y, gx = 0, gy = 0) {
    layers ||= build();
    const lx = x - gx, ly = y - gy;
    return lx >= 0 && ly >= 0 && lx < W && ly < H && !!layers.panel[ly * W + lx];
  }

  // Draws the artwork in `canvas` and wires up the Pause/Play `button`. The button pauses
  // all motion and pointer effects; it starts paused when the system asks for reduced motion.
  // Nothing runs while the page is hidden or the artwork is out of view.
  function mount(canvas, button) {
    canvas.width = W;
    canvas.height = H;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    let paused = reduce.matches, userChose = false, hidden = false;
    const s = { phase: 0, f: 0, gx: 0, gy: 0, bx: 0, by: 0, pop: 0 };
    const ease = { x: 0, y: 0, tx: 0, ty: 0 }; // pointer, -1..1 from the centre (smoothed, target)
    let clickAt = -Infinity, acc = 0, last = 0, raf = 0, drawn = '';

    const draw = () => {
      QRDither.paint(canvas, brightness(s));
      drawn = JSON.stringify(s);
    };

    // Click pop: up to 2 px, rising fast then settling over 400 ms.
    const popAt = (ms) => {
      const p = ms / CLICK_MS;
      if (p < 0 || p >= 1) return 0;
      const up = p < 0.2 ? p / 0.2 : 0.5 * (1 + Math.cos((Math.PI * (p - 0.2)) / 0.8));
      return Math.round(2 * up);
    };

    function tick(now) {
      if (paused || hidden || document.hidden) { raf = 0; return; } // a frame that was already queued
      raf = requestAnimationFrame(tick);
      if (now - last < FRAME_MS - 1) return; // about 30 frames a second
      const dt = Math.min(250, last ? now - last : 0);
      last = now;
      for (acc += dt; acc >= STEP_MS; acc -= STEP_MS) {
        s.phase = (s.phase + WAVE_STEP) % WAVE_PERIOD; // seamless: the wave repeats every period
        s.f = (s.f + 1) % POP_FRAMES;
      }
      ease.x += (ease.tx - ease.x) * 0.18;
      ease.y += (ease.ty - ease.y) * 0.18;
      s.pop = popAt(now - clickAt);
      s.gx = Math.round(ease.x * 3) - s.pop;
      s.gy = Math.round(ease.y * 1) - s.pop;
      s.bx = Math.round(-ease.x * 4);
      s.by = Math.round(-ease.y * 3);
      if (JSON.stringify(s) !== drawn) draw();
    }

    const run = () => {
      const should = !paused && !hidden && !document.hidden;
      if (should && !raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      } else if (!should && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    // Canvas pixel under the pointer.
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: Math.floor(((e.clientX - r.left) / r.width) * W), y: Math.floor(((e.clientY - r.top) / r.height) * H),
        nx: ((e.clientX - r.left) / r.width) * 2 - 1, ny: ((e.clientY - r.top) / r.height) * 2 - 1 };
    };
    canvas.addEventListener('pointermove', (e) => {
      if (paused) return;
      const p = at(e);
      ease.tx = Math.max(-1, Math.min(1, p.nx));
      ease.ty = Math.max(-1, Math.min(1, p.ny));
      canvas.style.cursor = onGraphic(p.x, p.y, s.gx, s.gy) ? 'pointer' : '';
    });
    canvas.addEventListener('pointerleave', () => {
      ease.tx = ease.ty = 0;
      canvas.style.cursor = '';
    });
    canvas.addEventListener('click', (e) => {
      if (paused) return;
      const p = at(e);
      if (onGraphic(p.x, p.y, s.gx, s.gy)) clickAt = performance.now(); // clicks elsewhere do nothing
    });

    const label = () => {
      button.textContent = paused ? 'Play' : 'Pause';
      button.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
    };
    const setPaused = (p) => {
      paused = p;
      if (paused) {
        // Pointer effects stop too: settle the graphic back in the middle.
        ease.x = ease.y = ease.tx = ease.ty = 0;
        clickAt = -Infinity;
        Object.assign(s, { gx: 0, gy: 0, bx: 0, by: 0, pop: 0 });
        canvas.style.cursor = '';
        draw();
      }
      label();
      run();
    };
    button.addEventListener('click', () => { userChose = true; setPaused(!paused); });
    reduce.addEventListener('change', () => { if (!userChose) setPaused(reduce.matches); });
    document.addEventListener('visibilitychange', run);
    if (root.QRTheme) QRTheme.onChange(draw); // also while paused

    draw();
    label();
    run();
    return {
      // The popup hides the artwork while the QR maker or a result needs the room.
      setHidden(h) { hidden = h; run(); },
      isRunning: () => !!raf,
      state: () => ({ ...s }),
    };
  }

  root.QRArtwork = { W, H, POP_FRAMES, mount, build, brightness, onGraphic, liftAt };
})(typeof self !== 'undefined' ? self : globalThis);
