import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.QRCore = require('../extension/src/qr-core.js');
const { QRFeedback } = require('../extension/src/feedback.js');

const PUMP = 'https://pump.fun/coin/7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmpump';
const WEB = 'https://example.com/';

test('scan sound plays for any code read, when turned on', () => {
  assert.equal(QRFeedback.scanWillPlay(WEB, { scanSoundEnabled: true }), true);
  assert.equal(QRFeedback.scanWillPlay('just text', { scanSoundEnabled: true }), true);
  assert.equal(QRFeedback.scanWillPlay(WEB, { scanSoundEnabled: false }), false);
});

test('pump.fun copies play the cha-ching instead of the scan sound', () => {
  assert.equal(QRFeedback.scanWillPlay(PUMP, { scanSoundEnabled: true, pumpCopy: true }), false);
  // Copying turned off: it's just a link, so the scan sound plays.
  assert.equal(QRFeedback.scanWillPlay(PUMP, { scanSoundEnabled: true, pumpCopy: false }), true);
});
