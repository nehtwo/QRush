// Settings stored in chrome.storage.sync; custom sounds (too big for sync) in chrome.storage.local.
(function (root) {
  const DEFAULTS = {
    autoOpen: true,      // open web links automatically
    pumpCopy: false,     // copy pump.fun contract addresses
    pumpNoOpen: false,   // ...and don't open those links (copy only)
    copyFeedbackDelay: true, // ...pause just enough for the "copied" feedback to show before opening
    contextMenu: true,   // right-click menu on images: copy pump.fun address
    contextMenuOpen: true, // right-click menu on images: open any QR code's link
    contextMenuMake: true, // right-click menu on highlighted text and links: make a QR code
    snipMode: 'click',   // 'click' a QR code to grab it, or 'drag' a box around it
    soundEnabled: true,  // play a sound when an address is copied
    volume: 0.6,         // 0..1
    scanSoundEnabled: true, // play a sound when any QR code is read
    scanVolume: 0.5,     // 0..1
  };
  const MAX_SOUND_BYTES = 2 * 1024 * 1024;
  const SOUND_KEYS = { copy: 'customSound', scan: 'customScanSound' };

  root.QRSettings = {
    DEFAULTS,
    MAX_SOUND_BYTES,
    load: () => chrome.storage.sync.get(DEFAULTS),
    save: (patch) => chrome.storage.sync.set(patch),
    // Custom sounds: { name, dataUrl } or null. kind: 'copy' (pump.fun copy) or 'scan' (any code read).
    loadSound: async (kind = 'copy') => (await chrome.storage.local.get(SOUND_KEYS[kind]))[SOUND_KEYS[kind]] || null,
    saveSound: (sound, kind = 'copy') => chrome.storage.local.set({ [SOUND_KEYS[kind]]: sound }),
    clearSound: (kind = 'copy') => chrome.storage.local.remove(SOUND_KEYS[kind]),
  };
})(typeof self !== 'undefined' ? self : this);
