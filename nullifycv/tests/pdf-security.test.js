'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');

function loadFunction(name, context) {
  const start = source.indexOf('async function ' + name + '(');
  assert.ok(start >= 0, 'Production function must exist');
  const rest = source.slice(start + 1);
  const next = rest.search(/\n(?:async )?function /);
  const code = next < 0 ? source.slice(start) : source.slice(start, start + 1 + next);
  vm.runInContext(code, context);
}

for (const name of ['extractPDFData', 'buildRedactedPDF']) {
  test(name + ' disables PDF.js evaluation before opening a document', async () => {
    const stopped = new Error('Stop after capturing PDF.js options');
    let options;
    const context = vm.createContext({
      PDFLib: { PDFDocument: { create() {} } },
      pdfjsLib: {
        getDocument(value) {
          options = value;
          return { promise: Promise.reject(stopped) };
        }
      }
    });
    loadFunction(name, context);
    const bytes = new Uint8Array([37, 80, 68, 70]);
    const operation = name === 'extractPDFData'
      ? context[name]({ arrayBuffer: async () => bytes.buffer })
      : context[name](bytes, [], []);
    await assert.rejects(operation, error => error === stopped);
    assert.equal(options.isEvalSupported, false);
    assert.equal(options.data.byteLength, bytes.byteLength);
  });
}
