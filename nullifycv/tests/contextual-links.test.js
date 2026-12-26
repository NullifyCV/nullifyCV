const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const groups = {
  'bulk-cv-anonymization': ['cv-redaction-for-staffing-agencies','blog/candidate-privacy-recruitment-agencies'],
  'batch-resume-redaction': ['blog/blind-hiring-guide-hr-teams','blog/how-to-remove-pii-from-resume'],
  'blog/adobe-vs-browser-cv-redaction': ['blog/how-to-remove-pii-from-resume','blog/client-side-vs-server-side-cv-redaction'],
  'blog/manual-vs-batch-cv-redaction': ['us','uk'],
  'blog/kandidatenprofile-anonymisiert-an-kunden-senden': ['blog/redact-cv-client-submission'],
  'blog/envoyer-cv-sans-coordonnees-client': ['blog/redact-cv-client-submission']
};
for (const [target,sources] of Object.entries(groups)) {
  test('Contextual links to ' + target, () => {
    const dest = read(target + '.html');
    const address = 'https://www.nullifycv.com/' + target + '.html';
    assert.ok(read('sitemap.xml').includes('<loc>' + address + '</loc>'));
    assert.ok(dest.includes('rel="canonical" href="' + address + '"'));
    for (const source of sources) {
      const html = read(source + '.html').replace(/<(script|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
      const links = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
        .flatMap(p => [...p[1].matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi)])
        .filter(a => a[1].split(/[?#]/)[0] === '/' + target + '.html');
      assert.equal(links.length, 1, source);
      const [,href,label] = links[0];
      assert.ok(label.trim().length > 12);
      const url = new URL(href,address);
      if (url.hash) assert.ok(dest.includes('id="' + url.hash.slice(1) + '"'));
      if (source === 'us' || source === 'uk') {
        assert.equal(url.searchParams.get('currency'), source === 'us' ? 'usd' : 'gbp');
        assert.equal(url.hash,'#roi-form');
      }
    }
  });
}
