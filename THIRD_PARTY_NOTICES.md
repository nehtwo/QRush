# Third-party notices

QROINK's own code and artwork are MIT-licensed (see [LICENSE](LICENSE)). The extension also bundles the following
third-party components, each under its own licence. Their licence texts ship alongside them in the `extension`
folder.

## jsQR 1.4.0

- **Used for:** decoding QR codes.
- **File:** `extension/lib/jsQR.js` (unmodified distribution build)
- **Authors:** Cosmo Wolfe, Jefff Nelson and contributors
- **Source:** https://github.com/cozmo/jsQR
- **Licence:** Apache License 2.0. Full text: `extension/lib/jsQR-LICENSE.txt`

## Inter (variable, Latin subset)

- **Used for:** the interface font.
- **File:** `extension/fonts/inter.woff2` (from the `@fontsource-variable/inter` 5.2.8 package, unmodified)
- **Author:** Rasmus Andersson and The Inter Project Authors
- **Source:** https://github.com/rsms/inter
- **Licence:** SIL Open Font License 1.1. Full text: `extension/fonts/Inter-LICENSE.txt`

The font file is used as-is; inside the extension it is registered under the CSS family name "QROINK Sans" so it
doesn't affect the fonts of the web pages you visit.

## Development-only tools (not shipped in the extension)

Used only by the tests and dev scripts, installed with `npm install`:

| Package | Licence |
|---|---|
| [qrcode](https://github.com/soldair/node-qrcode) | MIT |
| [pngjs](https://github.com/pngjs/pngjs) | MIT |
| [@fontsource-variable/inter](https://github.com/fontsource/font-files) | OFL-1.1 |
| [jsqr](https://github.com/cozmo/jsQR) | Apache-2.0 |

## Trademarks

"pump.fun", "Chrome", "Edge", "Brave", "Opera" and "Vivaldi" are trademarks of their respective owners. They are
mentioned only to describe what QROINK works with; QROINK is not affiliated with or endorsed by any of them.
