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

test('Given names in profile text require review without creating a mask',async()=>{
  for(const name of ['Emma Janssen','Lotte de Boer','Jörg Müller','Jean-Luc Petit']){
    const first=name.split(' ')[0];
    const text=name+'\n\n'+first+' speaks Dutch.\n\nhello@example.test';
    const result=await processWord([],text);
    assert.equal(result.status,'review_required');
    assert.equal(result.bytes,undefined);
    assert.equal(result.reviewReason,'text_target_not_covered');
    const hits=ctx.scanForPII(text,{name:1,contact:1},undefined,undefined,'docx');
    assert.ok(!hits.some(h=>h.value===first));
  }
});

test('Plain Word header is a review signal only, including for single-file checks',()=>{
  const header=ctx.wordHeaderEvidence([{text:'Emma Janssen',prominent:false}]);
  assert.equal(header.name,undefined);
  const targets=[];
  ctx.reviewSignals('Emma speaks Dutch.',[],header,{name:1},targets,false);
  assert.ok(targets.some(t=>t.start===0 && t.end===4));
});

test('Given-name check respects existing coverage, token boundaries and disabled targets',async()=>{
  const result=await processWord([],'Emma Janssen\n\nEmma@example.test\n\nEmmanuel leads the team.');
  assert.equal(result.status,'redacted');
  assert.match(decode(result),/Emmanuel/);
  const targets=[];
  ctx.reviewSignals('Emma speaks Dutch.',[{type:'NAME',value:'Emma Janssen'}],null,{contact:1},targets,false);
  assert.equal(targets.length,0);
});

test('PDF name spans require actual mask coverage even when another occurrence is covered',()=>{
  const text='Emma Janssen\nEmma speaks Dutch.';
  const targets=[],hits=[{type:'NAME',value:'Emma Janssen'}];
  ctx.reviewSignals(text,hits,null,{name:1},targets,false);
  const items=[0,13].map((start,i)=>({sourceStart:start,sourceEnd:start+(i?4:12),pageNum:1,x:10,y:100-i*40,w:100,h:14,maskCoordinatesSupported:true}));
  assert.ok(ctx.countUncoveredPDFTargets(text,items,targets,[items[0]])>0);
  assert.equal(ctx.countUncoveredPDFTargets(text,items,targets,items),0);
});

test('Possessive, joined, unaccented, middle, surname and user name variants require review',async()=>{
  for(const [name,line] of [
    ['Emma Janssen',"Emma's experience covers retail."],['Emma Janssen','Emma’s experience covers retail.'],
    ['Emma Janssen','An Emma-led project.'],['Emma Janssen','Emmas Erfahrung umfasst Einkauf.'],
    ['Emma Janssen',"Le profil d'Emma est solide."],['Emma Janssen','Ms Janssen speaks Dutch.'],
    ['Emma Janssen','Portfolio: emma_janssen'],['Emma Sophie Janssen','Sophie speaks Dutch.'],
    ['Jean-Luc Petit','Jean speaks French.'],['Jörg Müller','Jorg speaks German.']]){
    const result=await processWord([],name+'\n\n'+line+'\n\nhello@example.test');
    assert.equal(result.status,'review_required',line);
    assert.equal(result.bytes,undefined,line);
  }
});

test('Ordinary words, particles and covered addresses do not trigger the name check',async()=>{
  for(const [name,line] of [
    ['Emma Young','Led a young team.'],['Lotte de Boer','Ervaring in de horeca.'],
    ['Emma Janssen','Emmanuel leads the team.'],['Emma Janssen','Contact: emma.janssen@example.test']]){
    const result=await processWord([],name+'\n\n'+line+'\n\nhello@example.test');
    assert.equal(result.status,'redacted',line);
  }
  for(const text of ['The Hague','Personal Statement','Bright Recruitment'])
    assert.equal(ctx.wordHeaderEvidence([{text,prominent:false}]).reviewNames.length,0);
});

test('Name parts in a link are checked only when links are a selected target',async()=>{
  const text='Emma Janssen\n\nlinkedin.com/in/emma-janssen\n\nhello@example.test';
  assert.equal((await processWord([],text)).status,'redacted');
  const covered=await processWord([],text,{name:1,contact:1,urls:1});
  assert.equal(covered.status,'redacted');
  assert.doesNotMatch(decode(covered),/emma|janssen/i);
  assert.ok(ctx.nameRemnants(text,['Emma Janssen']).some(t=>text.slice(t.start,t.end)==='emma'));
  assert.ok(!ctx.nameRemnants(text,['Emma Janssen'],[],false).some(t=>text.slice(t.start,t.end)==='emma'));
});

test('A blocked file names the visible word on screen without adding it to the audit reason',async()=>{
  const r=await processWord([],"Emma Janssen\n\nEmma's profile. Ms Janssen leads. EMMA.\n\nhello@example.test");
  assert.equal(r.status,'review_required');
  assert.deepEqual([...r.nameWords],['Emma','Janssen']);
  assert.equal(r.reviewReason,'text_target_not_covered');
  assert.match(ctx.nameReviewMessage(r.nameWords),/"Emma", "Janssen"\. No file was exported/);
  const audit=src.slice(src.indexOf('const auditEntry = {'),src.indexOf("if (result.status === 'redacted') {"));
  assert.doesNotMatch(audit,/nameWords|profileLink/);
});

test('Visible profile links warn, removed and unrelated links do not',async()=>{
  const run=(line,keys)=>processWord([],'Emma Janssen\n\n'+line+'\n\nhello@example.test',keys);
  for(const line of ['linkedin.com/in/emma-janssen','https://www.linkedin.com/in/ej2019','github.com/emmajanssen']){
    const r=await run(line);
    assert.equal(r.status,'redacted',line);
    assert.equal(r.profileLinkVisible,true,line);
  }
  assert.equal((await run('linkedin.com/in/emma-janssen',{name:1,contact:1,urls:1})).profileLinkVisible,false);
  assert.equal((await run('example.test/portfolio')).profileLinkVisible,false);
  assert.equal((await run('Excel')).profileLinkVisible,false);
});
