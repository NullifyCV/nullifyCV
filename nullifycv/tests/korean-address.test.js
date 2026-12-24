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
const keys={contact:1};
test('Korean street and locality remain a single literal span in PDF and Word',()=>{
  for(const line of ['구름길16 /서울특별시 종로구','구름길 26 / 서울특별시 종로구',
    '주소：달빛로 11-2 ／ 부산광역시 해운대구','가람길 7 | 경기도 수원시',
    '구름길 26, 105호, 서울특별시\u00a0종로구','별빛로 8; 강원특별자치도 평창군']){
    const text='  '+line+'  \n업무 경험\n2021 – 2025';
    const targets=[];
    const hits=ctx.scanForPII(text,keys,undefined,t=>targets.push(t));
    assert.ok(hits.some(h=>h.type==='ADDRESS' && h.value===line),line);
    assert.ok(targets.some(t=>text.slice(t.start,t.end)===line));
    assert.ok(ctx.scanForPII(text,keys).some(h=>h.value===line));
  }
});
test('Korean locality handling cannot consume unrelated CV content',()=>{
  for(const line of ['서울특별시 종로구','2021 / 서울특별시 종로구','구름길 16 / 업무 경험',
    '구름길 16 / 서울특별시 종로구 개발자','구름길 16 / 서울특별시 종로구 / 2024',
    '구름길 16 / 서울특별시 종로구 a@example.org','Buitenring 14 / 서울특별시 종로구'])
    assert.equal(ctx.internationalAddressLine(line),false,line);
});
test('Word removes repeated Korean addresses without losing work dates',async()=>{
  const line='구름길 26 / 서울특별시 종로구';
  const text=[line,'업무 경험','2021 – 2025',line].join('\n\n');
  const r=await ctx.batchProcessFile({name:'cv.docx',text},keys);
  assert.equal(r.status,'redacted');
  const out=Buffer.from(r.bytes).toString();
  assert.doesNotMatch(out,/구름길|서울특별시|종로구/);
  assert.match(out,/업무 경험\s+2021 – 2025/);
});
test('unverified trailing text still prevents batch export',async()=>{
  const text='demo@example.org\n구름길 26 / 서울특별시 종로구 / 확인 필요';
  const r=await ctx.batchProcessFile({name:'cv.docx',text},keys);
  assert.equal(r.status,'review_required');
  assert.equal(r.bytes,undefined);
});
test('contact opt-out does not create Korean address targets',()=>{
  const line='구름길 26 / 서울특별시 종로구';
  assert.equal(ctx.scanForPII(line,{}).some(h=>h.type==='ADDRESS'),false);
});
