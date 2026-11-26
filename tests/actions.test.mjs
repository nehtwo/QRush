import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.QRCore = require('../extension/src/qr-core.js');
const opened = [];
const copied = [];
globalThis.chrome = { runtime: { sendMessage: async (m) => { if (m.type === 'open-url') opened.push(m.url); return { ok: true }; } } };
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { clipboard: { writeText: async (t) => { copied.push(t); } } },
});
const { QRActions } = require('../extension/src/actions.js');

const CA = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYm' + 'pump';
const PUMP = `https://pump.fun/coin/${CA}?ref=x`;
const base = { autoOpen: true, pumpCopy: false, pumpNoOpen: false, contextMenu: true };

beforeEach(() => { opened.length = 0; copied.length = 0; });

test('web link opens when autoOpen is on', async () => {
  const r = await QRActions.handle('https://example.com/', base);
  assert.equal(r.opened, true);
  assert.deepEqual(opened, ['https://example.com/']);
});

test('web link is not opened when autoOpen is off', async () => {
  const r = await QRActions.handle('https://example.com/', { ...base, autoOpen: false });
  assert.equal(r.opened, false);
  assert.deepEqual(opened, []);
});

test('pump link: copy and open (pumpCopy on, pumpNoOpen off)', async () => {
  const r = await QRActions.handle(PUMP, { ...base, pumpCopy: true });
  assert.equal(r.copied, true);
  assert.equal(r.opened, true);
  assert.deepEqual(copied, [CA]);
});

test('pump link: copy only when pumpNoOpen is on', async () => {
  const r = await QRActions.handle(PUMP, { ...base, pumpCopy: true, pumpNoOpen: true });
  assert.equal(r.copied, true);
  assert.equal(r.opened, false);
  assert.deepEqual(copied, [CA]);
  assert.deepEqual(opened, []);
});

test('pumpNoOpen does not affect other links', async () => {
  const r = await QRActions.handle('https://example.com/', { ...base, pumpCopy: true, pumpNoOpen: true });
  assert.equal(r.opened, true);
  assert.deepEqual(copied, []);
});

test('onCopied runs after the copy and before the link opens', async () => {
  const order = [];
  await QRActions.handle(PUMP, { ...base, pumpCopy: true }, {
    onCopied: async (address) => { order.push(`copied:${address}`, `opened-so-far:${opened.length}`); },
  });
  assert.deepEqual(order, [`copied:${CA}`, 'opened-so-far:0']);
  assert.equal(opened.length, 1);
});

test('onCopied is not called when nothing is copied', async () => {
  let called = false;
  await QRActions.handle('https://example.com/', { ...base, pumpCopy: true }, { onCopied: () => { called = true; } });
  assert.equal(called, false);
});

test('willOpen matches what handle does', () => {
  assert.equal(QRActions.willOpen(PUMP, { ...base, pumpCopy: true }), true);
  assert.equal(QRActions.willOpen(PUMP, { ...base, pumpCopy: true, pumpNoOpen: true }), false);
  assert.equal(QRActions.willOpen('https://example.com/', { ...base, autoOpen: false }), false);
  assert.equal(QRActions.willOpen('javascript:alert(1)', base), false);
});

test('pumpNoOpen without pumpCopy has no effect (link opens, nothing copied)', async () => {
  const r = await QRActions.handle(PUMP, { ...base, pumpNoOpen: true });
  assert.equal(r.opened, true);
  assert.deepEqual(copied, []);
});

test('pauseBeforeOpen waits only when a link will open and the feedback pause is on', async () => {
  const time = async (text, s) => { const t = performance.now(); await QRActions.pauseBeforeOpen(text, s, 120); return performance.now() - t; };
  const on = { ...base, pumpCopy: true, copyFeedbackDelay: true };
  assert.ok(await time(PUMP, on) >= 100, 'pauses before opening');
  assert.ok(await time(PUMP, { ...on, copyFeedbackDelay: false }) < 30, 'setting off: opens straight away');
  assert.ok(await time(PUMP, { ...on, pumpNoOpen: true }) < 30, 'copy only: nothing opens, no pause');
  assert.ok(await time(PUMP, { ...on, autoOpen: false }) < 30, 'autoOpen off: nothing opens, no pause');
  assert.ok(await time(PUMP, { autoOpen: true, pumpCopy: true }) >= 100, 'older saved settings without the key keep the pause');
});
