const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require('node:path').join(__dirname,'..','app.js'),'utf8');
function setup() {
  const events=[], timers=[];
  const ctx=vm.createContext({
    Blob, URL, currentFile:{name:'PRIVATE.pdf'}, detectedPII:[],redactedText:'example',
    window:{va:(event,data)=>events.push(JSON.stringify(data))},
    setTimeout:(fn,ms)=>ms===400 ? timers.push(fn) : fn(),
    document:{createElement:()=>({click(){}})}
  });
  vm.runInContext(source.slice(source.indexOf('let _redactedPdfBytes='),source.indexOf('function dlAudit')),ctx);
  const exec=code=>vm.runInContext(code,ctx);
  const queue=changed=>exec('queueSingleExport(singleExport={file:currentFile},'+changed+')');
  return {ctx,events,timers,queue,exec};
}
test('Changed text counts once per run without filenames or copied text',()=>{
  const {events,timers,queue,exec}=setup();
  queue(true);
  timers.shift()();
  exec('downloadRedactedText()');
  assert.deepEqual(events,['{"name":"single_redacted_export_started"}']);
  queue(false);
  timers.shift()();
  assert.equal(events.length,1);
});
test('Stale timer, failed click and disabled analytics',()=>{
  const {ctx,events,timers,queue}=setup();
  queue(true);
  ctx.currentFile=null;
  timers.shift()();
  ctx.currentFile={name:'new.docx'};
  queue(true);
  ctx.document.createElement=()=>({click(){throw Error('blocked')}});
  assert.throws(timers.shift(),/blocked/);
  assert.equal(events.length,0);
  ctx.window.va=()=>{throw Error('analytics blocked')};
  ctx.document.createElement=()=>({click(){}});
  queue(true);
  timers.shift()();
});
test('Only a successful PDF build with an on-page mask qualifies',async()=>{
  const {ctx,exec,events,queue,timers}=setup();
  ctx.PDFLib={PDFDocument:{create:async()=>({embedJpg(){},addPage:()=>({drawImage(){}}),save:async()=>new Uint8Array([1])})}};
  const page={getViewport:({scale})=>({width:200*scale,height:200*scale}),render:()=>({promise:Promise.resolve()})};
  ctx.pdfjsLib={getDocument:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>page})})};
  ctx.document.createElement=()=>({getContext:()=>({fillRect(){}}),toDataURL:()=>'',click(){}});
  ctx._dataUrlToBytes=()=>new Uint8Array([1]);
  exec(source.slice(source.indexOf('async function buildRedactedPDF'),source.indexOf('function _dataUrlToBytes')));
  for (const x of [500,20]) {
    let painted=false;
    ctx.bytes=await ctx.buildRedactedPDF(new Uint8Array([1]),[{pageNum:1,x,y:10,w:20,h:10}],[],()=>{painted=true});
    assert.equal(painted,x===20);
    exec('_redactedPdfBytes=bytes');
    queue(painted);
    timers.shift()();
    exec('downloadRedactedPDF()');
  }
  assert.equal(events.length,1);
});

test('A visible profile link waits for the download button instead of saving automatically',()=>{
  const {ctx,events,timers,exec}=setup();
  let message='';
  ctx.showError=m=>{message=m;};
  exec("queueSingleExport(singleExport={file:currentFile},true,['linkedin.com/in/fictional'])");
  assert.equal(timers.length,0);
  assert.match(message,/linkedin\.com\/in\/fictional.*before you download/);
  exec('downloadRedactedText()');
  assert.deepEqual(events,['{"name":"single_redacted_export_started"}']);
});
