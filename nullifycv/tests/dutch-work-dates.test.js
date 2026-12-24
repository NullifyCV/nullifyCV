const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const src = read('app.js');
const slice = (a,b) => src.slice(src.indexOf(a),src.indexOf(b));
const ctx=vm.createContext({ TextEncoder,extractDOCXText:async file=>file.text });
vm.runInContext(read('vendor/libphonenumber-js/libphonenumber-max.js'),ctx);
vm.runInContext(slice('const PII_PATTERNS','const $=')+
  slice('const NAME_BLOCKLIST','function showPreview')+
  slice('function countUncoveredPDFTargets','async function batchRun()'),ctx);
const keys={contact:1,name:1,location:1,gradyear:1};
test('Dutch headings never create a name, street or uncovered batch span for a work period',()=>{
  for (const heading of ['Ervaring','Werkervaring','Professionele Ervaring','Relevante Werkervaring',
      'Stageervaring','Projectervaring','Praktijkervaring','Beroepservaring','ERVARING']){
    for (const gap of [' ','\n','\r\n\r\n','\t','\u00a0']){
      const text=heading+gap+'2021 – 2025';
      const targets=[];
      const hits=ctx.scanForPII(text,keys,undefined,t=>targets.push(t),'docx');
      assert.equal(hits.length,0,text);
      assert.equal(targets.length,0,text);
    }
  }
});
test('single-file output keeps month-year and historical employment dates',()=>{
  for (const period of ['1998 - 2003','01-2021 – 03-2025','9/2020 tot heden','12.2018 – heden','januari 2021 - mei 2024','2021']){
    const text='Ada Winter\nErvaring\n'+period+'\nExcel';
    assert.equal(ctx.applyTextRedactions(text,ctx.scanForPII(text,keys)),text.replace('Ada Winter','[NAME NULLIFIED]'));
  }
});
test('Dutch street names ending in ring retain their address targets',()=>{
  for(const street of ['Buitenring 2021','Binnenring 19','Parkring 42A','Noordring 1987','Adres: Ervaring 2021','Ervaring 18']){
    const hits=ctx.scanForPII(street,{contact:1});
    assert.ok(hits.some(p=>p.type==='ADDRESS'),street);
  }
});
test('a PDF heading does not pre-empt the actual name',()=>{
  const items=['Professionele Ervaring','Ada Winter','2021 – 2025'].map((str,i)=>({str,x:40,y:760-i*24,h:12,w:120,pageNum:1}));
  assert.equal(ctx.findNameByPosition(items)[0]?.value,'Ada Winter');
});
test('the DOCX batch retains the timeline while removing contacts and explicit graduation years',async()=>{
  const text='Ada Winter\n\nada@example.org\n\nParkring 17\n\nErvaring\n\n2021 – 2025\n\nClass of 2018';
  const r=await ctx.batchProcessFile({name:'cv.docx',text},keys);
  assert.equal(r.status,'redacted');
  const body=new TextDecoder().decode(r.bytes).split('═'.repeat(42)).at(-1);
  assert.ok(body.includes('Ervaring\n\n2021 – 2025'));
  assert.doesNotMatch(body,/Ada|Winter|@|Parkring|2018/);
});
test('a date alone cannot authorise an otherwise unchanged batch export',async()=>{
  const r=await ctx.batchProcessFile({name:'cv.docx',text:'Ervaring\n2021 – 2025'},{contact:1});
  assert.equal(r.status,'review_required');
  assert.equal(r.bytes,undefined);
});
