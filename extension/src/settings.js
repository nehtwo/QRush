// Settings stored in chrome.storage.sync; the custom sound (too big for sync) in chrome.storage.local.
(function (root) {
  const DEFAULTS = {
    autoOpen: true,      // open web links automatically
    pumpCopy: false,     // copy pump.fun contract addresses
    pumpNoOpen: false,   // ...and don't open those links (copy only)
    copyFeedbackDelay: true, // ...pause just enough for the "copied" feedback to show before opening
    contextMenu: true,   // right-click menu on images: copy pump.fun address
    contextMenuOpen: true, // right-click menu on images: open any QR code's link
    snipMode: 'click',   // 'click' a QR code to grab it, or 'drag' a box around it
    soundEnabled: true,  // play a sound when an address is copied
    volume: 0.6,         // 0..1
  };
  const MAX_SOUND_BYTES = 2 * 1024 * 1024;

  root.QRSettings = {
    DEFAULTS,
    MAX_SOUND_BYTES,
    load: () => chrome.storage.sync.get(DEFAULTS),
    save: (patch) => chrome.storage.sync.set(patch),
    // Custom copy sound: { name, dataUrl } or null.
    loadSound: async () => (await chrome.storage.local.get('customSound')).customSound || null,
    saveSound: (sound) => chrome.storage.local.set({ customSound: sound }),
    clearSound: () => chrome.storage.local.remove('customSound'),
  };
})(typeof self !== 'undefined' ? self : this);
