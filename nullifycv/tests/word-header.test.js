const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const src = read('app.js');
const slice = (a,b) => src.slice(src.indexOf(a),src.indexOf(b));
const ctx = vm.createContext({ TextEncoder, Blob });
vm.runInContext(read('vendor/libphonenumber-js/libphonenumber-max.js'),ctx);
vm.runInContext(slice('const PII_PATTERNS','const $=') +
  slice('async function readWordNameHeaders','function showPreview') +
  slice('function countUncoveredPDFTargets','async function batchRun()'),ctx);
const lines = (...names)=>names.map(text=>({text,prominent:true}));
const body='Project Manager\n\ncontact@example.invalid\n\nLinora Hub\nExcel';
const processWord = async (rows,text=body,keys={name:1,contact:1})=>{
  ctx.mammoth={extractRawText:async()=>({value:text})};
  ctx.readWordNameHeaders=async()=>{if(!rows) throw Error('unreadable');return rows;};
  return ctx.batchProcessFile({name:'input.docx',arrayBuffer:async()=>new ArrayBuffer(0)},keys);
};
const decode = result=>new TextDecoder().decode(result.bytes);
test('explicit labels and prominent multilingual headers are recognised',()=>{
  for (const name of ['김유진','Esmee van Zilverdam','Léo D’Étang','Elena Prueba Solís','Jade Desrives']) {
    assert.equal(ctx.wordHeaderEvidence(lines(name,name)).name,name);
    assert.equal(ctx.wordHeaderEvidence([{text:'Name: '+name,prominent:false}]).name,name);
  }
  assert.equal(ctx.wordHeaderEvidence([{text:'Anna Lind',prominent:false}]).name,undefined);
});
test('header-only names and unrelated header details are never appended or counted as body masks',async()=>{
  const result=await processWord(lines('Nora Ashvale','Private Recruitment','test-header@example.invalid'));
  assert.equal(result.status,'redacted');
  assert.equal(result.piiDetected,1);
  assert.doesNotMatch(decode(result),/Ashvale|Private Recruitment|@/);
  assert.match(decode(result),/Project Manager[\s\S]*Linora Hub/);
});
test('repeated body occurrences are masked including a whitespace variant',async()=>{
  const result=await processWord(lines('Anna Lind'),body+'\nAnna Lind\nANNA   LIND');
  assert.equal(result.status,'redacted');
  assert.equal(decode(result).match(/\[NAME NULLIFIED\]/g).length,2);
  assert.doesNotMatch(decode(result),/anna|lind/i);
});
test('roles, company headings, unreadable and competing headers require review',async()=>{
  for(const rows of [[],null,lines('Project Manager'),lines('North Recruitment'),lines('Alba Studio GmbH'),lines('Anna Lind','Lena Test')]){
    const r=await processWord(rows);
    assert.equal(r.status,'review_required');
    assert.equal(r.reviewReason,'name_not_confirmed');
    assert.equal(r.bytes,undefined);
  }
});
test('a different body name or residual surname blocks export',async()=>{
  for (const text of ['Eva West\n'+body, body+'\nSigned by Lind',body+'\nAnna']) {
    const r=await processWord(lines('Anna Lind'),text);
    assert.equal(r.status,'review_required');
    assert.equal(r.bytes,undefined);
  }
});
test('header evidence alone never authorises an unchanged file',async()=>{
  const r=await processWord(lines('Anna Lind'),'Project Manager\nExcel');
  assert.equal(r.status,'review_required');
  assert.equal(r.bytes,undefined);
});
test('name opt-out does not read headers or remove names',async()=>{
  const r=await processWord(null,'Anna Lind\n'+body,{contact:1});
  assert.equal(r.status,'redacted');
  assert.match(decode(r),/Anna Lind/);
});
test('single-file matching keeps literal body contents and checks name fragments',()=>{
  const header={name:'Nora Ashvale'}, hits=[];
  const text='Linora Hub\nNora Ashvale';
  ctx.matchWordHeader(text,hits,header);
  const output=ctx.applyTextRedactions(text,hits);
  assert.equal(output,'Linora Hub\n[NAME NULLIFIED]');
  assert.equal(ctx.wordHeaderResidual(output,header),false);
  assert.equal(ctx.wordHeaderResidual(output+'\nAshvale',header),true);
});
