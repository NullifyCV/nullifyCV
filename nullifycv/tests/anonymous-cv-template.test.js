const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const url = '/blog/anonymous-cv-template.html';
const html = read(url.slice(1));

test('anonymous CV page has one canonical, sitemap entry and three incoming links', () => {
  const canonical = 'https://www.nullifycv.com' + url;
  assert.ok(html.includes('rel="canonical" href="' + canonical + '"'));
  assert.equal(read('sitemap.xml').split('<loc>' + canonical + '</loc>').length, 2);
  for (const file of ['index', 'candidate-submission-template', 'anonymised-cv-example']) {
    assert.ok(read('blog/' + file + '.html').includes('href="' + url + '"'));
  }
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
});

test('anonymous CV download and plain text are available without JS', () => {
  const doc = 'examples/agency/anonymous-cv-template.docx';
  assert.ok(html.includes('href="/' + doc + '" download'));
  assert.equal(read(doc).slice(0, 2), 'PK');
  assert.match(html, /data-copy="anonymous-text"/);
  assert.match(html, /<pre id="anonymous-text"[^>]*>CANDIDATE/);
  assert.ok(html.includes('src="/blog/candidate-submission-copy.js"'));
  assert.deepEqual(
    [...new Set([...html.matchAll(/data-template-event="(anonymous_cv_[a-z_]+)"/g)].map(m => m[1]))].sort(),
    [
      'anonymous_cv_copy',
      'anonymous_cv_example_click',
      'anonymous_cv_example_download',
      'anonymous_cv_submission_click',
      'anonymous_cv_tool_click',
      'anonymous_cv_word_download'
    ]
  );
});
