const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../blog/redact-cv-client-submission.html'), 'utf8');

test('client submission retains canonical, translations and checklist', () => {
  assert.match(html, /rel="canonical" href="https:\/\/www\.nullifycv\.com\/blog\/redact-cv-client-submission\.html"/);
  assert.match(html, /hreflang="de-DE"/);
  assert.match(html, /hreflang="fr-FR"/);
  assert.match(html, /id="client-checklist-items"/);
  assert.match(html, /id="copy-client-checklist"/);
  assert.match(html, /navigator\.clipboard\.writeText/);
});

test('commercial claims acknowledge identification and fee limitations', () => {
  assert.match(html, /Recruitment fee protection and backdoor hiring/);
  assert.match(html, /Redaction alone cannot prevent a direct hire or guarantee a placement fee/);
  assert.doesNotMatch(html, /prevent poaching|3-10 minutes|create a saved profile|remove file metadata as part of|appropriate data processing agreements/i);
});

test('workflow explains export formats, review blocks and private register', () => {
  assert.match(html, /image-based PDF/);
  assert.match(html, /plain-text export/);
  assert.match(html, /blocks an uncertain export/);
  assert.match(html, /up to 200 PDF or DOCX files per batch/);
  assert.match(html, /failed files and files marked for review are excluded/);
  assert.match(html, /keep the register and JSON audit inside your agency/);
});

test('article links to commercial workflow, plans, calculator and templates', () => {
  for (const href of ['/cv-redaction-for-staffing-agencies.html', '/cv-redaction-for-staffing-agencies.html#agency-register', '/pro.html#plans', '/blog/manual-vs-batch-cv-redaction.html', '/blog/candidate-submission-template.html']) {
    assert.ok(html.includes('href="' + href + '"'), href);
  }
  assert.match(html, /<a href="\/">Try NullifyCV free/);
});
