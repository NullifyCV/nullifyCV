const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'..');
const html = fs.readFileSync(path.join(root,'blog/index.html'),'utf8').replace(/\r\n/g,'\n');
const sitemap = fs.readFileSync(path.join(root,'sitemap.xml'),'utf8');
const articles = [...sitemap.matchAll(/<loc>https:\/\/www\.nullifycv\.com(\/blog\/[^<]+\.html)<\/loc>/g)].map(m=>m[1]);
// Only visible source HTML anchors, not JS templates, count for the directory.
const staticHtml = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<!--[^]*?-->/g,'');
const directory = staticHtml.split('<section class="blog-directory"')[1]?.split('</div>\n  </section>')[0] || '';
const links = [...directory.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(m=>m[1]);
test('all sitemap blog articles appear exactly once as static directory anchors',()=>{
 assert(articles.length>=20);assert.equal(new Set(articles).size,articles.length);
 for(const url of articles)assert.equal(links.filter(link=>link===url).length,1,url);
 assert.deepEqual(links.filter(link=>link.startsWith('/blog/')).sort(),articles.slice().sort());
});
test('directory preserves all six specialised and commercial landing page links',()=>{
 for(const url of ['/redact-cv-without-adobe.html','/redact-cv-without-ai.html','/anonymize-cv-without-uploading.html','/bulk-cv-anonymization.html','/batch-resume-redaction.html','/cv-redaction-for-staffing-agencies.html'])assert.equal(links.filter(link=>link===url).length,1,url);
});
test('all directory targets are real local HTML files',()=>{
 for(const url of links){assert.match(url,/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)?\.html$/);assert(fs.existsSync(path.join(root,url.slice(1))),url);}
});
test('directory is inside the blog wrapper before the footer and keeps canonical and interactive list',()=>{
 assert(staticHtml.indexOf('class="blog-directory"')<staticHtml.indexOf('<footer'));assert(staticHtml.indexOf('class="blog-directory"')>staticHtml.indexOf('id="blog-list"'));
 assert.equal([...html.matchAll(/rel="canonical"/g)].length,1);assert.match(html,/rel="canonical" href="https:\/\/www\.nullifycv\.com\/blog\/"/);
 assert.match(html,/src="\/posts\.js"/);assert.match(html,/function renderList\(\)/);assert.match(html,/function setFilter\(cat\)/);
 assert.match(directory,/lang="de"/);assert.match(directory,/lang="fr"/);
});
