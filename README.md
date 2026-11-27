<p align="center">
  <img src="extension/icons/logo.svg" width="96" alt="QRush logo">
</p>

# QRush

Browser extension that reads QR codes straight off your screen, so you don't need to pull out your phone.
Works in Chrome, Edge, Brave, Opera, Vivaldi and other Chromium browsers.

## Features

- Press **Alt+Shift+Q** and click any QR code on the page
- Right-click a QR image → **Open QR code link**
- Paste a QR image into the popup (Ctrl+V), or drop/choose a file
- Optional pump.fun helper: copies the contract address from `pump.fun/coin/...` codes
- Everything runs locally, no tracking or analytics

QR decoding uses [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp) compiled to WebAssembly, so it's quick and
picks up small or inverted codes too.

## Install

It isn't on the Chrome Web Store, so you load it unpacked:

1. Download the repo (Code → Download ZIP, then unzip) or clone it:
   ```
   git clone https://github.com/nehtwo/QRush.git
   ```
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`, etc.)
3. Turn on **Developer mode**
4. Click **Load unpacked** and select the `extension` folder
5. Pin QRush to your toolbar

Don't delete or move the folder afterwards, the browser loads the extension from there.

To update, pull/download the new version into the same folder and hit reload on the extensions page.

Firefox and Safari aren't supported.

## Usage

| | |
|---|---|
| Snip | Alt+Shift+Q (or the Snip button in the popup), then click a code. Detected codes get outlined. |
| Link options | The button under a detected link has Open link, Copy link, Share and Cancel. Clicking the outlined code itself still opens it straight away |
| Share | Pick the QRush version (a fresh code with the logo) or the snip of the original, then copy, save or share it, or post the link to X, WhatsApp, Telegram, Facebook, Reddit, LinkedIn or email |
| Create | "Create a QR code" in the popup makes a code for the current page, or anything you type, as you type |
| Drag mode | Use "Drag a box instead" in the snip bar, or set it as default in settings |
| Right-click | Right-click a QR image → QRush → Open QR code link / Copy pump.fun contract address |
| Paste | Copy a QR image, open the popup, Ctrl+V |
| Cancel | Esc |

Only http/https links get opened. Anything else (text, Wi-Fi details, `javascript:` links) is just shown with a
Copy button.

## Settings

Open them with the gear icon in the popup.

- **Click or drag** to grab codes (click is default)
- **Open links automatically** (on by default)
- **Right-click menu** items on/off
- **Scan sound**: a short chime whenever a code is read, with volume and your own sound file option
- **pump.fun section** (collapsed by default):
  - copy contract addresses (off by default)
  - copy only, don't open the page
  - short pause before opening so you see the "Copied" animation (can be turned off)
  - right-click copy item
  - cha-ching sound when an address is copied, volume, or your own sound file (under 2 MB)
- **Shortcuts** can be changed on the browser's shortcuts page

## Privacy

Nothing is collected or sent anywhere. Screenshots are only taken when you use it, stay in memory and are thrown
away when the snip closes. The clipboard is only written to, never read in the background. Settings are stored in
the browser's extension storage.

Permissions: `activeTab`, `scripting`, `storage`, `clipboardWrite`, `contextMenus`. No host permissions, so it
can't see a site until you use it there.

More detail in [PRIVACY.md](PRIVACY.md).

## Notes

- Can't run on browser pages like `chrome://` or the Web Store
- Auto-detect outlines up to 4 codes at once, other codes can still be clicked
- Not affiliated with pump.fun. It only reads codes and copies/opens what's in them, so check links and addresses
  before trusting them

## Development

```
npm install
npm test
node tools/serve.mjs   # test pages at http://localhost:5178/tools/harness/snip-test.html
```

## License

MIT, see [LICENSE](LICENSE). Bundled third-party code (zxing-wasm, Inter font) is listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
