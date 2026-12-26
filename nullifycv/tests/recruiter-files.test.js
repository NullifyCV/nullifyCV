const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
for (const [lang,slug,ref] of [
  ['de','kandidatenprofile-anonymisiert-an-kunden-senden','PV-048'],
  ['fr','envoyer-cv-sans-coordonnees-client','C-042']
]) {
  const page = read('blog/'+slug+'.html');
  const kit = page.match(/<section class="profile-kit"[\s\S]*?<\/section>/)[0];
  const files = [...kit.matchAll(/href="(\/examples\/recruiters\/[^"]+)" download/g)].map(m=>m[1]);
  test(lang+' guide offers three localized downloads without JS',()=>{
    assert.deepEqual(files.map(f=>path.extname(f)),['.docx','.txt','.pdf']);
    for (const f of files) assert.ok(f.endsWith('-'+lang+path.extname(f)));
    assert.ok(page.includes('href="/blog/recruiter-files.css"'));
    assert.match(kit,/intern/i);
  });
  test(lang+' document signatures and neutral email placeholders',()=>{
    assert.equal(read(files[0]).slice(0,2),'PK');
    assert.equal(read(files[2]).slice(0,5),'%PDF-');
    const mail=read(files[1]);
    assert.match(mail,lang==='de'?/Betreff:.*\[Referenz\]/:/Objet :.*\[référence\]/);
    assert.doesNotMatch(mail,/Tobias Keller|Camille Martin|example\.com|PV-048|C-042/);
    assert.ok(page.includes(ref));
  });
  test(lang+' canonical, language alternatives and article description agree',()=>{
    const url='https://www.nullifycv.com/blog/'+slug+'.html';
    assert.ok(page.includes('rel="canonical" href="'+url+'"'));
    for (const loc of ['de-DE','fr-FR','en']) assert.ok(page.includes('hreflang="'+loc+'"'));
    const schema=JSON.parse(page.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const article=schema['@graph'].find(n=>n['@type']==='Article');
    assert.equal(article.url,url);
    assert.ok(read('posts.js').includes(article.description));
    assert.ok(page.includes('name="description" content="'+article.description+'"'));
  });
}
