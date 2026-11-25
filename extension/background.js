importScripts('lib/jsQR.js', 'src/qr-core.js', 'src/settings.js', 'src/inject.js', 'src/context-menu.js');

// Screenshots are JPEG: much faster to encode, transfer and decode than PNG, and at
// this quality QR codes still decode reliably (checked against the test fixtures).
const CAPTURE = { format: 'jpeg', quality: 92 };

// Right-click menu: create/remove it to match the setting.
chrome.runtime.onInstalled.addListener(() => QRContextMenu.sync());
chrome.runtime.onStartup.addListener(() => QRContextMenu.sync());
chrome.storage.onChanged.addListener((changes) => {
  if (changes.contextMenu || changes.contextMenuOpen) QRContextMenu.sync();
});
chrome.contextMenus.onClicked.addListener((info, tab) => QRContextMenu.onClicked(info, tab));

// Capture first (nothing may be drawn on the page before it), while scripts are
// injected and settings loaded in parallel. onCaptured fires as soon as the
// screenshot exists, so the popup can close without waiting for the overlay.
async function startSnip(tab, onCaptured = () => {}) {
  if (!tab || tab.id == null) throw new Error('No active tab.');
  const target = { tabId: tab.id };
  const injected = QRInject.ensure(target, 'snip').then(() => true, () => false);
  const settings = QRSettings.load();
  let dataUrl;
  try {
    dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, CAPTURE);
  } catch {
    throw new Error("Chrome doesn't allow capturing this page (e.g. chrome:// pages or the Web Store). Try a normal website.");
  }
  onCaptured();
  if (!(await injected)) throw new Error("The snipping tool can't run on this page. Try a normal website.");
  await chrome.scripting.executeScript({
    target,
    func: (url, s) => window.__qrSnapStart(url, s),
    args: [dataUrl, await settings],
  });
}

function flashErrorBadge() {
  chrome.action.setBadgeText({ text: '!' });
  chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 3000);
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'start-snip') startSnip(tab).catch(flashErrorBadge);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'start-snip') {
    let answered = false;
    const answer = (r) => { if (!answered) { answered = true; sendResponse(r); } };
    chrome.tabs.query({ active: true, currentWindow: true })
      .then(([tab]) => startSnip(tab, () => answer({ ok: true })))
      .catch((e) => { if (answered) flashErrorBadge(); else answer({ ok: false, error: e.message }); });
    return true;
  }
  if (msg.type === 'open-url') {
    const url = String(msg.url || '');
    if (!/^https?:\/\//i.test(url)) { sendResponse({ ok: false }); return; }
    const opts = { url };
    if (sender.tab) opts.index = sender.tab.index + 1;
    chrome.tabs.create(opts).then(() => sendResponse({ ok: true }));
    return true;
  }
});
