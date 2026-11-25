# Third-party notices

QROINK's own code and artwork are MIT-licensed (see [LICENSE](LICENSE)). The extension also bundles the following
third-party components, each under its own licence. Their licence texts ship alongside them in the `extension`
folder.

## zxing-wasm 3.1.8 (reader build), containing ZXing-C++

- **Used for:** decoding QR codes.
- **Files:** `extension/lib/zxing-reader.js` and `extension/lib/zxing_reader.wasm` (unmodified distribution build,
  from the package's `dist/iife/reader/index.js` and `dist/reader/zxing_reader.wasm`)
- **Authors:** Ze-Zheng Wu (zxing-wasm); the ZXing-C++ contributors (ZXing-C++)
- **Sources:** https://github.com/Sec-ant/zxing-wasm and https://github.com/zxing-cpp/zxing-cpp
- **Licences:** MIT (zxing-wasm's JavaScript) and Apache License 2.0 (ZXing-C++ and zxing-wasm's C++ glue, compiled
  into the `.wasm` file). Full texts: `extension/lib/zxing-LICENSE.txt`
- **Also compiled into the `.wasm`:** [stb_image](https://github.com/nothings/stb) (public domain, or MIT, at the
  user's choice), used by the library to read image files; and the [Emscripten](https://emscripten.org) runtime and
  system libraries (MIT; libc++ under Apache-2.0 with LLVM exception). QROINK doesn't modify any of them.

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
| [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (source of the bundled decoder files) | MIT / Apache-2.0 |

## Trademarks

"pump.fun", "Chrome", "Edge", "Brave", "Opera" and "Vivaldi" are trademarks of their respective owners. They are
mentioned only to describe what QROINK works with; QROINK is not affiliated with or endorsed by any of them.
