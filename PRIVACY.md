# QRush Privacy Policy

_Last updated: 28 November 2026_

QRush is a browser extension that reads QR codes. **It does not collect, sell, share or transmit any personal
data.** It has no analytics, no tracking, no advertising, no user accounts and no servers of its own.

## What QRush handles, and what happens to it

| Data | When | Where it goes |
|---|---|---|
| **Screenshot of the current tab** | Only when you press the QRush shortcut, click **Snip**, or use a QRush right-click item. | Processed in memory on your device, by QRush's own background worker, to find QR codes. Kept in memory only while the snip overlay is open, then discarded. Never saved to disk, never uploaded. |
| **QR code contents** (links, text) | When a code is decoded. | Shown to you, opened in a new tab if it's a web link and you asked for that, or copied to your clipboard if you asked for that. Not stored or logged. |
| **Images you paste or drop into the popup** | Only when you paste or drop one. | Decoded in memory, then discarded. |
| **Highlighted text or a link you turn into a QR code** | Only when you press the Make QR shortcut (Alt+R) or choose **Make QR code** from the right-click menu. With nothing highlighted, the shortcut uses the current page's address. | Turned into a QR code on your device and shown on the page. Not stored or logged. On pages where extensions can't run (such as `chrome://` pages), it's handed to the QRush popup through the browser's in-memory session storage, which is cleared as soon as the popup reads it. |
| **Clipboard** | Only **written** to, when a copy happens (a pump.fun contract address, or when you click Copy). | Your clipboard. QRush never reads your clipboard in the background; the popup only receives an image when you paste one into it yourself. |
| **Settings** (on/off switches, volume, snip mode) | When you change them. | Saved in the browser's extension storage (`chrome.storage.sync`). If you have browser sync turned on, your browser may sync these switches to your other devices through your browser account. They contain no personal information. |
| **Theme** | When you choose one in Settings. | Saved on this device only (`chrome.storage.local`, with a copy in the extension's own page storage so its pages open in the right colours). |
| **Custom sounds** (optional) | Only if you choose a sound file in Settings. | Saved on this device only (`chrome.storage.local`). Never uploaded. Removed when you click "Use built-in sound" or uninstall QRush. |

## Network activity

In normal use QRush makes **no network requests**. All of its code, the QR decoder and the fonts are bundled with
the extension; nothing is downloaded or executed from the internet. (The QR decoder is WebAssembly. Its library would
normally fetch that file from a public CDN; QRush always loads its own bundled copy instead.)

The single exception: if you use a right-click item on an image that QRush can't read from the screen (for example,
an image inside an embedded frame), it re-reads **that same image** from the address the page already loaded it
from. It uses the browser's cached copy when possible, and sends no cookies, no referrer and no information about
you. Opening a QR link (when you ask for it) is an ordinary new tab, just like clicking a link.

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | Temporary access to the current tab, granted only when you click QRush, use its shortcut or its right-click menu. |
| `scripting` | To show the snip overlay, the "copied" feedback and the Make QR panel in that tab, and to read the text you highlighted when you press the Make QR shortcut. |
| `storage` | To remember your settings, theme and optional custom sounds. |
| `clipboardWrite` | To copy an address or link when you ask it to. |
| `contextMenus` | To add QRush's right-click menu items (Open QR code link, Make QR code, and the optional pump.fun item). |

QRush does **not** request access to all websites, your browsing history, bookmarks, downloads, cookies, passwords
or any other data.

## Children

QRush does not knowingly collect any information from anyone, including children.

## Removing your data

Uninstalling QRush from your browser's extensions page deletes its settings, theme and custom sounds.

## Changes

If this policy changes, the update will be published in this repository with a new date above.

## Contact

Questions or concerns? Open an issue on the project's GitHub repository.
