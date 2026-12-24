const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const src = read('app.js');
const slice = (a,b) => src.slice(src.indexOf(a),src.indexOf(b));
const standard = {name:1,contact:1,location:1,gradyear:1};
function fixture() {
  const ctx = vm.createContext({ TextEncoder, extractDOCXText: async f => f.text });
  vm.runInContext(read('vendor/libphonenumber-js/libphonenumber-max.js'),ctx);
  vm.runInContext(slice('const PII_PATTERNS','const $=') +
    slice('const NAME_BLOCKLIST','function showPreview') +
    slice('function countUncoveredPDFTargets','async function batchRun()'),ctx);
  ctx.process = (text, keys=standard) => ctx.batchProcessFile({name:'test.docx',text},keys);
  return ctx;
}
test('PDF name detection handles particles, typography and Hangul before the role',()=>{
  const ctx = fixture();
  for (const name of ['Sanne van der Linden','Luc D’Arcy','Zoë De Lange','김민준','Åsa Öberg','María López García','Naam: Anna de Wit']) {
    const items = [name,'Project Manager'].map((str,i)=>({str,pageNum:1,x:40,y:740-i*24,w:180,h:16}));
    assert.equal(ctx.findNameByPosition(items)[0]?.value,name.replace('Naam: ',''),name);
  }
});
test('DOCX name replacements keep the job title and work years',async()=>{
  const ctx = fixture();
  for (const name of ['Ana del Valle','김지수','Jules D’Étang','Lars van den Berg']) {
    const r=await ctx.process(name+'\nOperations Analyst\nWerkervaring\n2023 – 2026\n'+name);
    assert.equal(r.status,'redacted');
    const text=new TextDecoder().decode(r.bytes);
    assert.ok(!text.includes(name));
    assert.match(text,/Operations Analyst\nWerkervaring\n2023 – 2026/);
  }
});
test('no export when the only heading is a job title and name is selected',async()=>{
  const ctx=fixture();
  const text='Project Manager\nexample@example.invalid';
  const r=await ctx.process(text);
  assert.equal(r.status,'review_required');
  assert.equal(r.reviewReason,'name_not_confirmed');
  assert.equal(r.bytes,undefined);
  assert.equal((await ctx.process(text,{contact:1})).status,'redacted');
});
test('independent screening catches uncovered contact fragments without returning bytes',async()=>{
  const ctx=fixture();
  for(const fragment of ['contact@\n\ninvalid-domain','10 rue Indigo, ???','가상로 87, ???','010 0000 0011','Testgatan 77, ???','87 Sample Rd, ???']) {
    const r=await ctx.process('Anna van Vliet\n'+fragment);
    assert.equal(r.status,'review_required',fragment);
    assert.equal(r.bytes,undefined);
  }
});
test('fully covered contacts and technical identifiers are not blanket blocked',async()=>{
  const ctx=fixture();
  const r=await ctx.process('Pieter de Wit\nuser@example.invalid\nProefstraat 87\nProject ID: 8700000001\n2022-2025');
  assert.equal(r.status,'redacted');
  const text=new TextDecoder().decode(r.bytes);
  assert.doesNotMatch(text,/Pieter|example.invalid|Proefstraat/);
  assert.match(text,/8700000001\n2022-2025/);
});
test('PDF with an unmatched address stays out of the renderer',async()=>{
  const ctx=fixture();
  const item={pageNum:1,x:15,y:300,w:55,h:12,maskCoordinatesSupported:true,sourceStart:0,sourceEnd:9,str:'Anna Lutz'};
  ctx.extractPDFData=async()=>({text:'Anna Lutz\nTestgatan 12',items:[item],images:[],numPages:1,pageOpCounts:[{page:1,ops:{showText:1}}]});
  ctx.findPIIPositions=()=>[item];
  const r=await ctx.batchProcessFile({name:'test.pdf'},standard);
  assert.equal(r.status,'review_required');
  assert.equal(r.bytes,undefined);
});
test('previously blocked complete street lines can pass only after masking',async()=>{
  const ctx=fixture();
  for (const address of ['10 rue Indigo','가상로 87','Testgatan 77','87 Sample Rd']) {
    const r=await ctx.process('Anna van Vliet\n'+address+'\nExcel');
    assert.equal(r.status,'redacted',address);
    assert.equal(new TextDecoder().decode(r.bytes).split('═'.repeat(42)).at(-1).trim(),
      '[NAME NULLIFIED]\n[ADDRESS NULLIFIED]\nExcel',address);
  }
});
test('international addresses with unit, label, accents and postal suffixes retain exact offsets',async()=>{
  const ctx=fixture();
  for (const address of [
    'Adres: Nieuwe Marktstraat 19-A, 1234 AB Teststad',
    '412 North Cedar Street, Apt 7, Portland, OR 97201',
    '8 Finch Close, London SW1A 1AA',
    '24 Pine Avenue, Toronto ON M5V 2T6',
    'Anschrift: Große Lindenstraße 16b, 10115 Berlin',
    'Adresse : 15 bis avenue des Érables, 69002 Lyon',
    'Calle del Río, 42, 3º B, 28001 Madrid',
    'Osoite: Esimerkkikatu 14 B 9, 00100 Helsinki',
    'Åkervägen 2, 114 28 Stockholm',
    '주소: 서울특별시 강남구 예시로 31-2, 401호'
  ]) {
    const text='Ada Winter\r\n  '+address+'  \r\nExcel';
    const targets=[];
    const hits=ctx.scanForPII(text,standard,null,t=>targets.push(t));
    assert.ok(hits.some(h=>h.type==='ADDRESS' && h.value===address),address);
    assert.ok(targets.some(t=>text.slice(t.start,t.end)===address),address);
    const r=await ctx.process(text);
    assert.equal(r.status,'redacted',address);
    const body=new TextDecoder().decode(r.bytes).split('═'.repeat(42)).at(-1);
    assert.equal(body.trim(),'[NAME NULLIFIED]\r\n  [ADDRESS NULLIFIED]  \r\nExcel',address);
  }
});
test('contact setting is respected and repeated addresses remain separate targets',()=>{
  const ctx=fixture();
  const address='72 Lake Road';
  const text=address+'\nExcel\n'+address;
  assert.equal(ctx.scanForPII(text,{location:1}).length,0);
  const targets=[];
  ctx.scanForPII(text,{contact:1},null,t=>targets.push(t));
  assert.deepEqual(targets.map(t=>t.start),[0,text.lastIndexOf(address)]);
});
test('work history, identifiers and technical phrases are not street addresses',()=>{
  const ctx=fixture();
  for(const line of ['Werkervaring\n2023 – 2026','Project ID: 8700000001','2019 - 2022 Road Manager',
    'Administratie 2023','Operations Analyst','SAP • SQL','Route planning 2024','2024 Project Roadmap',
    'ISO 9001','Project delivery 24','2023 – 2026     /     Office Manager']) {
    assert.equal(ctx.scanForPII(line,{contact:1}).some(x=>x.type==='ADDRESS'),false,line);
  }
});
test('a Korean street joined by PDF extraction keeps its script and cannot match a bare number',()=>{
  const ctx=fixture();
  vm.runInContext(slice('function findPIIPositions(', '/* ── True PDF redaction'),ctx);
  const items=['가상로87','87'].map((str,i)=>({str,pageNum:1,x:40,y:740-i*130,w:80,h:16}));
  const hits=ctx.scanForPII('가상로87\n87',{contact:1},items);
  const boxes=ctx.findPIIPositions(items,hits);
  assert.ok(boxes.length);
  assert.ok(boxes.every(b=>b.y>700));
});
test('Swedish achievement percentages are preserved beside an address',async()=>{
  const ctx=fixture();
  const achievement='Vi minskade väntetiden med 24 %.';
  const r=await ctx.process('Anna Lind\nÅkervägen 2\n'+achievement);
  assert.equal(r.status,'redacted');
  assert.ok(new TextDecoder().decode(r.bytes).includes(achievement));
});
test('a separate unit and postal line are redacted only in address context',async()=>{
  const ctx=fixture();
  const r=await ctx.process('Anna Lind\n12 Birch Road\n\nFlat 3\n\nLondon SW1A 1AA\nSQL');
  assert.equal(r.status,'redacted');
  const body=new TextDecoder().decode(r.bytes);
  assert.doesNotMatch(body,/Birch|Flat 3|London|SW1A/);
  assert.ok(body.includes('SQL'));
  assert.equal(ctx.scanForPII('Flat 3\nLondon SW1A 1AA',{contact:1}).length,0);
});
test('unverified postal continuation cannot leave in a batch',async()=>{
  const ctx=fixture();
  const r=await ctx.process('Anna Lind\n12 Birch Road\n12345 ???');
  assert.equal(r.status,'review_required');
  assert.equal(r.bytes,undefined);
});
test('DOCX paragraph break after @ preserves literal offsets in single and batch output',async()=>{
  const ctx=fixture();
  for(const raw of ['contact@\n\nexample.invalid','Zoë+hr@  \r\n \r\n\texample.invalid','창작@\n\nexample.invalid']){
    const text='Skills\n\n  E-mail: '+raw+'  \n\nExcel';
    const targets=[];
    const hits=ctx.scanForPII(text,{contact:1},undefined,t=>targets.push(t),'docx');
    assert.equal(hits.length,1);
    assert.equal(hits[0].value,raw);
    assert.equal(targets.length,1);
    assert.equal(text.slice(targets[0].start,targets[0].end),raw);
    const expected=text.replace(raw,'[EMAIL NULLIFIED]');
    assert.equal(ctx.applyTextRedactions(text,hits),expected);
    const result=await ctx.process(text,{contact:1});
    assert.equal(result.status,'redacted');
    assert.ok(new TextDecoder().decode(result.bytes).endsWith(expected));
  }
});
test('DOCX paragraph break before @ requires a contact label',async()=>{
  const ctx=fixture();
  const ok=await ctx.process('Contact: alice\n\n@example.invalid',{contact:1});
  assert.equal(ok.status,'redacted');
  assert.ok(new TextDecoder().decode(ok.bytes).endsWith('Contact: [EMAIL NULLIFIED]'));
  for(const bad of ['Skills\n\n@example.invalid','user@\n\nexample.invalid and notes','user@\n\n\nexample.invalid','user@\n\n@site.invalid']){
    const r=await ctx.process('Anna Lind\n'+bad);
    assert.equal(r.status,'review_required',bad);
    assert.equal(r.bytes,undefined);
  }
});
test('paragraph bridging is isolated from PDF, ordinary scanner and contact opt-out',()=>{
  const ctx=fixture(),text='alice@\n\nexample.invalid';
  for(const [keys,items,format] of [[{contact:1},[],undefined],[{contact:1},undefined,undefined],[{},undefined,'docx']]){
    assert.equal(ctx.scanForPII(text,keys,items,undefined,format).length,0);
  }
});
test('repeated Word paragraphs produce two targets and one distinct value',async()=>{
  const ctx=fixture(),raw='person@\n\nexample.invalid',text=raw+'\n\n'+raw;
  const targets=[];
  const hits=ctx.scanForPII(text,{contact:1},undefined,t=>targets.push(t),'docx');
  assert.equal(hits.length,1);
  assert.deepEqual(targets.map(t=>t.start),[0,raw.length+2]);
  const r=await ctx.process(text,{contact:1});
  assert.equal(r.status,'redacted');
  assert.ok(new TextDecoder().decode(r.bytes).endsWith('[EMAIL NULLIFIED]\n\n[EMAIL NULLIFIED]'));
});
