const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const staticHtml = file => read(file)
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, '')
  .replace(/<!--[\s\S]*?-->/g, '');
const anchors = html => [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
  .map(([, attrs, body]) => ({
    href: attrs.match(/\bhref\s*=\s*"([^"]+)"/i)?.[1],
    rel: attrs.match(/\brel\s*=\s*"([^"]+)"/i)?.[1] || '',
    text: body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  }));
function requireLink(file, href, label) {
  const links = anchors(staticHtml(file)).filter(a => a.href === href);
  assert.equal(links.length, 1, `${file} must link to ${href} exactly once`);
  assert.equal(links[0].text, label, file);
  assert.doesNotMatch(links[0].rel, /\bnofollow\b/i, file);
}

test('US locale is a real homepage language link, not only hreflang', () => {
  requireLink('index.html', '/us.html', 'English US');
  requireLink('index.html', '/uk.html', 'English UK');
  requireLink('index.html', '/ca.html', 'English CA');
  assert.match(read('index.html'), /hreflang="en-US" href="https:\/\/www\.nullifycv\.com\/us\.html"/);
});

test('US page receives four additional relevant static links outside the homepage', () => {
  for (const [file, text] of [
    ['blog/index.html', 'Resume redaction software for US recruiters'],
    ['blog/how-to-remove-pii-from-resume.html', 'resume redaction software for recruiters'],
    ['batch-resume-redaction.html', 'Resume redaction software for US recruiters'],
    ['cv-redaction-for-staffing-agencies.html', 'Resume redaction for US recruiters']
  ]) requireLink(file, '/us.html', text);
});

test('US resume cluster links back to batch workflow and preserves paid and free paths', () => {
  requireLink('us.html', '/batch-resume-redaction.html', 'batch resume redaction workflow');
  requireLink('us.html', '/cv-redaction-for-staffing-agencies.html?currency=usd', 'See the staffing agency workflow, sample client ZIP and candidate register →');
  for (const href of ['/?currency=usd', '/?currency=usd#sample-cv', '/?offer=single&amp;currency=usd#drop', '/pro.html?currency=usd']) {
    assert.ok(anchors(staticHtml('us.html')).some(a => a.href === href), href);
  }
  assert.ok(anchors(staticHtml('batch-resume-redaction.html')).some(a => a.href === '/pro.html?currency=usd'));
});

test('blind hiring and recruiter guides link to blind CV without replacing their tool CTAs', () => {
  requireLink('blog/blind-hiring-guide-hr-teams.html', '/blind-cv.html', 'blind CV workflow');
  requireLink('blog/cv-anonymisation-for-recruiters.html', '/blind-cv.html', 'create a blind CV');
  for (const [file, label] of [
    ['blog/blind-hiring-guide-hr-teams.html', 'Try NullifyCV free →'],
    ['blog/cv-anonymisation-for-recruiters.html', 'Try the tool →'],
    ['blog/how-to-remove-pii-from-resume.html', 'Redact a resume now →']
  ]) assert.ok(anchors(staticHtml(file)).some(a => a.href === '/' && a.text === label), file);
});

test('homepage client-submission anchor is descriptive and all new destinations exist in the sitemap', () => {
  requireLink('index.html', '/blog/redact-cv-client-submission.html', 'Redact a CV for client submission');
  const sitemap = read('sitemap.xml');
  for (const url of ['/us.html', '/blind-cv.html', '/batch-resume-redaction.html', '/blog/redact-cv-client-submission.html']) {
    assert.ok(fs.existsSync(path.join(root, url.slice(1))), url);
    assert.ok(sitemap.includes(`<loc>https://www.nullifycv.com${url}</loc>`), url);
  }
});
