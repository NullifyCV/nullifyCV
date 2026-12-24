const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const read = file => require('node:fs').readFileSync(path.join(__dirname,'..',file),'utf8');
const markets = {nl:'nl',de:'de',es:'es',fi:'fi',fr:'fr',se:'sv',kr:'ko',ca:'en-CA',uk:'en-GB'};
function launch(locale,currency) {
  const elements = {}, events = [];
  const node = () => ({
    children:[], append(...children){this.children.push(...children);},
    replaceChildren(...children){this.children=children;},
    addEventListener(){}, setAttribute(k,v){this[k]=v;},
    showModal(){this.open=true;}, close(){this.open=false;},
    querySelector:key=>get(key),
    querySelectorAll:()=>['.sc-paper h3','.sc-paper p','.sc-skills'].map(get)
  });
  const get = id => elements[id] ||= node();
  const search = '?currency='+currency+'&demoLang='+locale;
  const context = vm.createContext({
    document:{getElementById:get,createElement:node},
    location:{search,hash:'#sample-cv',pathname:'/'},
    history:{replaceState(a,b,url){assert.equal(url,'/'+search);}},
    window:{va:(event,data)=>events.push(JSON.stringify(data))}
  });
  const app = read('app.js');
  vm.runInContext(read('vendor/libphonenumber-js/libphonenumber-max.js'),context);
  vm.runInContext(app.slice(app.indexOf('const PII_PATTERNS'),app.indexOf('const $='))+
    app.slice(app.indexOf('const NAME_BLOCKLIST'),app.indexOf('function showPreview')),context);
  vm.runInContext(read('sample-cv.js'),context);
  return {get,events,context};
}
test('Nine localized demo links preserve currency and leave the primary button intact',()=>{
  for(const [country,lang] of Object.entries(markets)){
    const page=read(country+'.html');
    const currency=({uk:'gbp',kr:'usd',ca:'usd'})[country] || 'eur';
    assert.ok(page.includes('href="/?currency='+currency+'&amp;demoLang='+lang+'#sample-cv"'));
    assert.equal((page.match(/#sample-cv/g)||[]).length,1);
    assert.ok(page.includes('class="lp-btn-primary"'));
  }
});
test('All localized samples run the scanner and toggle without sending sample details',()=>{
  for (const [market,lang] of Object.entries(markets)){
    const {get,events}=launch(lang,({uk:'gbp',kr:'usd',ca:'usd'})[market]||'eur');
    assert.equal(get('sample-cv').lang,lang);
    assert.ok(get('sample-cv').open);
    const lines=get('.sc-fields').children;
    const original=lines.map(n=>n.textContent);
    assert.equal(original[0],'Jordan Rivera');
    assert.equal(get('sample-toggle').disabled,false);
    get('sample-toggle').onclick();
    assert.ok(lines.every(n=>n.className==='sc-hidden'));
    assert.ok(!get('sample-note').textContent.includes('#'));
    get('sample-toggle').onclick();
    assert.deepEqual(lines.map(n=>n.textContent),original);
    assert.deepEqual(events,['{"name":"demo_started"}','{"name":"demo_completed"}']);
  }
});
test('Unknown locales fall back to English and Dutch scanner errors disable redaction',()=>{
  const fallback=launch('constructor','usd');
  assert.match(fallback.get('sample-note').textContent,/3 details detected/);
  const {get,context}=launch('nl','eur');
  get('sample-close').onclick();
  context.scanForPII=()=>[];
  get('sample-open').onclick();
  assert.equal(get('sample-toggle').disabled,true);
  assert.match(get('sample-note').textContent,/niet beschikbaar/);
});
