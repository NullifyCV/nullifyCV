const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','candidate-register.js'),'utf8');
function fixture(ready=true,fail=false) {
  const button={},info={},downloads=[],parts={};
  class Zip {
    file(key,value){ parts[key]=value; }
    async generateAsync(){ if(fail) throw Error(); return {}; }
  }
  const ctx={window:{},JSZip:Zip,document:{getElementById:id=>id==='batch-register-btn'?button:info}};
  vm.runInNewContext(source,ctx);
  const files=Array.from({length:100},(_,i)=>({file:'Same & <name>.pdf',status:'redacted',
    export_file:'CV-'+String(i+1).padStart(3,'0')+'-redacted.pdf',pii_detected:3,unresolved_target_count:0}));
  files[0]={file:'=1+1.pdf',status:'review_required'};
  files[1]={file:'Error.docx',status:'error'};
  ctx.window.ncvRegister.bind({batch_id:'ABC12345',timestamp:'2026-12-24',files},ready,(_,name)=>downloads.push(name));
  return {button,info,downloads,sheet:()=>parts['xl/worksheets/sheet1.xml']};
}
test('100 rows, duplicate names, safe literal filenames and exact ZIP mapping',async()=>{
  const f=fixture(); await f.button.onclick();
  const xml=f.sheet();
  assert.equal((xml.match(/<row /g)||[]).length,103);
  assert.match(xml,/autoFilter ref="A3:G103"/);
  assert.match(xml,/Same &amp; &lt;name&gt;/);
  assert.match(xml,/=1\+1.pdf/); assert.doesNotMatch(xml,/<f[ >]/);
  assert.match(xml,/Review required/); assert.match(xml,/Failed/);
  assert.doesNotMatch(xml,/CV-00[12]-/);
  assert.match(xml,/CV-037-redacted.pdf/);
  assert.match(xml,/CV-100-redacted.pdf/);
  assert.deepEqual(f.downloads,['NullifyCV_INTERNAL_ABC12345.xlsx']);
});
test('No client filenames if ZIP failed',async()=>{
  const f=fixture(false); await f.button.onclick();
  assert.doesNotMatch(f.sheet(),/CV-037/);
  assert.match(f.sheet(),/ZIP unavailable/);
});
test('Stale register cannot download after reset',async()=>{
  const f=fixture(); const pending=f.button.onclick(); f.button.onclick=null;
  await pending; assert.equal(f.downloads.length,0);
});
test('Spreadsheet failure leaves JSON fallback and permits retry',async()=>{
  const f=fixture(true,true); await f.button.onclick();
  assert.match(f.info.textContent,/JSON/); assert.equal(f.button.disabled,false);
  assert.equal(f.downloads.length,0);
});
