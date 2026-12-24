const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const src = read('app.js');
const slice = (a,b) => src.slice(src.indexOf(a),src.indexOf(b));
const ctx = vm.createContext({ TextEncoder, extractDOCXText: async f => f.text });
vm.runInContext(read('vendor/libphonenumber-js/libphonenumber-max.js'),ctx);
vm.runInContext(slice('const PII_PATTERNS','const $=') +
  slice('const NAME_BLOCKLIST','function showPreview') +
  slice('function countUncoveredPDFTargets','async function batchRun()'),ctx);
const phone = text => Array.from(ctx.hybridPhoneMatches(text),s=>text.slice(s.start,s.end));
const address='test42@example.invalid';
const numbers=['202 555 0143','613 555 0197','07700 900123','030 23125 082',
  '06 39 98 00 43','600 000 002','010 0000 0137','06 0000 0122','040 000 0123','070 000 00 23'];
test('national phone spans cover grouped numbers in the full international table set',()=>{
  for (const number of numbers) {
    for(const sep of [' ',' | ','\t','\n\n\n\n','\r\n\r\n']) {
      const text=address+sep+number+'\nExcel';
      assert.deepEqual(phone(text),[number],text);
    }
  }
});
test('reversed cells, repeated values and non-breaking spaces preserve original spans',()=>{
  for(const number of ['613 555 0189','06\u00a039\u00a098\u00a000\u00a011','600\u202f000\u202f010']){
    const text=number+' • '+address+'\n\n'+address+' '+number;
    assert.deepEqual(phone(text),[number,number]);
  }
});
test('job dates and grouped IDs do not become local contacts from a nearby email',()=>{
  for(const line of ['Project ID: 202 555 0111','202 555 0111 EUR','2020 - 2025','ISO 9001',
    'Employee ID: 600 000 001','Account number: 010 0000 0011','600 000 001 projects']){
    assert.deepEqual(phone(address+'\n'+line),[],line);
  }
  assert.deepEqual(phone(address+'\nExperience\n600 000 001'),[]);
  assert.deepEqual(phone('600 000 001'),[]);
  assert.deepEqual(phone(address+'\n'.repeat(5)+'600 000 001'),[]);
});
test('DOCX customer copy removes complete local numbers including postcode overlaps',async()=>{
  for(const num of numbers){
    const text='Anna Lind\n'+address+'\n\n\n\n'+num+'\nSQL\nProject ID: 8700000001';
    const result=await ctx.batchProcessFile({name:'table.docx',text},{name:1,location:1,contact:1});
    assert.equal(result.status,'redacted',num);
    const body=new TextDecoder().decode(result.bytes).split('═'.repeat(42)).at(-1).trim();
    assert.match(body,/^\[NAME NULLIFIED\]\n\[EMAIL NULLIFIED\]\n{4}\[PHONE NULLIFIED\]\nSQL\nProject ID: 8700000001$/);
  }
});
test('an isolated uncertain number still prevents customer export',async()=>{
  const text='Anna Lind\n'+address+'\nExperience\n600 000 001';
  const result=await ctx.batchProcessFile({name:'table.docx',text},{name:1,contact:1});
  assert.equal(result.status,'review_required');
  assert.equal(result.bytes,undefined);
});
test('contact opt-out also applies to national table matches',()=>{
  const hits=ctx.scanForPII(address+' 600 000 001',{name:1});
  assert.equal(hits.some(h=>h.type==='PHONE'),false);
});
test('numeric email handles remain separate from the preceding phone cell',()=>{
  const text='600 000 002 12345@example.invalid';
  assert.deepEqual(phone(text),['600 000 002']);
});
test('currency values with telephone-like grouping stay out of automatic phone masks',async()=>{
  for (const value of ['EUR 202 555 0111','202 555 0111 GBP','€202 555 0111']){
    assert.deepEqual(phone(value),[]);
    const r=await ctx.batchProcessFile({name:'resume.docx',text:address+'\n'+value},{contact:1});
    assert.equal(r.status,'review_required');
    assert.equal(r.bytes,undefined);
  }
});
