'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const checkoutScript = fs.readFileSync(path.join(__dirname, '../checkout.js'), 'utf8');

async function returnFromStripe(record) {
  const status = { hidden: true };
  const modeTab = {};
  const location = new URL('https://www.nullifycv.com/?checkout=cancelled&currency=usd#tool');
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
    getElementById: id => elements[id],
    querySelectorAll: selector => selector === '#mode-tabs .tab' ? [modeTab] : [],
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
    loadFile: file => { returnedFile = file; },
    setMode: mode => { returnedMode = mode; },
  });
  window.ncvValidate = async () => false;
  await onReady();
  return { status, location, returnedFile, returnedMode, cleared };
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
