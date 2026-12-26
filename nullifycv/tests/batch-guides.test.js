const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const bulk = 'bulk-cv-anonymization.html';
const us = 'batch-resume-redaction.html';

for (const file of [bulk, us]) {
  const page = read(file);
  test(file + ' has one canonical matching its schema and sitemap', () => {
    const url = 'https://www.nullifycv.com/' + file;
    assert.equal((page.match(/rel="canonical"/g) || []).length, 1);
    assert.ok(page.includes('rel="canonical" href="' + url + '"'));
    assert.equal(JSON.parse(page.match(/application\/ld\+json">([^<]+)/)[1]).url, url);
    assert.ok(read('sitemap.xml').includes('<loc>' + url + '</loc>'));
    assert.equal(page.match(/<h1>/g).length, 1);
    assert.match(page, /href="\/batch-guides.css"/);
  });
  test(file + ' links to local resources and valid fragments', () => {
    for (const [, href] of page.matchAll(/href="(\/[^"]*)"/g)) {
      const url = new URL(href, 'https://www.nullifycv.com');
      const target = url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '');
      assert.ok(fs.existsSync(path.join(__dirname, '..', target)), href);
      if (url.hash) assert.ok(read(target).includes('id="' + url.hash.slice(1) + '"'), href);
    }
  });
}
test('US demo and Pro links preserve USD and the screening example is fictional', () => {
  const page = read(us);
  assert.match(page, /Fictional resume/);
  assert.match(page, /\$99 per user/);
  for (const [, href] of page.matchAll(/href="(\/pro\.html[^"]*|\/[^"]*#sample-cv)"/g)) {
    assert.equal(new URL(href, 'https://www.nullifycv.com').searchParams.get('currency'), 'usd');
  }
  assert.ok(page.includes('/?currency=usd#sample-cv'));
  assert.ok(page.includes('/pro.html?currency=usd'));
});
test('bulk examples distinguish the two-file ZIP and private register', () => {
  const page = read(bulk);
  for (const term of ['fictional-register.xlsx', 'fictional-customer-batch.zip', 'fictional-cv-before.pdf',
    'fictional-cv-after.pdf', 'two-CV sample ZIP', '100-row', '98 redacted', '€99 per user']) assert.ok(page.includes(term), term);
});
