import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { QRShare } = require('../extension/src/share.js');

const URL_ = 'https://pump.fun/coin/abc?ref=a&b=1';

test('share links carry the encoded link to each site', () => {
  const links = QRShare.shareLinks(URL_);
  const enc = encodeURIComponent(URL_);
  assert.deepEqual(links.map((l) => l.id), ['x', 'whatsapp', 'telegram', 'facebook', 'reddit', 'linkedin', 'email']);
  for (const l of links) {
    assert.ok(l.href.includes(enc), l.id);
    assert.ok(/^(https:\/\/|mailto:)/.test(l.href), l.id);
  }
});

test('the saved image is named after the site', () => {
  assert.equal(QRShare.fileName('https://www.example.com/x'), 'qr-example.com.png');
  assert.equal(QRShare.fileName('https://www.example.com/x', 'qrush'), 'qr-example.com-qrush.png');
  assert.equal(QRShare.fileName('not a url'), 'qr-code.png');
});

test('every share site has an icon made only of self-closing shapes', () => {
  for (const { id } of QRShare.shareLinks('https://a.b/')) {
    const svg = QRShare.ICONS[id];
    assert.ok(svg, id);
    assert.ok(!/<g|<\/|<script/i.test(svg), id); // the icon builder only handles <shape .../>
  }
});
