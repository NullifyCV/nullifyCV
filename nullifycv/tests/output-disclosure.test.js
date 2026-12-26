const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const home = read('index.html'), pro = read('pro.html'), app = read('app.js');
function before(html, start, end) {
  const i = html.indexOf(start), j = html.indexOf(end, i);
  assert.ok(i >= 0 && j > i, start + ' before ' + end);
  return html.slice(i,j);
}
function formats(html) {
  assert.match(html,/export-note/);
  assert.match(html,/PDF.*(?:page images|image-based).*without searchable text/i);
  assert.match(html,/DOCX.*plain text.*\.txt.*without Word formatting/i);
}
test('Both file pickers explain exports before file selection',()=>{
  formats(before(home,'id="drop"','id="fi"'));
  formats(before(home,'id="batch-drop"','id="batch-fi"'));
  assert.match(home,/verified TXT copy/);
});
test('Formats are visible before upgrade, direct annual purchase and Pro choices',()=>{
  formats(before(home,'id="upgrade-modal"','ncvStartCheckout'));
  formats(before(home,'class="pro-box"','ncvStartCheckout'));
  formats(before(pro,'id="plans"','class="ncv-prices"'));
  assert.match(before(pro,'class="annual-plan"','ncvStartCheckout'),/Image-based PDF or plain TXT for DOCX/);
});
test('All ten markets disclose outputs above the paid cards',()=>{
  for(const market of ['ca','de','es','fi','fr','kr','nl','se','uk','us']){
    const part=before(read(market+'.html'),'class="export-note"',market==='us'?'class="us-plans"':'class="plan-grid"');
    for(const word of ['PDF','DOCX','.txt','Word']) assert.ok(part.includes(word),market+' '+word);
  }
});
test('Review limits also apply to promotion and glossary copy',()=>{
  const text=[home,pro,app,read('about.html'),read('glossary.html')].join(' ');
  assert.doesNotMatch(text,/bias-free|remove prestige bias|screening removes bias|files never leave|not even for a millisecond/i);
  assert.match(text,/cannot eliminate bias/i);
});
test('Recruiter guides avoid unsupported percentages and obsolete PDF instructions',()=>{
  const guides=['blind-hiring-guide-hr-teams','cv-anonymisation-for-recruiters','how-to-remove-pii-from-resume','gdpr-hiring-hr-guide'].map(f=>read('blog/'+f+'.html')).join(' ');
  assert.doesNotMatch(guides,/50% more callbacks|25-46%|original with black redaction bars|only skills-relevant content reaches|no files are ever uploaded/i);
});
test('Single and batch audit engine names match the linked distribution versions',()=>{
  const version=read('pdfjs-loader.mjs').match(/vendor\/pdfjs-([\d.]+)\//)[1];
  const pdfLib=home.match(/pdf-lib@([\d.]+)\//)[1];
  const mammoth=home.match(/mammoth@([\d.]+)\//)[1];
  const engine=vm.runInNewContext(before(app,'function exportEngine','// Independent review signals')+';exportEngine',{window:{pdfjsLib:{version}}});
  assert.equal(engine(true),'pdf.js@'+version+' + pdf-lib@'+pdfLib);
  assert.equal(engine(false),'mammoth@'+mammoth);
  assert.match(app,/processing_engine:exportEngine\(true\)/);
  assert.match(app,/processing_engine:exportEngine\(false\)/);
  assert.match(app,/processing_engine: exportEngine\(.*file.name/);
});
