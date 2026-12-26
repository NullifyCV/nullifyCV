const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const slug = 'adobe-vs-browser-cv-redaction';
const url = '/blog/' + slug + '.html';
const page = read(url);
test('comparison keeps its URL, Article metadata and sitemap entry', () => {
  const full = 'https://www.nullifycv.com' + url;
  assert.equal(page.match(/rel="canonical"/g).length, 1);
  assert.ok(page.includes('rel="canonical" href="' + full + '"'));
  assert.ok(read('sitemap.xml').includes('<loc>' + full + '</loc>'));
  const article = JSON.parse(page.match(/application\/ld\+json">([^<]+)/)[1]);
  assert.equal(article.url, full);
  assert.equal(article.headline, page.match(/<h1>(.*?)<\/h1>/)[1]);
});
test('comparison is linked from the blog and how-to guide', () => {
  for (const file of ['blog/index.html', 'blog/how-to-redact-a-cv.html']) assert.ok(read(file).includes('href="' + url + '"'));
  assert.ok(read('posts.js').split('\n').some(line => line.includes(slug) && line.includes('Acrobat Pro')));
});
test('both previews and linked example PDFs exist', () => {
  for (const version of ['before','after']) {
    for (const file of ['cv-detail-' + version + '.webp', 'fictional-cv-' + version + '.pdf']) {
      const asset = '/examples/agency/' + file;
      assert.ok(page.includes(asset));
      assert.ok(fs.statSync(path.join(root, asset)).size > 0);
    }
  }
  assert.match(page, /id="cv-output" checked/);
  assert.ok(read('blog/cv-comparison.css').includes('#cv-source:checked'));
});
test('comparison separates documented Adobe features from sample observations', () => {
  assert.equal(new Set(page.match(/https:\/\/helpx\.adobe\.com\/[^"]+/g)).size, 4);
  assert.match(page, /did not run a timed or side-by-side Acrobat test/);
  assert.equal(page.match(/data-tool="Adobe Acrobat Pro"/g).length, 5);
  assert.equal(page.match(/data-tool="NullifyCV"/g).length, 5);
});
