// Writes QR PNG fixtures used by the browser harness pages.
import QRCode from 'qrcode';
import { fileURLToPath } from 'node:url';
const dir = new URL('./', import.meta.url);
const CA = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYm' + 'pump';
await QRCode.toFile(fileURLToPath(new URL('q-pump.png', dir)), `https://pump.fun/coin/${CA}?ref=test`, { scale: 6 });
await QRCode.toFile(fileURLToPath(new URL('q-web.png', dir)), 'https://example.com/second', { scale: 4 });
await QRCode.toFile(fileURLToPath(new URL('q-js.png', dir)), 'javascript:alert(1)', { scale: 6 });
console.log('fixtures written');

