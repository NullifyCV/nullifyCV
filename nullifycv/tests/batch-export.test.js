const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const batchOnly = source.slice(source.indexOf('let batchQueue'), source.indexOf('/* ── Drag and drop for batch zone'));
const raw = Buffer.from('original PDF bytes');
const exported = Buffer.from('new PDF bytes');
const pdf = name => ({ name: name + '.pdf' });
const docx = name => ({ name: name + '.docx' });

function fixture() {
  const nodes = new Map(), zipped = [], builds = [];
  const document = { body: {}, getElementById: node };
  document.activeElement = document.body;
  function node(id) {
    if (!nodes.has(id)) {
      const tag = html.match(new RegExp('<[^>]+ id="' + id + '"[^>]*>'))?.[0] || '';
      nodes.set(id, {
        style: {}, textContent: '', hidden: /\shidden[\s>]/.test(tag),
        onclick: null, focus() { document.activeElement = this; }
      });
    }
    return nodes.get(id);
  }
  const ctx = vm.createContext({
    document, $: node,
    window: {},
    activeLicence: { tier: 'pro' },
    currentMode: 'standard',
    getActiveKeys: () => ({ contact: 1 }),
    slp: async () => {},
    extractPDFData: async file => {
      if (file.name === 'error.pdf') throw new Error('test processing failure');
      return { text: file.name, items: [file.name], rawBytes: raw, numPages: 1 };
    },
    extractDOCXText: async file => file.name === 'clean.docx' ? 'Skills only' : 'fictional@example.com',
    scanForPII: text => ['positioned.pdf', 'unmapped.pdf', 'fictional@example.com'].includes(text) ? [text] : [],
    findPIIPositions: items => (items[0] === 'positioned.pdf' ? [{ pageNum: 1 }] : []),
    buildRedactedPDF: async (...args) => { builds.push(args); return exported; },
    applyTextRedactions: (text, pii) => pii.length ? '[EMAIL NULLIFIED]' : text,
    TextEncoder, Blob,
    JSZip: class {
      file(name, bytes) { zipped.push({ name, bytes }); }
      async generateAsync() { return new Blob(['test archive']); }
    }
  });
  vm.runInContext(batchOnly, ctx);
  const downloads = [];
  ctx.batchDownload = (blob, name) => downloads.push({ blob, name });
  return { ctx, node, zipped, builds, downloads };
}

test('PDF without positioned masks is review-only and returns no original bytes', async () => {
  const { ctx, builds } = fixture();
  for (const name of ['clean', 'unmapped']) {
    const result = await ctx.batchProcessFile(pdf(name), {});
    assert.equal(result.status, 'review_required');
    assert.equal(result.bytes, undefined);
  }
  assert.equal(builds.length, 0);
});

test('batch archive has only redacted outputs, unique neutral names and no audit', async () => {
  const { ctx, node, zipped, builds, downloads } = fixture();
  ctx.files = [pdf('positioned'), pdf('unmapped'), docx('source-person'), docx('clean'), pdf('error'), pdf('positioned')];
  await vm.runInContext('batchQueue = files; batchRun()', ctx);
  assert.deepEqual(zipped.map(r => r.name), ['CV-001-redacted.pdf', 'CV-003-redacted.txt', 'CV-006-redacted.pdf']);
  assert.strictEqual(zipped[0].bytes, exported);
  assert.notStrictEqual(zipped[0].bytes, raw);
  assert.equal(builds.length, 2);
  assert.doesNotMatch(Buffer.from(zipped[1].bytes).toString(), /source-person|fictional@example.com/);
  assert.match(node('bstat-1').textContent, /review required/);
  assert.match(node('batch-progress-txt').textContent, /3 redacted · 2 need review · 1 failed/);
  assert.equal(node('batch-results').hidden, false);
  assert.equal(node('batch-dl-btn').hidden, false);
  assert.deepEqual(['redacted', 'review', 'failed'].map(name => node('batch-' + name + '-count').textContent), ['3', '2', '1']);
  node('batch-audit-btn').onclick();
  const audit = JSON.parse(await downloads[0].blob.text());
  assert.equal(downloads[0].name, 'NullifyCV_INTERNAL_batch_audit.json');
  assert.equal(audit.files[0].export_file, 'CV-001-redacted.pdf');
  assert.equal(audit.files[1].status, 'review_required');
  assert.equal(audit.files[4].status, 'error');
  assert.equal(audit.total_files, ctx.files.length);
  assert.deepEqual(audit.files.map(file => file.file), ctx.files.map(file => file.name));
  node('batch-dl-btn').onclick();
  assert.match(downloads[1].name, /^NullifyCV_Batch_\d{4}-\d{2}-\d{2}\.zip$/);
});

for (const [file, status, countId] of [
  ['unmapped', 'review_required', 'batch-review-count'],
  ['error', 'error', 'batch-failed-count']
]) {
  test(status + '-only batch offers the audit but no ZIP', async () => {
    const { ctx, node, zipped, downloads } = fixture();
    assert.equal(node('batch-results').hidden, true);
    assert.equal(node('batch-dl-btn').hidden, true);
    ctx.files = [pdf(file)];
    await vm.runInContext('batchQueue = files; batchRun()', ctx);
    assert.equal(zipped.length, 0);
    assert.equal(node('batch-results').hidden, false);
    assert.equal(node('batch-dl-btn').hidden, true);
    assert.equal(node('batch-dl-btn').onclick, null);
    assert.equal(node(countId).textContent, '1');
    assert.match(node('batch-zip-status').textContent, /No documents/);
    node('batch-audit-btn').onclick();
    const audit = JSON.parse(await downloads[0].blob.text());
    assert.match(audit.disclaimer, /Internal use only.*original filenames/);
    assert.equal(audit.files.length, 1);
    assert.equal(audit.files[0].status, status);
    assert.equal(audit.files[0].file, file + '.pdf');
  });
}

test('starting again removes stale actions before asynchronous licence validation finishes', async () => {
  const { ctx, node } = fixture();
  ctx.files = [pdf('positioned')];
  await vm.runInContext('batchQueue = files; batchRun()', ctx);
  let finishValidation;
  ctx.window.ncvValidate = () => new Promise(resolve => { finishValidation = resolve; });
  const pending = ctx.batchRun();
  assert.equal(node('batch-results').hidden, true);
  assert.equal(node('batch-dl-btn').hidden, true);
  assert.equal(node('batch-dl-btn').onclick, null);
  assert.equal(node('batch-audit-btn').onclick, null);
  assert.equal(node('batch-run-btn').disabled, true);
  ctx.activeLicence = null;
  finishValidation(false);
  await pending;
  assert.equal(node('batch-results').hidden, true);
  assert.match(node('batch-err').textContent, /Annual batch access is required/);
  assert.equal(node('batch-run-btn').disabled, false);
});

test('a failed ZIP build does not hide the completed audit', async () => {
  const { ctx, node, downloads } = fixture();
  ctx.JSZip.prototype.generateAsync = async () => { throw new Error('test ZIP failure'); };
  ctx.files = [pdf('positioned')];
  await vm.runInContext('batchQueue = files; batchRun()', ctx);
  assert.equal(node('batch-results').hidden, false);
  assert.equal(node('batch-dl-btn').hidden, true);
  assert.equal(node('batch-dl-btn').onclick, null);
  assert.match(node('batch-zip-status').textContent, /Could not create the ZIP/);
  node('batch-audit-btn').onclick();
  assert.equal(JSON.parse(await downloads[0].blob.text()).files[0].status, 'redacted');
});
