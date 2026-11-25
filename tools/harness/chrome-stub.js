// Stand-in for the chrome.* extension APIs so extension pages and scripts run in a normal tab.
// Records side effects on window.__log: { opened, tabsCreated, copied, menus }.
(function () {
  const log = (window.__log = { opened: [], tabsCreated: [], copied: [], menus: [], sounds: [] });
  const store = { ...(window.__initialSettings || {}) };
  const local = {};
  const listeners = [];

  // Record sounds: 'synth' for the built-in pop, 'custom' for a decoded file.
  const AC = window.AudioContext;
  if (AC) {
    const osc = AC.prototype.createOscillator;
    AC.prototype.createOscillator = function () { log.sounds.push('synth'); return osc.call(this); };
    const buf = AC.prototype.createBufferSource;
    AC.prototype.createBufferSource = function () { log.sounds.push('custom'); return buf.call(this); };
  }

  // Paints the page's <img> elements onto a viewport-sized canvas, like captureVisibleTab would.
  // Same format/quality options as chrome.tabs.captureVisibleTab ({ format: 'jpeg', quality: 92 }).
  window.fakeCapture = function ({ format = 'jpeg', quality = 92 } = {}) {
    const dpr = window.devicePixelRatio || 1;
    const c = document.createElement('canvas');
    c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr);
    const x = c.getContext('2d');
    x.fillStyle = '#f6f6f6'; x.fillRect(0, 0, c.width, c.height);
    for (const img of document.querySelectorAll('img')) {
      const r = img.getBoundingClientRect();
      x.fillStyle = '#fff'; x.fillRect((r.left - 12) * dpr, (r.top - 12) * dpr, (r.width + 24) * dpr, (r.height + 24) * dpr);
      x.drawImage(img, r.left * dpr, r.top * dpr, r.width * dpr, r.height * dpr);
    }
    return format === 'jpeg' ? c.toDataURL('image/jpeg', quality / 100) : c.toDataURL('image/png');
  };

  window.chrome = {
    runtime: {
      sendMessage: async (m) => { if (m.type === 'open-url') log.opened.push(m.url); return { ok: true }; },
      openOptionsPage() { log.tabsCreated.push('options'); },
      getManifest: () => ({ version: 'harness' }),
      getURL: (p) => '/extension/' + p,
    },
    storage: {
      sync: {
        get: async (defaults) => ({ ...defaults, ...store }),
        set: async (patch) => {
          Object.assign(store, patch);
          const changes = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, { newValue: v }]));
          listeners.forEach((l) => l(changes));
        },
      },
      local: {
        get: async (key) => (key in local ? { [key]: local[key] } : {}),
        set: async (patch) => { Object.assign(local, patch); },
        remove: async (key) => { delete local[key]; },
      },
      onChanged: { addListener: (l) => listeners.push(l) },
    },
    commands: {
      getAll: async () => [
        { name: '_execute_action', description: '', shortcut: '' },
        { name: 'start-snip', description: 'Snip a QR code from this tab', shortcut: 'Alt+Shift+Q' },
      ],
    },
    tabs: {
      create: async (o) => { log.tabsCreated.push(o.url); },
      captureVisibleTab: async (_windowId, opts) => window.fakeCapture(opts),
    },
    scripting: {
      // Runs the function right here in the page (script files are already loaded by the harness page).
      executeScript: async ({ func, args = [] }) => (func ? [{ result: await func(...args) }] : []),
    },
    contextMenus: {
      removeAll: async () => { log.menus.length = 0; },
      create: (o) => { log.menus.push(o); },
    },
  };

  if (navigator.clipboard) {
    navigator.clipboard.writeText = async (t) => { log.copied.push(t); };
  }
})();
