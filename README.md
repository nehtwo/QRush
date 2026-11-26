<p align="center">
  <img src="extension/icons/logo.svg" width="112" alt="QRush logo: a QR code rushing forward with mint and coral swooshes">
</p>

<h1 align="center">QRush</h1>

<p align="center">
  <b>Grab the link from any QR code on your screen, instantly. No phone needed.</b><br>
  A fast, private browser extension for Chrome, Edge, Brave, Opera, Vivaldi and other Chromium browsers.
</p>

---

## What it does

See a QR code on a web page, in a tweet, in a video, or in a photo? QRush reads it right there in your browser.

- **Click it.** Press the shortcut (<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Q</kbd>), then click any QR code on the page. Done.
- **Right-click it.** Right-click a QR image → **Open QR code link**.
- **Paste it.** Copied a QR image? Open QRush and press <kbd>Ctrl</kbd>+<kbd>V</kbd>.
- **pump.fun tools (optional).** For `pump.fun/coin/…` codes, QRush can copy the contract address to your
  clipboard, with a short sound and a small "Copied to Clipboard" burst so you know it worked.

## ⚡ Built for speed

QRush was optimised end to end so that grabbing a QR code feels instant, with no slowdown to the pages you browse.

| | |
|---|---|
| **~1–2 ms** | to decode the QR code you click, on a 2560×1440 screen |
| **~50 ms** | from screenshot to every QR code on a 2560×1440 screen found, at full resolution (~13 ms of it is the scan itself) |
| **~150 ms** | from your click to the link opening (just enough for the "copied" feedback to show) |
| **0 ms** | spent on pages until you use it: no background scripts run on websites |
| **0 network requests** | for normal use: everything happens on your device |
| **~75 KB** | of QRush's own code. No frameworks, no build step, no trackers |

How it stays fast:

- **A native-speed QR reader.** QRush uses [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp) compiled to
  WebAssembly. In a benchmark against the pure-JavaScript reader it replaced (jsQR), it was **about 40× faster at
  finding every code on a screen** (3 ms instead of 127 ms on downscaled 2560×1440 screenshots), found **52 codes
  where jsQR found 22**, and never missed a code jsQR read. It also reads light-on-dark codes on dark-mode pages
  and codes sitting a few pixels from each other, which jsQR often missed.
- **Off the page's main thread.** All decoding runs in QRush's background worker, never on the web page, so the
  page can't stutter while QRush scans it.
- **Scanning starts before the overlay is even up.** The worker begins looking for codes the moment the screenshot
  is taken, while the overlay is still opening.
- **Click-to-decode.** Instead of making you draw a box, QRush decodes the area right under your cursor, starting
  small (fastest) and widening only if needed.
- **Fast screenshots.** The tab is captured as a high-quality JPEG rather than PNG. On a photo-heavy 1080p page
  that's **17 ms instead of 66 ms** to encode and **1 MB instead of 4.5 MB** to pass around, and QR codes still
  decode reliably.
- **Native decoding.** Screenshot data is unpacked with the browser's built-in base64 decoder where available
  (**2 ms instead of 12 ms**).
- **Inject once, and inject little.** The overlay's scripts are added to a tab once per extension version, and the
  QR reader itself is never injected into pages at all.
- **Instant popup.** The popup draws first and loads the QR reader right after, in the background.
- **Work in parallel.** Capturing the screen, preparing the page, loading settings and starting the QR reader all
  happen at the same time.
- **Feedback without lag.** Your copy sound is loaded and decoded ahead of time, so it plays the instant something
  is copied.
- **Lean styling.** Plain CSS with no blur effects, and animations that only use `transform` and `opacity` (the
  cheapest kind for the browser). The Inter font is bundled (48 KB), so nothing is downloaded.

*Timings were measured on test pages and synthetic screens during development, and will vary with your hardware and
the page.*

## Installation

QRush is installed as an "unpacked" extension straight from this repository. It takes about a minute.

### 1. Get the files

Either:

- Click the green **Code** button on this page → **Download ZIP**, then unzip it somewhere permanent (for example
  `Documents\QRush`), **or**
- Clone it:

  ```bash
  git clone https://github.com/nehtwo/QRush.git
  ```

> ⚠️ Keep the folder where it is after installing. The browser loads QRush from that folder, so deleting or moving
> it removes the extension.

