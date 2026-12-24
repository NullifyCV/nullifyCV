const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const src = read('app.js');
const slice = (a,b) => src.slice(src.indexOf(a),src.indexOf(b));
function setup(){
  const ctx=vm.createContext({ TextEncoder,extractDOCXText:async f=>f.text });
  vm.runInContext(read('vendor/libphonenumber-js/libphonenumber-max.js'),ctx);
  vm.runInContext(slice('const PII_PATTERNS','const $=')+
    slice('const NAME_BLOCKLIST','function showPreview')+
    slice('function countUncoveredPDFTargets','async function batchRun()'),ctx);
  ctx.checkPdf=async(pageOpCounts,images=[],photos=0)=>{
    ctx.extractPDFData=async()=>({numPages:2,pageOpCounts,images,text:'name@example.org',items:[]});
    ctx.scanForPII=()=>{throw Error('must stop before scanner or export')};
    const r=await ctx.batchProcessFile({name:'input.pdf'},{contact:1,photos});
    assert.equal(r.status,'review_required');
    assert.equal(r.bytes,undefined);
    assert.equal(r.piiDetected,null);
    return r;
  };
  return ctx;
}
test('image operations on later pages block both modes even with no detected box',async()=>{
  const ctx=setup();
  for(const op of ['paintImageXObject','paintInlineImageXObjectGroup','paintImageXObjectRepeat',
    'paintImageMaskXObjectGroup','paintSolidColorImageMask','paintJpegXObject']){
    for(const photos of [0,1]){
      const r=await ctx.checkPdf([{page:1,ops:{showText:2}},{page:2,ops:{[op]:3}}],[],photos);
      assert.equal(r.reviewReason,'pdf_image_review');
      assert.equal(r.imagePaintOps,3);
    }
  }
});
test('partial, missing and out-of-order PDF inspections cannot pass',async()=>{
  const ctx=setup();
  for(const pages of [undefined,[],[{page:1,ops:{}}],[{page:2,ops:{}},{page:1,ops:{}}],[{page:1,ops:{}},{page:2}]]){
    assert.equal((await ctx.checkPdf(pages)).reviewReason,'pdf_image_check_incomplete');
  }
});
test('image bounds independently trigger a hold',async()=>{
  const r=await setup().checkPdf([{page:1,ops:{}},{page:2,ops:{}}],[{w:12,h:9,pageNum:2}]);
  assert.equal(r.reviewReason,'pdf_image_review');
});
test('location separators preserve the literal address in both single and batch detection',async()=>{
  const ctx=setup();
  for (const sep of [' / ','/',' ／ ',' | ',' • ',' · ','; ', ', ']){
    const address='16 Foxglove Close'+sep+'London SW1A 2AA';
    const text='Office Manager\n'+address+'\nExcel';
    const targets=[];
    const hits=ctx.scanForPII(text,{contact:1},undefined,t=>targets.push(t));
    assert.ok(targets.some(t=>text.slice(t.start,t.end)===address));
    assert.equal(ctx.applyTextRedactions(text,hits),'Office Manager\n[ADDRESS NULLIFIED]\nExcel');
    const result=await ctx.batchProcessFile({name:'uk.docx',text},{contact:1});
    assert.equal(result.status,'redacted',address);
    assert.ok(new TextDecoder().decode(result.bytes).endsWith('Office Manager\n[ADDRESS NULLIFIED]\nExcel'));
  }
});
test('apartment numbers and street abbreviations survive separator parsing',()=>{
  const ctx=setup();
  for(const addr of ['12/3 Spring Road / Leeds LS1 2AB','C/ Mayor 7 / 28001 Madrid',
    'Finkenstraße 4/2 / 10437 Berlin','42 Maple Avenue | Toronto ON M4B 1B3']){
    assert.ok(ctx.internationalAddressLine(addr),addr);
  }
  for(const raw of ['2021 / 2024','2022 • Portfolio','Office Manager | SAP','24/7 service desk','Project ID: 12574']){
    assert.equal(ctx.internationalAddressLine(raw),false);
  }
});
test('unverified street or postal remainder stays outside the ZIP',async()=>{
  const ctx=setup();
  for(const line of ['14 Elm Close ~ Unknown','Unparsed district SW1A 2AA','15 Green Terrace >> ???','Unknown block K1A 0B1']){
    const r=await ctx.batchProcessFile({name:'test.docx',text:'demo@example.org\n'+line},{contact:1});
    assert.equal(r.status,'review_required',line);
    assert.equal(r.bytes,undefined);
  }
});
