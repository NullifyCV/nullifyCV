const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const src = fs.readFileSync(require('node:path').join(__dirname,'..','app.js'),'utf8');
const single = src.slice(src.indexOf('let _redactedPdfBytes='), src.indexOf('async function go()'));
function setup(){
  const files = [];
  let i = 0;
  const ctx=vm.createContext({
    currentFile:{name:'PRIVATE-山田.jordan@example.org.pdf'}, redactedText:'Skills: Excel',
    currentMode:'standard', auditData:null, detectedPII:[], Blob,
    window:{crypto:{randomUUID:()=> (++i).toString(16).padStart(8,'0')+'-abcd-4000-8000-0123456789ab'}},
    document:{createElement:()=>({click(){files.push({name:this.download,blob:this.href});}})},
    URL:{createObjectURL:b=>b},setTimeout:()=>{}
  });
  vm.runInContext(single+';singleExport={file:currentFile,changed:true}',ctx);
  return {files,ctx,run:code=>vm.runInContext(code,ctx)};
}
test('PDF, repeat download and audit share a neutral reference per run',async()=>{
  const {files,run}=setup();
  run('_redactedPdfBytes=new Uint8Array([37,80,68,70]);downloadRedactedPDF();downloadRedactedPDF();dlAudit()');
  assert.match(files[0].name,/^CV-[A-F0-9]{12}-redacted\.pdf$/);
  assert.equal(files[1].name,files[0].name);
  const ref=files[0].name.split('-redacted')[0];
  assert.equal(files[2].name,ref+'-audit.json');
  assert.equal(JSON.parse(await files[2].blob.text()).file,ref);
  run('singleExport={file:currentFile,changed:true};downloadRedactedPDF()');
  assert.notEqual(files[3].name,files[0].name);
});
test('DOCX text and PDF text fallback omit source filenames and retain content',async()=>{
  const {files,run,ctx}=setup();
  run('downloadRedactedPDF()');
  ctx.currentFile.name='PRIVATE-山田.jordan@example.org.docx';
  run('downloadRedactedText()');
  for(const file of files){
    assert.match(file.name,/^CV-[A-F0-9]{12}-redacted\.txt$/);
    const body=await file.blob.text();
    assert.doesNotMatch(body,/Original file|PRIVATE|山田|example.org/);
    assert.equal(body, "Skills: Excel");
  }
});
test('Both processing branches use neutral audit IDs and fallback never uses the original',()=>{
  const flow=src.slice(src.indexOf('async function go()'),src.indexOf('}catch(err){',src.indexOf('async function go()')));
  assert.equal((flow.match(/file:singleExportName\(\)/g)||[]).length,3);
  assert.doesNotMatch(single,/currentFile\.name/);
  const {ctx,files,run}=setup();
  ctx.window.crypto=undefined;
  run('downloadRedactedText()');
  assert.equal(files[0].name,'CV-redacted.txt');
});

test('Unchanged and stale runs cannot download by hand',()=>{
  const {files,run}=setup();
  run('singleExport.changed=false; downloadRedactedText(); _redactedPdfBytes=new Uint8Array([1]); downloadRedactedPDF()');
  run('singleExport.changed=true; currentFile={}; downloadRedactedPDF(); _redactedPdfBytes=null; downloadRedactedText()');
  assert.equal(files.length,0);
});

for (const [input,reason] of [
  ['Café','no_redactions_applied'],
  ['ada@example.test\nbroken@','text_target_not_covered'],
  ['ada@example.test\nCafé',null]
]) {
  test('Single Word export • '+(reason||'verified UTF-8 output'),async()=>{
    const {ctx,files,run}=setup();
    const nodes={},events=[];
    const noop=()=>{};
    Object.assign(ctx,{
      currentFile:{name:'PRIVATE.docx'}, $:id=>nodes[id]??={classList:{add:noop,remove:noop},style:{}},
      clearError:noop,setStatus:noop,showError:noop,showPreview:noop,showPIIList:noop,
      setReprocessAvailable:noop,slp:noop,extractDOCXText:async()=>input,
      getActiveKeys:()=>({contact:true}),matchWordHeader:noop,wordHeaderResidual:()=>false,
      scanForPII(text,keys,items,record){
        if(!text.includes('ada@example.test')) return [];
        record({start:0,end:16});
        return [{type:'EMAIL',value:'ada@example.test'}];
      },
      setTimeout:(fn,delay)=>{if(delay===400)fn()}
    });
    ctx.window.va=(_,data)=>events.push(data.name);
    run(src.slice(src.indexOf('function verifyBatchTextRedactions'),src.indexOf('async function batchProcessFile')));
    run(src.slice(src.indexOf('async function go()'),src.indexOf("document.addEventListener('DOMContentLoaded'",src.indexOf('async function go()'))));
    await run('go()');
    run('downloadRedactedText()');
    if(reason){
      assert.equal(files.length,0);
      assert.equal(ctx.auditData.status,'review_required');
      assert.equal(ctx.auditData.review_reason,reason);
      assert.equal(ctx.auditData.items_nullified,0);
      assert.deepEqual(events,[]);
    }else{
      assert.equal(files.length,2);
      for(const file of files) assert.equal(await file.blob.text(),'[EMAIL NULLIFIED]\nCafé');
      assert.equal(ctx.auditData.processing_engine,'mammoth@1.6.0');
      assert.equal(events.filter(n=>n==='single_redacted_export_started').length,1);
    }
  });
}
