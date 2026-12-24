const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'pro.html'), 'utf8');

test('Pro keeps dynamic price hooks and a single annual checkout', () => {
  assert.equal((html.match(/ncvStartCheckout\('annual'\)/g) || []).length, 1);
  assert.match(html, /href="\/\?offer=single"/);
  assert.match(html, /data-price="single">€4\.99/);
  assert.match(html, /data-price="annual">€99/);
  assert.match(html, /src="checkout\.js"/);
  assert.doesNotMatch(html, /Prices in EUR/);
  assert.match(html, /Renews annually until cancelled/);
});

test('Pro offers a separate fictional register and warns about original filenames', () => {
  const name = 'examples/agency/fictional-register.xlsx';
  assert.ok(html.includes('href="/' + name + '" download'));
  assert.equal(fs.readFileSync(path.join(root, name)).readUInt32LE(0), 0x04034b50);
  assert.match(html, /CV-037-redacted\.pdf/);
  assert.match(html, /Keep the Excel register and JSON audit private/);
  assert.equal((html.match(/<h1>/g) || []).length, 1);
  assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
});
