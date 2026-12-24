const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto, createHash } = require('node:crypto');
const { TextEncoder } = require('node:util');
const src = fs.readFileSync(require('node:path').join(__dirname,'..','success.js'),'utf8');
const marker = id => 'ncv_purchase_event_v1_'+createHash('sha256').update(id).digest('hex');
function locks(){
 const pending = new Map();
 return {request(key,fn){const work=(pending.get(key)||Promise.resolve()).then(fn); pending.set(key,work.catch(()=>{}));return work;}};
}
async function activate({id='cs_test_A',store=new Map(),events=[],lock,plan='annual',verified=true,failMarker=false,failLicence=false,throwAnalytics=false,noCrypto=false,late=false,noAnalytics=false}={}){
 const nodes=new Map();const node=key=>{if(!nodes.has(key))nodes.set(key,{textContent:'',href:'',appendChild(){}});return nodes.get(key);};
 const pending={token:'fictional-token',digest:'fictional-cv-digest',workflow_id:'fake-workflow'};
 const payload={plan,workflow_id:pending.workflow_id,expires:0};const location={pathname:'/success.html',search:'?session_id='+id};
 const window={ncvCheckoutSession:id,ncvPending:async()=>pending};
 if(!noAnalytics)window.va=(type,body)=>{if(throwAnalytics)throw new Error('test analytics failure');events.push([type,body]);};
 const receiver=window.va;
 if(late)delete window.va;
 const lifecycle=late?{readyState:'interactive',addEventListener(type,fn){
  if(type==='DOMContentLoaded'){window.va=receiver;fn();}
 }}:{};
 await vm.runInNewContext(src,{window,location,URLSearchParams,TextEncoder,crypto:noCrypto?undefined:webcrypto,navigator:{locks:lock},document:{...lifecycle,querySelector:node,getElementById:node,createElement:node},history:{replaceState(){location.search='';}},localStorage:{getItem:k=>store.get(k)??null,setItem(k,v){if(failMarker&&k.startsWith('ncv_purchase_event_v1_')||failLicence&&!k.startsWith('ncv_purchase_event_v1_'))throw new Error('Storage failure');store.set(k,v);}},fetch:async()=>({ok:verified,json:async()=>verified?{payload,signature:'fictional-signature'}:{error:'payment_not_paid'}})});
 return {store,events,heading:node('.success-title').textContent,url:node('go-btn').href};
}
const names = events=>events.map(e=>e[1].name);
test('same verified checkout counts only once even if original return URL is opened again',async()=>{
 const store=new Map(),events=[];await activate({store,events});const again=await activate({store,events});
 assert.deepEqual(names(events),['checkout_completed','purchase_completed']);assert.equal(again.heading,'Your access is ready.');assert.equal(store.get(marker('cs_test_A')),'1');
 assert(!JSON.stringify(events).includes('cs_test_A'));assert(!JSON.stringify(events).includes('fictional'));assert(!JSON.stringify([...store.keys()]).includes('cs_test_A'));
 assert.deepEqual(JSON.parse(JSON.stringify(events[1][1])),{name:'purchase_completed',plan:'annual_batch'});
});
test('distinct checkout sessions are independent; single plan remains document-specific',async()=>{
 const store=new Map(),events=[];await activate({id:'cs_test_A',store,events});const single=await activate({id:'cs_test_B',store,events,plan:'single'});
 assert.equal(names(events).filter(n=>n==='purchase_completed').length,2);assert.equal(events[3][1].plan,'single_file');assert.equal(single.url,'/?activated=1&reprocess=1');assert(store.has('ncv_single_licences'));
});
test('concurrent tabs sharing Web Locks count the same verified checkout once',async()=>{
 const store=new Map(),events=[],lock=locks();await Promise.all([activate({store,events,lock}),activate({store,events,lock})]);assert.deepEqual(names(events),['checkout_completed','purchase_completed']);
});
test('failed verification or licence storage does not create purchase marker or event',async()=>{
 for(const opts of [{verified:false},{failLicence:true}]){const r=await activate(opts);assert(!r.store.has(marker('cs_test_A')));assert.deepEqual(names(r.events),['purchase_activation_failed']);}
});
test('marker storage failure skips tracking but leaves verified access ready',async()=>{
 const r=await activate({failMarker:true});assert.equal(r.heading,'Your access is ready.');assert(r.store.has('ncv_licence_v2'));assert.equal(r.events.length,0);
});
test('analytics exception cannot downgrade successful activation or retry a marked purchase',async()=>{
 const r=await activate({throwAnalytics:true});assert.equal(r.heading,'Your access is ready.');assert(r.store.has(marker('cs_test_A')));const retry=await activate({store:r.store});assert.equal(retry.events.length,0);assert.equal(retry.heading,'Your access is ready.');
});
test('missing crypto or analytics skips measurement, never access',async()=>{
 for(const opts of [{noCrypto:true},{noAnalytics:true}]){const r=await activate(opts);assert.equal(r.heading,'Your access is ready.');assert(!r.store.has(marker('cs_test_A')));assert.equal(r.events.length,0);}
});
test('deferred analytics after activation still counts only once',async()=>{
 const store=new Map(),events=[];
 for(let i=0;i<2;i++)await activate({late:true,store,events});
 assert.deepEqual(events.map(e=>e[1].name),['checkout_completed','purchase_completed']);
});
test('blocked deferred analytics leaves licence available and marker unset',async()=>{
 const r=await activate({late:true,noAnalytics:true});
 assert.equal(r.heading,'Your access is ready.');
 assert(!r.store.has(marker('cs_test_A')));
 assert.equal(r.events.length,0);
});
