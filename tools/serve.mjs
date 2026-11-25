// Tiny static server for the browser harness: serves the project root on port 5178.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };

createServer(async (req, res) => {
  // Dev-only: tools/harness/render-icons.html posts rendered PNGs here.
  if (req.method === 'POST' && req.url.startsWith('/save-icon')) {
    const size = Number(new URL(req.url, 'http://x').searchParams.get('size'));
    if (![16, 32, 48, 128].includes(size)) { res.writeHead(400); return res.end(); }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    await writeFile(join(root, 'extension', 'icons', `${size}.png`), Buffer.concat(chunks));
    res.writeHead(200); return res.end('ok');
  }
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/harness/')) p = '/tools' + p;
  const file = normalize(join(root, p));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  try {
    let body = await readFile(file);
    // ?stub on an extension page: load the chrome.* stand-in before anything else.
    if (extname(file) === '.html' && new URL(req.url, 'http://x').searchParams.has('stub')) {
      body = body.toString().replace('<head>', '<head><script src="/tools/harness/chrome-stub.js"></script>');
    }
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(Number(process.env.PORT) || 5178, function () { console.log(`serving on http://localhost:${this.address().port}`); });
