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

function pdfSource(lines) {
  let text = '';
  const items = lines.map(([str, y, pageNum = 1, supported = true]) => {
    const sourceStart = text.length;
    text += str + '\n';
    return { str, x: 50, y, w: str.length * 6, h: 12, pageNum,
      sourceStart, sourceEnd: sourceStart + str.length, maskCoordinatesSupported: supported };
  });
  return { text: text.trimEnd(), items, rawBytes: raw, numPages: 2 };
}

const email = 'fixture@example.test';
const label = 'Date of birth:';
const date = '01/02/1900';
const pdfCases = {
  clean: [['skills and recruiting', 730]],
  positioned: [[email, 730]],
  unmapped: [[label, 740], [date, 640]],
  partial: [[email, 770], [label, 740], [date, 640]],
  wrapped: [[label, 740], [date, 723]],
  'repeated-partial': [[`${label} ${date}`, 760], [label, 740], [date, 640]],
  'unsupported-page': [[email, 730, 1, false]],
  'duplicate-name': [['Fictional Specimen', 740]]
};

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
      return pdfSource(pdfCases[file.name.replace(/\.pdf$/, '')]);
    },
    extractDOCXText: async file => ({
      'clean.docx': 'Skills only',
      'partial.docx': `${email}\n${label}\n${date}`,
      'duplicate.docx': 'https://fixture@example.test'
    }[file.name] ?? email),
    buildRedactedPDF: async (...args) => { builds.push(args); return exported; },
    TextEncoder, Blob,
    JSZip: class {
      file(name, bytes) { zipped.push({ name, bytes }); }
      async generateAsync() { return new Blob(['test archive']); }
    }
  });
  const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
  vm.runInContext([
    section('const PII_PATTERNS=', 'const $='),
    section('function findPIIPositions(', '/* ── True PDF redaction'),
    section('const NAME_BLOCKLIST', '/* ── Preview'),
    batchOnly
  ].join('\n'), ctx);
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
  ctx.files = [pdf('positioned'), pdf('partial'), docx('source-person'), docx('clean'), pdf('error'), pdf('positioned')];
  await vm.runInContext('batchQueue = files; batchRun()', ctx);
  assert.deepEqual(zipped.map(r => r.name), ['CV-001-redacted.pdf', 'CV-003-redacted.txt', 'CV-006-redacted.pdf']);
  assert.strictEqual(zipped[0].bytes, exported);
  assert.notStrictEqual(zipped[0].bytes, raw);
  assert.equal(builds.length, 2);
  assert.doesNotMatch(Buffer.from(zipped[1].bytes).toString(), /source-person|fixture@example\.test/);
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
  assert.deepEqual(audit.files[1].review_reason_codes, ['pdf_target_not_covered']);
  assert.equal(audit.files[1].unresolved_target_count, 1);
  assert.equal(audit.files[3].unresolved_target_count, 0);
  assert.deepEqual(audit.files[3].review_reason_codes, ['no_redactions_applied']);
  assert.equal(audit.known_unresolved_target_count, 1);
  assert.equal(audit.files[4].unresolved_target_count, null);
  assert.equal(audit.files[4].error_code, 'processing_failed');
  const auditJson = JSON.stringify(audit);
  for (const secret of [email, date, label, 'position_finder', 'piiVal', 'located', 'dropped']) {
    assert.ok(!auditJson.includes(secret), `Audit must not include ${secret}`);
  }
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

test('PDF verifier accepts fully covered, repeated duplicate and adjacent multiline targets', async () => {
  const { ctx, builds } = fixture();
  for (const [file, keys] of [
    ['positioned', { contact: 1 }],
    ['duplicate-name', { name: 1 }],
    ['wrapped', { contact: 1 }]
  ]) {
    const result = await ctx.batchProcessFile(pdf(file), keys);
    assert.equal(result.status, 'redacted', file);
    assert.equal(result.unresolvedTargetCount, 0);
    assert.strictEqual(result.bytes, exported);
  }
  assert.equal(builds.length, 3);
  assert.ok(builds[2][1].length >= 2, 'both lines are masked');
});

test('one mask does not clear a different unresolved occurrence with the same value', async () => {
  const { ctx, builds } = fixture();
  for (const file of ['partial', 'unmapped', 'repeated-partial', 'unsupported-page']) {
    const result = await ctx.batchProcessFile(pdf(file), { contact: 1 });
    assert.equal(result.status, 'review_required', file);
    assert.equal(result.unresolvedTargetCount, 1);
    assert.equal(result.reviewReason, 'pdf_target_not_covered');
    assert.equal(result.bytes, undefined);
  }
  assert.equal(builds.length, 0, 'unverified documents are not rendered for export');
});

test('only full source coverage by another verified same-page mask clears a target', () => {
  const { ctx } = fixture();
  const { text, items } = pdfSource([['some text', 740], ['more text', 710]]);
  const targets = [{ start: 0, end: 18 }, { start: 0, end: 18 }];
  const other = { pageNum: 1, x: 45, y: 705, w: 70, h: 50 };
  assert.equal(ctx.countUncoveredPDFTargets(text, items, targets, [other]), 0);
  assert.equal(ctx.countUncoveredPDFTargets(text, items, targets, [{ ...other, pageNum: 2 }]), 1);
  assert.equal(ctx.countUncoveredPDFTargets(text, items, targets, [{ ...other, y: 735 }]), 1);
  assert.equal(ctx.countUncoveredPDFTargets(text, items, targets, [{ ...other, w: 15 }]), 1);
  assert.equal(ctx.countUncoveredPDFTargets(text, items.slice(0, 1), targets, [other]), 1);
});

test('DOCX rejects partial replacement and permits overlapping fully covered detections', async () => {
  const { ctx } = fixture();
  const partial = await ctx.batchProcessFile(docx('partial'), { contact: 1 });
  assert.equal(partial.status, 'review_required');
  assert.equal(partial.reviewReason, 'text_target_not_covered');
  assert.equal(partial.unresolvedTargetCount, 1);
  assert.equal(partial.bytes, undefined);
  const duplicate = await ctx.batchProcessFile(docx('duplicate'), { contact: 1, urls: 1 });
  assert.equal(duplicate.status, 'redacted');
  assert.equal(duplicate.unresolvedTargetCount, 0);
  assert.equal(duplicate.piiDetected, 2);
  assert.doesNotMatch(Buffer.from(duplicate.bytes).toString(), /example\.test/);
});

test('single-file scanner without batch callback retains the existing output', () => {
  const { ctx } = fixture();
  const text = `${email}\n${email}`;
  const pii = ctx.scanForPII(text, { contact: 1 });
  assert.equal(pii.length, 1);
  assert.equal(pii[0].value, email);
  assert.equal(ctx.applyTextRedactions(text, pii), '[EMAIL NULLIFIED]\n[EMAIL NULLIFIED]');
});