### 2. Load it in your browser

You'll select the **`extension`** folder inside the download (the one that contains `manifest.json`), not the
top-level folder.

<details open>
<summary><b>Google Chrome</b></summary>

1. Go to `chrome://extensions`.
2. Turn on **Developer mode** (top-right switch).
3. Click **Load unpacked** and choose the `extension` folder.
4. Click the puzzle-piece icon in the toolbar and pin **QRush**.
</details>

<details>
<summary><b>Microsoft Edge</b></summary>

1. Go to `edge://extensions`.
2. Turn on **Developer mode** (left sidebar or bottom-left switch).
3. Click **Load unpacked** and choose the `extension` folder.
4. Click the puzzle-piece icon in the toolbar and click the eye icon next to **QRush** to show it.
</details>

<details>
<summary><b>Brave</b></summary>

1. Go to `brave://extensions`.
2. Turn on **Developer mode** (top-right switch).
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin **QRush** from the puzzle-piece menu.
</details>

<details>
<summary><b>Opera / Opera GX</b></summary>

1. Go to `opera://extensions`.
2. Turn on **Developer mode** (top-right switch).
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin **QRush** from the cube (extensions) icon in the toolbar.
</details>

<details>
<summary><b>Vivaldi</b></summary>

1. Go to `vivaldi://extensions`.
2. Turn on **Developer mode** (top-right switch).
3. Click **Load unpacked** and choose the `extension` folder.
</details>

<details>
<summary><b>Other Chromium-based browsers</b> (Arc, Chromium, Yandex, …)</summary>

Open the browser's extensions page (usually `chrome://extensions`), enable **Developer mode**, click
**Load unpacked** and choose the `extension` folder.
</details>

**Not supported:** Firefox and Safari. QRush is a Chrome-style (Manifest V3) extension and hasn't been ported or
tested there.

> When you load an unpacked extension, some browsers show a "developer mode extensions" notice on start-up. That's
> normal for anything installed this way; you can dismiss it.

### 3. Updating

Download or `git pull` the new version into the same folder, then click the **reload ↻** icon on QRush's card on
the extensions page. Refresh any tabs you had open.

## How to use

| Action | How |
|---|---|
| **Grab a QR from the page** | Press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Q</kbd> (or click the icon → **Snip QR from this page**), then click the QR code. Codes QRush spots are outlined in mint; you can click them, or any code even before it lights up. |
| **Draw a box instead** | Click **Drag a box instead** in the snip bar, or make it the default in Settings. |
| **Right-click** | Right-click a QR image → **QRush** → **Open QR code link** or **Copy pump.fun contract address from QR**. |
| **Paste** | Copy a QR image, click the QRush icon, press <kbd>Ctrl</kbd>+<kbd>V</kbd> (or drop / choose an image file). |
| **Cancel** | <kbd>Esc</kbd> |

Only normal web links (`http`/`https`) are ever opened. Anything else (plain text, Wi-Fi details, `javascript:`
links) is shown to you instead, with a Copy button.

## Settings

Open them from the ⚙ in the popup. Everything to do with pump.fun (copying addresses, its right-click item and the
copy sound) is grouped in the collapsible **pump.fun** section.

