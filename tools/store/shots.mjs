// Chrome Web Store screenshots (1280x800), taken from the real extension pages in headless
// Chrome. Writes store/screenshots/*.png. Run: npm run store-shots (CHROME_PATH if needed).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 5196, DEBUG = 9336;
const CHROME = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => existsSync(p));
if (!CHROME) throw new Error('Chrome not found: set CHROME_PATH');

const frame = (o) => '/tools/store/frame.html?' + new URLSearchParams(o);
const SHOTS = [
  { name: '1-snip', url: '/tools/store/demo.html?mode=snip&theme=bluescreen' },
  { name: '2-popup', url: frame({ theme: 'mono', state: 'home', title: 'Press Alt+Q. Click the code. Done.',
    sub: 'QRush finds every QR code on your screen in about 7 ms, right on your computer. Nothing is ever uploaded.' }) },
  { name: '3-make-qr', url: '/tools/store/demo.html?mode=make&theme=terminal' },
  { name: '4-qr-maker', url: frame({ theme: 'radiation', state: 'maker', title: 'Make your own QR codes.',
    sub: 'Highlight a link and press Alt+R, or type anything. Copy, save or share it in one click.' }) },
  { name: '5-settings', url: '/extension/options.html?stub', setup: "QRTheme.save('bluescreen').then(() => new Promise((r) => setTimeout(r, 400))).then(() => { window.__ready = true; })" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['tools/serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'qrush-shots-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try { target = (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).find((t) => t.type === 'page'); } catch { /* starting */ }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result?.value;

  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); // still frames
  mkdirSync('store/screenshots', { recursive: true });
  for (const shot of SHOTS) {
    await send('Page.navigate', { url: `http://localhost:${PORT}${shot.url}` });
    await sleep(800);
    if (shot.setup) await evaluate(shot.setup);
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) { await sleep(250); ready = await evaluate('!!window.__ready'); }
    if (!ready) throw new Error(`${shot.name} never got ready`);
    const { result } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1280, height: 800, scale: 1 } });
    writeFileSync(`store/screenshots/${shot.name}.png`, Buffer.from(result.data, 'base64'));
    console.log(`store/screenshots/${shot.name}.png`);
  }
  ws.close();
} finally {
  chrome.kill();
  server.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* still locked */ }
}
