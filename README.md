<p align="center">
  <img src="docs/logo.png" width="133" alt="QRush logo">
</p>

<h1 align="center">QRush</h1>

<p align="center"><b>Read any QR code on your screen in milliseconds. Nothing ever leaves your computer.</b></p>

<p align="center">
  <a href="docs/QRush.mp4"><img src="docs/QRush.jpg" width="720" alt="QRush launch video: click to watch (34 seconds, with sound)"></a><br>
  <sub>▶ <a href="docs/QRush.mp4">Watch the launch video</a> (34 s, with sound)</sub>
</p>

QRush is a browser extension that reads QR codes straight off your screen, so you never have to point your phone
at your own monitor again. Press **Alt+Q**, click the code, done. It also turns any link into a QR code with
**Alt+R**. Works in Chrome, Edge, Brave, Opera, Vivaldi and other Chromium browsers.

## ⚡ Built for speed

- **About 0.3 ms to read the code you click.** QRush decodes just the small area around your click, so screen
  size barely matters: 0.3 ms at both 1080p and 1440p.
- **About 7 ms to find every QR code on a full HD screen**, outlining them all at once. QRush decodes with
  [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp) compiled to WebAssembly: native-grade code running inside
  your browser.
- **About 20× faster than the JavaScript QR libraries** many popular QR add-ons are built on, and up to 38× faster
  on dark-mode pages (see the [benchmark](#benchmark) below).
- **Every code at once.** It finds all the codes on the screen in a single pass, not just the first one, and lights
  them up for you to click.
- **No waiting anywhere.** The screenshot is taken first and decoding starts the instant it exists, while the
  overlay is still opening. Decoding runs in the extension's background worker, never slowing the page down.
  The popup opens before the decoder has even loaded.
- **Instant QR codes.** New codes are drawn in about 0.6 ms, so the QR maker redraws on every keystroke.
- **Reads the hard ones too:** tiny codes (about 2 pixels per square), light-on-dark codes, tilted codes and long,
  dense links.

## 🔒 Private by design

QRush never sends anything anywhere. Not your screenshots, not the codes you read, not your settings.

- **Everything happens on your device.** Codes are decoded locally in your browser, not on a server. QRush has no
  servers at all.
- **Screenshots stay in memory.** A screenshot is taken only when you snip, held in memory while the overlay is open,
  then thrown away. It's never saved to disk and never uploaded.
- **No network requests.** All of the code, the decoder and the fonts ship inside the extension. The decoder's
  library would normally download its engine from a CDN; QRush always loads its own bundled copy.
- **No tracking, no analytics, no account, no ads.**
- **No access to your sites until you use it.** QRush asks for no host permissions, so it can't see a single page
  until you press its shortcut, click it, or use its right-click menu there.
- **Your clipboard is only ever written to**, when you copy something. It's never read in the background.
- **Open source**, so you can check every line of this yourself.

The full details are in [PRIVACY.md](PRIVACY.md).

## Features

- **Snip:** press **Alt+Q** and click any QR code on the page. Detected codes are outlined, and each link gets a
  menu: Open link, Copy link, Share or Cancel.
- **Make a QR code from a link:** highlight a link and press **Alt+R**, or right-click it → **Make QR code**. A code
  appears right on the page, ready to copy, save or share. With nothing highlighted, Alt+R makes one for the page
  itself.
- **QR maker** in the popup: a code for the current page, or anything you type, redrawn as you type.
- **Share:** a QRush-branded code or the snip of the original, to copy, save, share, or post to X, WhatsApp,
  Telegram, Facebook, Reddit, LinkedIn or email.
- **Right-click** any QR image → **Open QR code link**.
- **Paste or drop** a QR image into the popup (Ctrl+V).
- **Retro look** with four themes: Monochrome, Blue Screen, Terminal and Radiation. The toolbar icon, the popup
  artwork and even the QR codes you make change with the theme.
- **Sounds:** a 90s-style synth chime when a code is read (or your own sound file).
- **Optional pump.fun helper**, off by default: copies the contract address from `pump.fun/coin/...` codes.

Only http and https links are ever opened. Anything else (plain text, Wi-Fi details, `javascript:` links) is just
shown, with a Copy button.

## Benchmark

QRush's decoder against the open-source QR libraries that popular QR browser add-ons are commonly built on:
[jsQR](https://github.com/cozmo/jsQR), [ZXing-JS](https://github.com/zxing-js/library) and
[Nimiq qr-scanner](https://github.com/nimiq/qr-scanner).

| Screenshot (1920×1080) | **QRush** (ZXing-C++, WebAssembly) | jsQR 1.4.0 | ZXing-JS 0.21.3 | Nimiq qr-scanner 1.4.2 |
|---|---:|---:|---:|---:|
| One code | **1/1 · 7.3 ms** | 1/1 · 138.4 ms | 1/1 · 10.0 ms | 1/1 · 145.6 ms |
| Three codes | **3/3 · 7.7 ms** | 1/3 · 129.7 ms | 0/3 · 11.7 ms | 1/3 · 154.0 ms |
| Small code (~2 px per module) | **1/1 · 7.2 ms** | 1/1 · 149.3 ms | 1/1 · 9.0 ms | 1/1 · 156.6 ms |
| Light on dark (dark-mode page) | **1/1 · 7.9 ms** | 1/1 · 297.5 ms | 0/1 · 9.5 ms | 1/1 · 301.3 ms |
| Tilted 20° | **1/1 · 8.0 ms** | 1/1 · 143.8 ms | 1/1 · 11.2 ms | 1/1 · 149.1 ms |
| Long link (dense code) | **1/1 · 7.4 ms** | 1/1 · 142.8 ms | 1/1 · 11.2 ms | 1/1 · 147.5 ms |

Codes found / codes on screen · median time of 9 runs. Chrome 157 (headless), Intel Core i9-13900K.

**QRush was the fastest in every test and the only decoder to read every code in every test.** jsQR and Nimiq
qr-scanner read one code at a time and took about 20× longer (about 38× on the dark-mode page). ZXing-JS came
closest on speed, but it couldn't read the screen with three codes on it or the light-on-dark code.

How it was measured:

- Each decoder gets the same six simulated screenshots: a web page at 1920×1080 with QR codes on it, saved as JPEG
  at quality 92, exactly like the browser's own tab capture. Times run from raw pixels in to decoded text out.
- Every library runs with its default settings, the way you'd call it out of the box. QRush runs exactly as it does
  in the extension. Nimiq qr-scanner gets a canvas, because that's what its entry point takes; it decodes in a
  web worker.
- This compares the decoding engines, not specific add-ons. How a particular add-on configures its library, and
  what it does around it, varies.
- Taking the screenshot itself isn't included, for any of them. Times depend on your computer, so run it yourself:

```
npm install
npm run bench
```

It runs [tools/bench/bench.html](tools/bench/bench.html) in headless Chrome and writes `tools/bench/results.md`.

## Install

QRush isn't on the Chrome Web Store, so you load it unpacked:

1. Download this repository (**Code → Download ZIP**, then unzip it) or clone it:
   ```
   git clone https://github.com/nehtwo/QRush.git
   ```
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`, and so on).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the `extension` folder.
5. Pin QRush to your toolbar.

Keep the folder where it is afterwards: the browser loads the extension from there. To update, download the new
version into the same folder and click reload on the extensions page. Firefox and Safari aren't supported.

## Usage

| | |
|---|---|
| Snip | **Alt+Q** (or Snip in the popup), then click a code. Detected codes are outlined |
| Link options | The button under a detected link: Open link, Copy link, Share or Cancel. Clicking the outlined code itself opens it straight away |
| Make QR | Highlight a link and press **Alt+R**, or right-click it → Make QR code |
| Create | "Create a QR code" in the popup, for the current page or anything you type |
| Drag mode | "Drag a box instead" in the snip bar, or make it the default in Settings |
| Right-click | Right-click a QR image → Open QR code link / Copy pump.fun contract address |
| Paste | Copy a QR image, open the popup, press Ctrl+V |
| Cancel | Esc |

## Settings

Open them with **Settings** in the popup's title bar.

- **Theme:** Monochrome (default), Blue Screen, Terminal or Radiation, applied everywhere straight away
- **Click or drag** to grab codes (click is the default)
- **Open links automatically** (on by default)
- **Right-click menu** items on or off, including Make QR code
- **Scan sound:** the 90s synth chime, its volume, or your own sound file
- **pump.fun section** (collapsed by default): copy contract addresses (off by default), copy only without opening
  the page, a short pause so you see the "Copied" animation, the right-click copy item, and the cha-ching sound
- **Shortcuts** can be changed on the browser's shortcuts page

## Permissions

`activeTab`, `scripting`, `storage`, `clipboardWrite` and `contextMenus`. No host permissions: QRush can't see a
site until you use it there. What each one is for is in [PRIVACY.md](PRIVACY.md#permissions).

## Notes

- Browser pages like `chrome://` and the Web Store don't allow extensions to run on them. There, Alt+R opens the QR
  maker in the popup instead.
- Auto-detect outlines up to 4 codes at once; other codes can still be clicked.
- Not affiliated with pump.fun. QRush only reads codes and copies or opens what's in them, so check links and
  addresses before trusting them.

## Development

```
npm install
npm test                # unit tests
npm run bench           # decoder benchmark (headless Chrome)
node tools/serve.mjs    # test pages at http://localhost:5178/tools/harness/snip-test.html
npm run make-icons      # regenerate the icons from src/logo.js
npm run package         # build dist/qrush-<version>.zip for the Chrome Web Store
npm run store-shots     # store screenshots (store/listing.md has the rest of the submission)
```

## License

MIT, see [LICENSE](LICENSE). Bundled third-party code (zxing-wasm and the fonts) is listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
