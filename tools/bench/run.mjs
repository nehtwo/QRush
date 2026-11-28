// Runs tools/bench/bench.html in headless Chrome and writes tools/bench/results.{json,md}.
// Usage: npm run bench   (set CHROME_PATH if Chrome isn't in the usual place)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, cpus } from 'node:os';
import { join } from 'node:path';

const PORT = 5195, DEBUG = 9335;
const CHROME = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => existsSync(p));
if (!CHROME) throw new Error('Chrome not found: set CHROME_PATH');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['tools/serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'qrush-bench-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });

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
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result.value;

  await send('Page.navigate', { url: `http://localhost:${PORT}/tools/bench/bench.html` });
  let bench = null;
  for (let i = 0; i < 600 && !bench; i++) { await sleep(500); bench = await evaluate('window.__bench || null'); }
  ws.close();
  if (!bench || bench.error) throw new Error('benchmark failed: ' + (bench && bench.error));

  const cpu = cpus()[0].model.trim();
  const chromeVersion = (bench.userAgent.match(/Chrome\/([\d.]+)/) || [])[1];
  const scenes = [...new Set(bench.results.map((r) => r.scene))];
  const decoders = [...new Set(bench.results.map((r) => r.decoder))];
  const cell = (s, d) => { const r = bench.results.find((x) => x.scene === s && x.decoder === d); return `${r.found}/${r.expected} · ${r.ms.toFixed(1)} ms`; };
  const md = [
    `| Screenshot (1920×1080) | ${decoders.join(' | ')} |`,
    `|---|${decoders.map(() => '---:').join('|')}|`,
    ...scenes.map((s) => `| ${s} | ${decoders.map((d) => cell(s, d)).join(' | ')} |`),
    '',
    `Codes found / codes on screen · median time of ${bench.runs} runs. Chrome ${chromeVersion} (headless), ${cpu}.`,
  ].join('\n');
  writeFileSync('tools/bench/results.json', JSON.stringify({ ...bench, cpu, date: new Date().toISOString().slice(0, 10) }, null, 2) + '\n');
  writeFileSync('tools/bench/results.md', md + '\n');
  console.log(md);
} finally {
  chrome.kill();
  server.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* still locked */ }
}
