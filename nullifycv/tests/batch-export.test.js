const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const batchOnly = source.slice(source.indexOf('let batchQueue'), source.indexOf('/* ── Drag and drop for batch zone'));
const raw = Buffer.from('original PDF bytes');
const exported = Buffer.from('new PDF bytes');
const pdf = name => ({ name: name + '.pdf' });
const docx = name => ({ name: name + '.docx' });

function fixture() {
  const nodes = new Map(), zipped = [], builds = [];
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, { style: {}, textContent: '' });
    return nodes.get(id);
  };
  const ctx = vm.createContext({
    document: { getElementById: node },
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
  node('batch-audit-btn').onclick();
  const audit = JSON.parse(await downloads[0].blob.text());
  assert.equal(downloads[0].name, 'NullifyCV_INTERNAL_batch_audit.json');
  assert.equal(audit.files[0].export_file, 'CV-001-redacted.pdf');
  assert.equal(audit.files[1].status, 'review_required');
  assert.equal(audit.files[4].status, 'error');
});

test('review-only batch has no ZIP and still provides a separate internal audit', async () => {
  const { ctx, node, zipped } = fixture();
  ctx.files = [pdf('unmapped')];
  await vm.runInContext('batchQueue = files; batchRun()', ctx);
  assert.equal(zipped.length, 0);
  assert.equal(node('batch-dl-btn').style.display, 'none');
  assert.equal(node('batch-dl-btn').onclick, null);
  assert.equal(node('batch-audit-btn').style.display, 'inline-block');
});
