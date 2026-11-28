// Colour themes: the list, the saved choice (chrome.storage.local) and switching.
// Loaded in the <head> of extension pages (marked <html data-qrush-page>) so the saved theme
// is applied before anything is drawn. Also loaded in the background worker and on web pages
// (snip overlay, copy burst), where it only reports the theme and never touches the page.
(function (root) {
  // Same values as theme.css (tests check they match).
  const THEMES = [
    { id: 'bluescreen', name: 'Blue Screen', base: '#0000AA', dither: '#AAAAAA', highlight: '#FFFFFF' },
    { id: 'terminal', name: 'Terminal', base: '#001100', dither: '#22CC44', highlight: '#CCFFCC' },
    { id: 'radiation', name: 'Radiation', base: '#171200', dither: '#E6B800', highlight: '#FFF0A6' },
    { id: 'mono', name: 'Monochrome', base: '#000000', dither: '#AAAAAA', highlight: '#FFFFFF' },
  ];
  const DEFAULT = 'mono';
  const KEY = 'theme';         // chrome.storage.local key (the saved choice)
  const MIRROR = 'qrushTheme'; // localStorage copy, readable before the first paint

  const valid = (id) => (THEMES.some((t) => t.id === id) ? id : DEFAULT);
  const get = (id) => THEMES.find((t) => t.id === valid(id));
  const doc = typeof document !== 'undefined' ? document.documentElement : null;
  const isOwnPage = !!(doc && doc.hasAttribute('data-qrush-page'));

  let current = DEFAULT;
  const listeners = [];

  async function load() {
    try { return valid((await chrome.storage.local.get(KEY))[KEY]); } catch { return DEFAULT; }
  }

  // Switches this page right away (and tells canvases to redraw).
  function apply(id) {
    id = valid(id);
    if (isOwnPage) {
      doc.setAttribute('data-theme', id);
      doc.removeAttribute('data-theme-pending');
      try { localStorage.setItem(MIRROR, id); } catch { /* storage blocked */ }
    }
    if (id === current) return;
    current = id;
    for (const fn of listeners) { try { fn(id); } catch { /* keep the others going */ } }
  }

  // Saves the choice; other open extension pages follow through storage.onChanged.
  async function save(id) {
    apply(id);
    await chrome.storage.local.set({ [KEY]: valid(id) });
  }

  // The three colours as CSS reads them right now (canvases use these).
  function colors(el = doc) {
    const cs = getComputedStyle(el);
    const read = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    const t = get(current);
    return { base: read('--base', t.base), dither: read('--dither', t.dither), highlight: read('--highlight', t.highlight) };
  }

  // Inline style for an overlay root on a web page, where theme.css isn't loaded.
  const cssVars = (id = current) => {
    const t = get(id);
    return `--base: ${t.base}; --dither: ${t.dither}; --highlight: ${t.highlight};`;
  };

  if (isOwnPage) {
    let mirrored = null;
    try { mirrored = localStorage.getItem(MIRROR); } catch { /* storage blocked */ }
    if (mirrored) apply(mirrored);
    else doc.setAttribute('data-theme-pending', ''); // hidden until the saved theme is known
    load().then(apply);
    setTimeout(() => doc.removeAttribute('data-theme-pending'), 500); // never stay hidden
  } else {
    load().then((id) => { current = id; });
  }
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (changes[KEY] && (area === 'local' || area === undefined)) apply(changes[KEY].newValue);
    });
  } catch { /* no storage events here */ }

  root.QRTheme = {
    THEMES, DEFAULT, load, save, apply, colors, cssVars,
    current: () => current,
    // Returns a function that stops listening.
    onChange: (fn) => {
      listeners.push(fn);
      return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
    },
  };
  if (typeof module === 'object' && module.exports) module.exports = root.QRTheme;
})(typeof self !== 'undefined' ? self : globalThis);
