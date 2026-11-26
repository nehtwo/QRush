// What happens after a QR is decoded. Shared by the popup and the snip overlay.
(function (root) {
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback for pages where the async clipboard API is blocked.
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.documentElement.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { /* ignore */ }
      ta.remove();
      return ok;
    }
  }

  function openUrl(url) {
    return chrome.runtime.sendMessage({ type: 'open-url', url });
  }

  // True when a pump.fun link should only be copied, never opened.
  function pumpCopyOnly(text, settings) {
    return !!(settings.pumpCopy && settings.pumpNoOpen && QRCore.extractPumpAddress(text));
  }

  // True when handle() will open the link with these settings.
  function willOpen(text, settings) {
    return QRCore.classify(text).kind === 'web' && !!settings.autoOpen && !pumpCopyOnly(text, settings);
  }

  // After a copy, waits `ms` before the link opens so the "Copied" feedback can show, unless
  // the user turned that pause off (copyFeedbackDelay: false) or no link is going to open.
  function pauseBeforeOpen(text, settings, ms) {
    if (!willOpen(text, settings) || settings.copyFeedbackDelay === false) return Promise.resolve();
    return new Promise((r) => setTimeout(r, ms));
  }

  // Runs the configured actions for a decoded QR.
  // onCopied(address): awaited after a successful address copy, before any link opens
  // (gives the copy sound/animation a moment to be seen).
  // Returns { kind, text, url?, pumpAddress?, copied, opened }.
  async function handle(text, settings, { onCopied } = {}) {
    const info = QRCore.classify(text);
    const result = { ...info, copied: false, opened: false };
    if (settings.pumpCopy) {
      const ca = QRCore.extractPumpAddress(text);
      if (ca) {
        result.pumpAddress = ca;
        result.copied = await copyText(ca);
        if (result.copied && onCopied) await onCopied(ca);
      }
    }
    if (willOpen(text, settings)) {
      await openUrl(info.url);
      result.opened = true;
    }
    return result;
  }

  root.QRActions = { copyText, openUrl, handle, pumpCopyOnly, willOpen, pauseBeforeOpen };
})(typeof self !== 'undefined' ? self : this);
