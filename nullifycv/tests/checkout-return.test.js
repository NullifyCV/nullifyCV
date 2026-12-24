'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const checkoutScript = fs.readFileSync(path.join(__dirname, '../checkout.js'), 'utf8');

async function returnFromStripe(record, currency = 'usd') {
  const status = { hidden: true };
  const modeTab = {};
  const prices = [
    { dataset: { price: 'single' }, textContent: '€4.99' },
    { dataset: { price: 'annual' }, textContent: '€99' },
  ];
  const location = new URL('https://www.nullifycv.com/?checkout=cancelled&currency=' + currency + '#tool');
  const elements = {
    'checkout-message': status,
    'upgrade-modal': { style: { display: 'none' } },
    'mode-tabs': { innerHTML: '' },
    tgrid: { innerHTML: '' },
  };
  let onReady;
  let returnedFile;
  let returnedMode;
  let cleared = false;
  const document = {
    title: 'NullifyCV',
    getElementById: id => elements[id],
    querySelectorAll(selector) {
      if (selector === '#mode-tabs .tab') return [modeTab];
      if (selector === '[data-price]') return prices;
      return [];
    },
    addEventListener: (_, listener) => { onReady = listener; },
  };
  const db = {
    close() {},
    transaction() {
      const request = { result: record };
      const transaction = {
        objectStore: () => ({
          get: () => request,
          delete() {
            cleared = true;
            return request;
          },
        }),
      };
      queueMicrotask(() => { request.onsuccess(); transaction.oncomplete(); });
      return transaction;
    },
  };
  const indexedDB = {
    open() {
      const request = { result: db };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  const window = {};
  const history = {
    state: null,
    replaceState: (_, __, url) => { location.href = url; },
  };
  vm.runInNewContext(checkoutScript, {
    window, document, indexedDB, location, history, URL, URLSearchParams,
    localStorage: { removeItem() {} }, activeLicence: null,
    loadFile: (file, options) => { if (options?.restored) returnedFile = file; },
    setMode: mode => { returnedMode = mode; },
  });
  window.ncvValidate = async () => false;
  await onReady();
  return { status, location, returnedFile, returnedMode, cleared, prices };
}

test('cancelled checkout restores the CV and shows a notice outside the closed checkout dialog', async () => {
  const file = { name: 'test-cv.pdf' };
  const result = await returnFromStripe({ file, mode: 'standard', selected: [], created: Date.now() });
  assert.equal(result.returnedFile, file);
  assert.equal(result.returnedMode, 'standard');
  assert.equal(result.cleared, true);
  assert.equal(result.status.hidden, false);
  assert.match(result.status.textContent, /Checkout was cancelled\. Your CV/);
  assert.equal(result.location.href, 'https://www.nullifycv.com/?currency=usd#tool');
});

test('cancelled checkout with an expired CV tells the user to choose a file again', async () => {
  const result = await returnFromStripe({ file: {}, created: 0 });
  assert.equal(result.returnedFile, undefined);
  assert.equal(result.cleared, true);
  assert.equal(result.status.hidden, false);
  assert.match(result.status.textContent, /Checkout was cancelled\. You can choose a CV/);
});

test('returning from a cancelled UK checkout keeps GBP prices and the GBP link', async () => {
  const result = await returnFromStripe(undefined, 'gbp');
  assert.deepEqual(result.prices.map(price => price.textContent), ['£4.99', '£99']);
  assert.equal(result.location.href, 'https://www.nullifycv.com/?currency=gbp#tool');
});

test('file_upload counts genuine selections, including repeats, and skips checkout restoration', () => {
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  const start = app.indexOf('function loadFile(');
  const events = [];
  const noop = () => {};
  const ctx = {
    window: { va: (type, data) => events.push(data.name) },
    $: () => ({ style: {}, classList: { add: noop, remove: noop } }),
    go: noop, clearError: noop, hidePhotoWarning: noop, fmtSize: noop,
    setReprocessAvailable: noop
  };
  require('node:vm').runInNewContext(app.slice(start, app.indexOf('\n}', start) + 2), ctx);
  const file = { name: 'fictional.pdf', size: 12 };
  ctx.loadFile(file);
  ctx.loadFile(file, { restored: true });
  assert.equal(ctx.currentFile, file);
  assert.deepEqual(events, ['file_upload']);
  ctx.loadFile(file);
  assert.deepEqual(events, ['file_upload', 'file_upload']);
});
