const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname,'..','cv-redaction-for-staffing-agencies.html'),'utf8');
const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m=>m[1]);
function view(currency) {
  const events=[], nodes={}, links=[];
  for(const match of html.matchAll(/<a ([^>]+)>/g)){
    const attrs=match[1], url=attrs.match(/href="([^"]+)"/);
    if(!url) continue;
    links.push({href:new URL(url[1],'https://www.nullifycv.com').href,
      keep:attrs.includes('data-keep-currency'),dataset:{agencyEvent:attrs.match(/data-agency-event="([^"]+)"/)?.[1]},
      addEventListener(type,fn){this[type]=fn;}});
  }
  const doc={
    querySelectorAll:sel=>links.filter(l=>sel.includes('currency')?l.keep:l.dataset.agencyEvent),
    getElementById:id=>nodes[id]??={options:[],add(opt){this.options.push(opt.value);},addEventListener(k,f){this[k]=f;}}
  };
  const ctx=vm.createContext({URL,URLSearchParams,document:doc,location:{search:'?currency='+currency},
    Option:function(label,value){this.value=value;},window:{va:(event,data)=>events.push(JSON.stringify(data))}});
  for(const code of scripts) vm.runInContext(code,ctx);
  return {nodes,events,links};
}
test('Fictional register preserves reference numbers and excludes failed and review files',()=>{
  const {nodes,events}=view('eur');
  const select=nodes['ag-ref'];
  assert.equal(select.options.length,100);
  assert.equal(select.value,'037');
  for(let i=1;i<=100;i++){
    const id=String(i).padStart(3,'0');
    assert.equal(select.options[i-1],id);
    select.value=id;select.change();
    assert.equal(nodes['ag-source'].textContent,'Sample_'+i+'.pdf');
    assert.equal(nodes['ag-client'].textContent,[5,10].includes(i)?'Not included in ZIP':'CV-'+id+'-redacted.pdf');
  }
  assert.equal(events.length,0);
});
test('Agency demo and Pro retain currency and anchors',()=>{
  for(const [code,symbol] of Object.entries({eur:'€',usd:'$',gbp:'£'})){
    const {nodes,links}=view(code);
    assert.equal(nodes['ag-price'].textContent,symbol+'99');
    for(const [event,hash] of [['agency_demo_click','#sample-cv'],['agency_pro_click','#plans'],['agency_hero_pro_click','#plans'],['agency_single_plan_click','#drop']]){
      const url=new URL(links.find(l=>l.dataset.agencyEvent===event).href);
      assert.equal(url.hash,hash);
      assert.equal(url.searchParams.get('currency'),code==='eur'?null:code);
    }
  }
});
test('Agency clicks send only event names and keep the analytics filter',()=>{
  const {events,links}=view('usd');
  const tracked=links.filter(l=>l.dataset.agencyEvent);
  assert.deepEqual(tracked.map(l=>l.dataset.agencyEvent).sort(), [
    'agency_primary_cta_click',
    'agency_demo_click',
    'agency_hero_pro_click',
    'agency_sample_before_download',
    'agency_sample_after_download',
    'agency_sample_zip_download',
    'agency_register_download_click',
    'agency_single_plan_click',
    'agency_pro_click',
    'agency_roi_click'
  ].sort());
  for(const link of tracked) link.click();
  assert.deepEqual(events,tracked.map(l=>JSON.stringify({name:l.dataset.agencyEvent})));
  assert.match(html,/analytics-filter\.js[\s\S]*_vercel\/insights\/script\.js/);
  assert.match(html,/fictional-register\.xlsx"[^>]*download/);
});
