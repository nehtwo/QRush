# Chrome Web Store submission: QRush 1.7.0

Everything to paste into the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), field by field.
Rebuild the files with `npm run package` (zip), `npm run store-shots` (screenshots) and
`node tools/make-repo-art.mjs` (promo tile and store icon).

## Files to upload

| Field | File |
|---|---|
| Package | `dist/qrush-1.7.0.zip` |
| Store icon (128×128) | `store/icon-128.png` |
| Screenshots (1280×800) | `store/screenshots/1-snip.png` to `5-settings.png`, in that order |
| Small promo tile (440×280, optional) | `store/promo-small-440x280.png` |

## Store listing tab

**Summary** (from the manifest, 120 of 132 characters):

```
Read any QR code on your screen in milliseconds, or turn a link into one. 100% local: nothing ever leaves your computer.
```

**Description:**

```
Stop pointing your phone at your own screen. Press Alt+Q, click any QR code on the page, and QRush reads it instantly.

⚡ BUILT FOR SPEED
• About 0.3 ms to read the code you click.
• About 7 ms to find every QR code on a full HD screen, and outline them all at once.
• About 20× faster than the JavaScript QR libraries many QR extensions are built on, in our open benchmark (github.com/nehtwo/QRush).
• Reads tiny codes, light-on-dark codes, tilted codes and long, dense links.

🔒 PRIVATE BY DESIGN
• Everything happens on your device. Codes are decoded in your browser, never on a server.
• Screenshots are taken only when you snip, kept in memory, and thrown away when you're done. Never saved, never uploaded.
• No network requests, no tracking, no analytics, no account, no ads.
• No access to any website until you use QRush there.
• Open source: every line is on GitHub.

WHAT IT DOES
• Snip: press Alt+Q (or click Snip) and click a QR code. Links open, copy or share from a small menu.
• Make QR codes: highlight a link and press Alt+R, or right-click it and choose "Make QR code". Or type anything into the QR maker in the popup.
• Share a code: copy or save it as an image, or post the link to X, WhatsApp, Telegram, Facebook, Reddit, LinkedIn or email.
• Right-click any QR image and choose "Open QR code link".
• Paste or drop a QR image into the popup.
• Four retro themes: Monochrome, Blue Screen, Terminal and Radiation. The icon, the artwork and even the QR codes you make follow your theme.
• A 90s-style synth chime when a code is read (or your own sound).
• Optional pump.fun helper, off by default: copies the contract address from pump.fun coin codes. Not affiliated with pump.fun.

Only http and https links are ever opened. Anything else in a code (text, Wi-Fi details, script links) is just shown, with a Copy button.

Shortcuts can be changed at chrome://extensions/shortcuts.
```

**Category:** Productivity → Tools (or "Workflow & Planning" if Tools isn't offered)

**Language:** English

**Homepage URL:** `https://github.com/nehtwo/QRush`

**Support URL:** `https://github.com/nehtwo/QRush/issues`

## Privacy tab

**Single purpose:**

```
QRush reads QR codes that are visible on the user's screen and turns links into QR codes, all on the user's device.
```

**Permission justifications:**

| Permission | Justification |
|---|---|
| `activeTab` | Gives temporary access to the current tab only when the user presses a QRush shortcut, clicks the toolbar button or uses a QRush right-click item, so QRush can take a screenshot of the visible tab to find QR codes, and show its overlay there. |
| `scripting` | Shows QRush's snip overlay, "copied" feedback and QR code panel in the tab the user invoked it on, and reads the text the user highlighted when they press the Make QR shortcut. |
| `storage` | Saves the user's settings (theme, sounds, snip mode, on/off switches) and an optional custom sound file chosen by the user. Stored by the browser; never sent anywhere. |
| `clipboardWrite` | Copies a link, QR image or contract address to the clipboard when the user asks for it. The clipboard is never read. |
| `contextMenus` | Adds QRush's right-click items: "Open QR code link" on images, "Make QR code" on links and highlighted text, and an optional pump.fun copy item. |

**Host permissions:** none requested.

**Are you using remote code?** No, I am not using remote code. (Everything, including the WebAssembly QR
decoder, is bundled in the package.)

**Data usage:** tick **none** of the data types. QRush does not collect or transmit any user data. Then tick all
three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** `https://github.com/nehtwo/QRush/blob/main/PRIVACY.md`

## Distribution tab

- **Visibility:** Public (or Unlisted first, to try the store version yourself before anyone can find it)
- **Regions:** all regions
- **Pricing:** free

## Test instructions (optional field for reviewers)

```
No account or setup needed. Open any page with a QR code (for example an image search for "QR code"), press Alt+Q
(or click the QRush toolbar button, then "Snip QR from this page") and click a code. To make a code, highlight a
link on any page and press Alt+R, or right-click it and choose "Make QR code".
```
