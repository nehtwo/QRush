// Builds dist/qrush-<version>.zip for the Chrome Web Store: the extension folder's contents,
// with manifest.json at the top level, minus files the extension doesn't use.
// Run: npm run package
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { join, relative, sep } from 'node:path';

const SRC = 'extension';
// Kept in the repository for the launch video, not used by the extension itself.
const EXCLUDE = new Set(['fonts/inter.woff2', 'fonts/Inter-LICENSE.txt', 'icons/logo.svg', 'icons/logo-small.svg']);

const manifest = JSON.parse(readFileSync(join(SRC, 'manifest.json'), 'utf8'));
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else files.push(relative(SRC, full).split(sep).join('/'));
  }
})(SRC);
const included = files.filter((f) => !EXCLUDE.has(f) && !f.startsWith('.') && !f.includes('/.'));

// Every file the manifest points at must be in the package.
const referenced = new Set([
  manifest.background.service_worker, manifest.action.default_popup, manifest.options_page,
  ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
]);
for (const f of referenced) if (!included.includes(f)) throw new Error(`manifest refers to ${f}, which isn't packaged`);

// Minimal ZIP writer (deflate), so no extra tools are needed.
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1; // fixed date: the same input gives the same zip
const local = [], central = [];
let offset = 0;
for (const name of included) {
  const data = readFileSync(join(SRC, name));
  const packed = deflateRawSync(data, { level: 9 });
  const nameBuf = Buffer.from(name, 'utf8');
  const crc = crc32(data);
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
  head.writeUInt16LE(DOS_TIME, 10); head.writeUInt16LE(DOS_DATE, 12); head.writeUInt32LE(crc, 14);
  head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nameBuf.length, 26);
  local.push(head, nameBuf, packed);
  const dir = Buffer.alloc(46);
  dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(0x0800, 8); dir.writeUInt16LE(8, 10);
  dir.writeUInt16LE(DOS_TIME, 12); dir.writeUInt16LE(DOS_DATE, 14); dir.writeUInt32LE(crc, 16);
  dir.writeUInt32LE(packed.length, 20); dir.writeUInt32LE(data.length, 24); dir.writeUInt16LE(nameBuf.length, 28); dir.writeUInt32LE(offset, 42);
  central.push(dir, nameBuf);
  offset += head.length + nameBuf.length + packed.length;
}
const centralSize = central.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(included.length, 8); end.writeUInt16LE(included.length, 10);
end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);

if (!existsSync('dist')) mkdirSync('dist');
const out = `dist/qrush-${manifest.version}.zip`;
const zip = Buffer.concat([...local, ...central, end]);
writeFileSync(out, zip);
console.log(`${out}: ${included.length} files, ${(zip.length / 1024).toFixed(0)} KB (left out: ${[...EXCLUDE].join(', ')})`);