| Setting | Default | What it does |
|---|---|---|
| Grabbing a QR from the page | **Click a QR code** | Or **Drag a box around it** (manual snipping). |
| Open web links automatically | On | When off, QRush shows the link first and you click **Open**. |
| Right-click: Open QR code link | On | Adds **Open QR code link** to the image right-click menu. |
| pump.fun → Copy pump.fun contract addresses | Off | For `https://pump.fun/coin/<address>` codes whose address ends in `pump`, copies the address. |
| pump.fun → Copy only (don't open) | Off | Copy the address without opening the page. |
| pump.fun → Pause briefly before opening | On | Waits just enough (~0.15 s) for the "Copied" feedback to show before the page opens. Turn off to open it straight away. |
| pump.fun → Right-click: Copy pump.fun contract address | On | Adds the pump.fun copy item to the image right-click menu. |
| pump.fun → Copy sound | On, 60% | Plays a short sound when an address is copied. Choose your own sound (MP3/WAV/OGG, under 2 MB). |
| Keyboard shortcuts | <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Q</kbd> | **Change shortcuts…** opens the browser's shortcut page. You can also add a shortcut that opens the popup. |

## Privacy

**QRush does not collect, store or send any personal data.** There are no analytics, no tracking, no accounts, no
ads and no remote servers. Everything happens locally in your browser.

- Screenshots are taken **only when you use QRush**, are processed in memory, and are discarded when the snip
  closes. They are never saved or uploaded.
- The clipboard is only **written** to when a copy happens. QRush never reads your clipboard in the background;
  the popup only sees an image when you paste one into it.
- Settings (a few on/off switches, volume and snip mode) are saved with your browser's extension storage. If browser
  sync is on, your browser may sync those switches between your devices. Your custom sound (if any) stays on this
  device.
- No code is downloaded from the internet; everything QRush runs ships in this repository. The QR reader is
  WebAssembly, which Chrome only lets an extension run if its manifest says so (`'wasm-unsafe-eval'`). That setting
  covers QRush's own extension pages, and MV3 extensions can only load code from their own files, so it can't be
  used to run anything from a website.
- One edge case: if a right-clicked image can't be read from the screen (for example, it's inside an embedded
  frame), QRush re-reads that same image from its address, using the browser's cached copy where possible, with no
  cookies and no referrer. Nothing about you is sent.

Full details: **[PRIVACY.md](PRIVACY.md)**.

### Permissions, and why

| Permission | Why QRush needs it |
|---|---|
| `activeTab` | Lets QRush see the current tab **only after you click it, use its shortcut, or use its right-click menu**. No access to any site otherwise. |
| `scripting` | To show the snip overlay and the "copied" feedback in that tab when you use QRush. |
| `storage` | To remember your settings and your custom sound. |
| `clipboardWrite` | To copy a contract address or link when you ask it to. |
| `contextMenus` | To add the right-click menu items. |

QRush requests **no** host permissions (no "read and change all your data on all websites"), no history,
bookmarks, downloads or cookie access.

## Limitations

- Snipping sees what's visible in the current tab only, not other apps or the desktop.
- Browsers block extensions on their own pages (`chrome://…`, settings) and on the extension stores.
- Auto-detection outlines up to 4 codes at a time; any other code can still be clicked or boxed.
- The right-click menu works on images (`<img>`). Codes drawn another way (canvas, CSS background) can be grabbed
  with the snip tool.

## Disclaimers

- QRush is an independent project. It is **not affiliated with, endorsed by, or sponsored by pump.fun**, Google,
  Microsoft, Brave, Opera or Vivaldi. Product names are used only to describe compatibility.
- QRush only reads QR codes and copies or opens what they contain. It does not trade, sign transactions, connect
  to wallets, or give financial advice.
- **QR codes can point anywhere, including scams.** Always check a link or contract address before you trust it.
  QRush never opens anything other than ordinary web links, but it can't tell you whether a site or token is safe.
- Provided "as is", without warranty. See [LICENSE](LICENSE).

## Development

```text
extension/           ← the extension (this is the folder you load in the browser)
  manifest.json
  background.js      service worker: screenshots, all QR decoding for snips, right-click menu, opening links
  popup.*            toolbar popup (paste + Snip button)
  options.*          settings page
  theme.css          shared look: light neumorphism, mint and coral
  src/               shared code: QR logic, decoder wrapper, overlay, feedback, settings
  lib/zxing-*        QR decoder: zxing-wasm reader build (MIT + Apache-2.0)
  fonts/inter.woff2  UI font (SIL OFL 1.1)
  icons/             logo source (SVG) and PNG icons
tests/               unit tests (Node's built-in test runner)
tools/               dev server, browser test pages, icon renderer
```

```bash
npm install          # dev-only tools for tests (not needed to use the extension)
npm test             # run the unit tests
node tools/serve.mjs # browser test pages at http://localhost:5178/tools/harness/snip-test.html
```

To regenerate the PNG icons from the SVGs, run the dev server and call `renderAll()` on
`http://localhost:5178/tools/harness/render-icons.html`.

## Credits & licences

- QRush is released under the **[MIT License](LICENSE)**.
- [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp) (Apache License 2.0), compiled to WebAssembly by
  [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), decodes the QR codes.
- [Inter](https://github.com/rsms/inter) by Rasmus Andersson (SIL Open Font License 1.1) is the UI font.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for details.
