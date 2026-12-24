const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=f=>fs.readFileSync(require('node:path').join(__dirname,'..',f),'utf8');
const src=read('app.js');
const slice=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b));
const page={page:1,width:600,height:800,simple:true,ops:{paintImageXObject:1}};
const photo={pageNum:1,x:40,y:640,w:44,h:48,source:'direct'};
function fixture(){
  const c=vm.createContext({});
  vm.runInContext(slice('function portraitCandidate','function cropImageThumbnail')+
    slice('function batchImagePlan','async function batchRun()'),c);
  c.extractPDFData=async()=>({text:'example',items:[],numPages:1,images:[photo],pageOpCounts:[page]});
  c.scanForPII=()=>[];
  c.findPIIPositions=()=>[{}];
  c.countUncoveredPDFTargets=()=>0;
  c.run=enabled=>c.batchProcessFile({name:'one.pdf'},{photos:1},enabled);
  return c;
}
test('batch image masking requires explicit selection even in photo modes',async()=>{
  assert.doesNotMatch(read('index.html').match(/<input[^>]*id="batch-mask-images"[^>]*>/)[0],/checked/);
  const c=fixture();
  for (const v of [undefined,false,'true']) assert.equal((await c.run(v)).reviewReason,'pdf_image_review');
});
test('small top portrait suggested in picker, wide raster is not a portrait',()=>{
  const c=fixture(),banner={...photo,w:220};
  assert.deepEqual([...c.filterToLikelyPhotos([photo,banner],1).kept],[photo]);
  assert.equal(c.batchImagePlan([page],[banner]).portraits,0);
});
test('missing, repeated, nested, patterned and grouped draws fail closed',()=>{
  const c=fixture();
  for(const ops of [{},{paintImageXObject:2},{paintImageXObjectRepeat:1},{paintImageMaskXObject:1},
    {paintInlineImageXObjectGroup:1},{...page.ops,paintFormXObjectBegin:1},{...page.ops,beginGroup:1},
    {...page.ops,op_999:1},{...page.ops,setFillColorN:1},{...page.ops,beginAnnotation:1}])
    assert.equal(c.batchImagePlan([{...page,ops}],[photo]),null);
});
test('unsupported geometry and oversized or invalid boxes stay out',()=>{
  const c=fixture();
  assert.equal(c.batchImagePlan([{...page,simple:false}],[photo]),null);
  for (const b of [{x:-1},{x:NaN},{y:780},{w:Infinity},{w:5},{pageNum:2},{source:'form'},{w:500,h:600,y:0}])
    assert.equal(c.batchImagePlan([page],[{...photo,...b}]),null);
});
test('coverage must match each page, not just totals',()=>{
  const c=fixture(),p2={...page,page:2};
  assert.equal(c.batchImagePlan([page,p2],[photo,photo]),null);
  assert.equal(c.batchImagePlan([page,p2],[photo,{...photo,pageNum:2}]).portraits,1);
});
test('renderer must confirm all masks, including nonportrait images',async()=>{
  const c=fixture();
  c.buildRedactedPDF=async()=>[1];
  assert.equal((await c.run(true)).bytes,undefined);
  c.buildRedactedPDF=async()=>{throw Error('canvas unavailable')};
  assert.equal((await c.run(true)).status,'review_required');
  c.buildRedactedPDF=async(a,b,images,d,ok)=>{assert.equal(images[0],photo);ok();return [1]};
  const r=await c.run(true);
  assert.equal(r.imagesNullified,1);
  assert.equal(r.portraitCandidates,1);
  assert.equal(r.status,'redacted');
});
test('image masking never bypasses text verification',async()=>{
  const c=fixture();
  c.countUncoveredPDFTargets=()=>1;
  assert.equal((await c.run(true)).reviewReason,'pdf_target_not_covered');
});
test('a single nonblack pixel blocks image confirmation',async()=>{
  const c=fixture();
  const pdfPage={getViewport:({scale})=>({width:600*scale,height:800*scale}),render:()=>({promise:Promise.resolve()})};
  c.pdfjsLib={getDocument:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>pdfPage})})};
  c.PDFLib={PDFDocument:{create:async()=>({embedJpg(){},addPage:()=>({drawImage(){}}),save:async()=>[1]})}};
  c._dataUrlToBytes=()=>[1];
  let bad=true,verified=false;
  c.document={createElement:()=>({toDataURL:()=>'',getContext:()=>({fillRect(){},getImageData(x,y,w,h){
    const data=new Uint32Array(w*h).fill(0xff000000);
    if(bad)data[data.length-1]|=1;
    return {data:new Uint8Array(data.buffer)};
  }})})};
  vm.runInContext(slice('async function buildRedactedPDF','function _dataUrlToBytes'),c);
  const build=()=>c.buildRedactedPDF(new Uint8Array(2),[],[photo],undefined,()=>{verified=true});
  await assert.rejects(build(),/Uncovered image/);
  assert.equal(verified,false);
  bad=false;
  await build();
  assert.equal(verified,true);
});
