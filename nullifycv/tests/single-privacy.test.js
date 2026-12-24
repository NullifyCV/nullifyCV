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
  vm.runInContext(single+';singleExport={file:currentFile}',ctx);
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
  run('singleExport={file:currentFile};downloadRedactedPDF()');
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
    assert.match(body,/Skills: Excel/);
  }
});
test('Both processing branches use neutral audit IDs and fallback never uses the original',()=>{
  const flow=src.slice(src.indexOf('async function go()'),src.indexOf('}catch(err){',src.indexOf('async function go()')));
  assert.equal((flow.match(/file:singleExportName\(\)/g)||[]).length,2);
  assert.doesNotMatch(single,/currentFile\.name/);
  const {ctx,files,run}=setup();
  ctx.window.crypto=undefined;
  run('downloadRedactedText()');
  assert.equal(files[0].name,'CV-redacted.txt');
});
