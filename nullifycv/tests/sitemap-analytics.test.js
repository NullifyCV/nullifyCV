'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
function coverage(root) {
  const block = '<script src="/analytics-filter.js" defer></script><script defer src="/_vercel/insights/script.js"></script>';
  const read = name => fs.readFileSync(path.join(root,name),'utf8');
  assert.match(read('analytics-filter.js'), /nullifycv_internal/);
  const pages = new Set();
  for (const [,loc] of read('sitemap.xml').matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)) {
    const url = new URL(loc);
    assert.equal(url.origin,'https://www.nullifycv.com');
    const name = url.pathname.slice(1).replace(/(^|\/)$/, '$1index.html');
    assert.match(name,/^[a-zA-Z0-9_/-]+\.html$/);
    pages.add(name);
    let html = read(name);
    const active = html.replace(/<!--[\s\S]*?-->/g,'');
    assert(active.includes(block), 'Missing or unexpected analytics order: '+name);
    for(const src of ['/analytics-filter.js','/_vercel/insights/script.js'])
      assert.equal(active.split(src).length,2,name+' '+src);
  }
  assert(pages.size > 0,'Empty sitemap');
  return pages;
}
test('Every sitemap page loads the internal filter before Vercel exactly once', () => {
  coverage(path.resolve(__dirname,'..'));
});
