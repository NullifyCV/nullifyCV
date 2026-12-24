const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'blog/anonymous-cv-template.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'blog/candidate-submission-copy.js'), 'utf8');
const assets = path.join(root, 'examples/agency');
// Only the generated DOCX assets are parsed here. The central directory gives
// the compressed size even when a ZIP writer uses a data descriptor.
function unzip(name) {
  const b = fs.readFileSync(path.join(assets, name));
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end >= 0, 'ZIP central directory exists');
  const count = b.readUInt16LE(end + 10), out = new Map();
  let pos = b.readUInt32LE(end + 16);
  for (let i=0; i<count; i++) {
    assert.equal(b.readUInt32LE(pos), 0x02014b50);
    const method=b.readUInt16LE(pos+10), size=b.readUInt32LE(pos+20);
    const n=b.readUInt16LE(pos+28), extra=b.readUInt16LE(pos+30), comment=b.readUInt16LE(pos+32), off=b.readUInt32LE(pos+42);
    const entry=b.subarray(pos+46,pos+46+n).toString('utf8');
    assert.equal(b.readUInt32LE(off), 0x04034b50);
    const start=off+30+b.readUInt16LE(off+26)+b.readUInt16LE(off+28);
    const payload=b.subarray(start,start+size);
    assert.ok(method===0 || method===8, 'supported ZIP compression');
    out.set(entry, (method===8?zlib.inflateRawSync(payload):payload).toString('utf8'));
    pos+=46+n+extra+comment;
  }
  return out;
}
test('SEO-11 keeps one canonical page, relevant links and native controls',()=>{
  assert.equal((html.match(/<h1\b/g)||[]).length,1);
  assert.match(html,/<link rel="canonical" href="https:\/\/www\.nullifycv\.com\/blog\/anonymous-cv-template\.html">/);
  assert.match(html,/<a[^>]+href="\/examples\/agency\/anonymous-cv-template\.docx" download data-template-event="anonymous_cv_word_download"/);
  assert.match(html,/<a[^>]+href="\/examples\/agency\/anonymous-cv-example\.docx" download data-template-event="anonymous_cv_example_download"/);
  assert.match(html,/data-copy="anonymous-text" data-template-event="anonymous_cv_copy"/);
  assert.match(html,/<a[^>]+href="\/blog\/anonymised-cv-example\.html" data-template-event="anonymous_cv_example_click"/);
  assert.match(html,/<a[^>]+href="\/" data-template-event="anonymous_cv_tool_click"/);
  assert.match(html,/analytics-filter\.js[\s\S]*_vercel\/insights\/script\.js/);
});
test('Preview is an actual local PNG, with dimensions, alt text and responsive layout',()=>{
  const img = fs.readFileSync(path.join(assets,'anonymous-cv-example-preview.png'));
  assert.deepEqual([...img.subarray(0,8)], [137,80,78,71,13,10,26,10]);
  const tag=html.match(/<img src="\/examples\/agency\/anonymous-cv-example-preview\.png"[^>]+>/)?.[0];
  assert.ok(tag);assert.match(tag,/alt="[^\"]+"/);
  assert.match(tag,new RegExp(`width="${img.readUInt32BE(16)}" height="${img.readUInt32BE(20)}"`));
  assert.match(html,/@media \(max-width: 600px\)[\s\S]*?\.template-preview, \.template-compare \{ grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(html,/<h3>Before<\/h3>[\s\S]*?<h3>After<\/h3>/);
  assert.match(html,/Fictional, manually edited excerpts/);
});
test('Both downloads contain editable Word text and neutral document metadata',()=>{
  for(const name of ['anonymous-cv-template.docx','anonymous-cv-example.docx']){
    const zip=unzip(name),doc=zip.get('word/document.xml'),core=zip.get('docProps/core.xml');
    for(const entry of ['[Content_Types].xml','word/styles.xml','word/document.xml','docProps/core.xml'])assert.ok(zip.has(entry),entry);
    assert.match(zip.get('[Content_Types].xml'),/wordprocessingml\.document\.main\+xml/);
    for(const field of ['Skills matched to the brief','Relevant experience','Qualifications and tools','Practical details'])assert.ok(doc.includes(field));
    assert.doesNotMatch(doc,/<w:(?:drawing|object|ins|del)\b|alex@example\.com/);
    assert.doesNotMatch(zip.get('word/settings.xml'),/<w:documentProtection\b/);
    assert.doesNotMatch(core,/<(?:dc:creator|cp:lastModifiedBy)>[^<]+/);
    for(const [entry,body] of zip){
      assert.doesNotMatch(entry,/vbaProject|comments|customXml/i);
      if(entry.endsWith('.rels'))assert.doesNotMatch(body,/TargetMode="External"/i);
    }
  }
});
test('Blank and filled CV have distinct contents and no actual personal contact data',()=>{
  const blank=unzip('anonymous-cv-template.docx').get('word/document.xml');
  const example=unzip('anonymous-cv-example.docx').get('word/document.xml');
  assert.match(blank,/\[Target role\]/);assert.match(blank,/\[Neutral reference\]/);
  assert.match(example,/CV-024/);assert.match(example,/Operations Supervisor/);
  assert.doesNotMatch(example,/\[Target role\]|\[Neutral reference\]|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
  assert.match(unzip('anonymous-cv-example.docx').get('word/footer1.xml'),/Fictional example/);
});
test('Word and example clicks are distinct payload-free analytics events',()=>{
  const tracked=[...html.matchAll(/<a\b[^>]*data-template-event="([^"]+)"[^>]*>/g)].map(m=>({dataset:{templateEvent:m[1]},addEventListener(type,fn){this[type]=fn;}}));
  const events=[];
  vm.runInNewContext(script,{document:{querySelectorAll:s=>s.startsWith('a[')?tracked:[]},window:{va:(...args)=>events.push(JSON.stringify(args))}});
  assert.equal(events.length,0);
  for(const n of ['anonymous_cv_word_download','anonymous_cv_example_download','anonymous_cv_example_click','anonymous_cv_tool_click']){
    const link=tracked.find(x=>x.dataset.templateEvent===n);assert.ok(link,n);link.click();
  }
  assert.deepEqual(events,['anonymous_cv_word_download','anonymous_cv_example_download','anonymous_cv_example_click','anonymous_cv_tool_click'].map(name=>JSON.stringify(['event',{name}])));
});
