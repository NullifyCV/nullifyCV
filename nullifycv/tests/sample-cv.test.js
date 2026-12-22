const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname,'..',f),'utf8');

function fixture(hash = '') {
  const events = [], nodes = {};
  const element = () => ({
    children: [], append(...args) { this.children.push(...args); },
    addEventListener(key, fn) { this[key] = fn; },
    showModal() { this.open = true; }, close() { this.open = false; },
    classList: { contains: () => true },
    querySelector: () => nodes.fields,
    querySelectorAll: () => [{ textContent:'Operations coordinator' },{ textContent:'Coordinated scheduling and inventory across three sites. Cut order delays by 18%.' },{ textContent:'Workforce planning · Excel · Logistics' }]
  });
  const get = id => nodes[id] ||= element();
  get('fields');
  const app = read('app.js');
  const scanner = app.slice(app.indexOf('const PII_PATTERNS'),app.indexOf('const $=')) +
    app.slice(app.indexOf('const NAME_BLOCKLIST'),app.indexOf('function showPreview'));
  const ctx = vm.createContext({
    document: { getElementById:get, createElement:element },
    window: { va(action, data) { events.push([action, JSON.stringify(data)]); } },
    location:{hash,pathname:'/',search:'?currency=usd'},
    history:{replaceState(a,b,url){assert.equal(url,'/?currency=usd');}}
  });
  vm.runInContext(read('vendor/libphonenumber-js/libphonenumber-max.js'),ctx);
  vm.runInContext(scanner,ctx);
  vm.runInContext(read('sample-cv.js'),ctx);
  return {get,events,ctx};
}

test('Sample uses the scanner, preserves selected visibility and counts only accepted uploads', () => {
  const {get,events,ctx} = fixture('#sample-cv');
  const toggle = get('sample-toggle');
  const values = () => get('fields').children.map(n => n.textContent);
  assert.equal(toggle.disabled,false);
  toggle.onclick();
  assert.deepEqual(values(),['Name hidden','Email hidden','Phone hidden']);
  toggle.onclick();
  assert.equal(values()[0],'Jordan Rivera');
  const name = get('sample-options').children[0].children[0];
  name.checked = false;
  name.onchange();
  toggle.onclick();
  assert.deepEqual(values(),['Jordan Rivera','Email hidden','Phone hidden']);
  const file = {name:'private.pdf'};
  get('fi').change({target:{files:[file]}});
  assert.equal(events.length,2);
  ctx.currentFile = file;
  get('drop').drop({dataTransfer:{files:[file]}});
  get('fi').change({target:{files:[file]}});
  assert.deepEqual(events,['demo_started','demo_completed','demo_to_real_upload']
    .map(name => ['event',JSON.stringify({name})]));
});

test('Demo tolerates blocked analytics and disables redaction when scanner fails', () => {
  const {get,ctx} = fixture();
  ctx.window.va = () => { throw Error(); };
  get('sample-open').onclick();
  get('sample-toggle').onclick();
  assert.equal(get('fields').children[0].textContent,'Name hidden');
  get('sample-close').onclick();
  ctx.scanForPII = () => [];
  get('sample-open').onclick();
  assert.equal(get('sample-toggle').disabled,true);
  assert.match(get('sample-note').textContent,/unavailable/);
});
