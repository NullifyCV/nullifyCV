const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const run = context => vm.runInNewContext(read('analytics-filter.js'),context);
test('filter precedes Vercel on all tracked pages including checkout return', () => {
  const found = [];
  for (const f of [...fs.readdirSync(root), ...fs.readdirSync(path.join(root,'blog')).map(n=>'blog/'+n)]) {
    if (!/\.html?$/i.test(f)) continue;
    const s = read(f);
    if (!s.includes('/_vercel/insights/script.js')) continue;
    assert.ok(s.includes('<script src="/analytics-filter.js"') && s.indexOf('/analytics-filter.js') < s.indexOf('/_vercel/insights/script.js'),f);
    found.push(f);
  }
  assert.ok(found.includes('index.html') && found.includes('success.html'));
  assert.doesNotMatch(read('analytics-settings.html'),/insights\/script/);
});
test('internal flag suppresses pageviews, queued and later events; toggling restores normal behaviour', () => {
  let value = 'true';
  const queued = ['event',{name:'checkout_completed'}];
  const window = {vaq:[queued]};
  run({window,localStorage:{getItem:k=>k==='nullifycv_internal'?value:null}});
  const [[type,filter],next] = window.vaq;
  assert.equal(type,'beforeSend');
  assert.equal(next,queued);
  for (const event of [{type:'pageview'},{type:'event',payload:queued[1]}]) {
    value = 'true'; assert.equal(filter(event),null);
    value = null; assert.equal(filter(event),event);
  }
});
test('unavailable storage preserves ordinary visitor behaviour', () => {
  const window = {};
  run({window});
  const event = {type:'pageview'};
  assert.equal(window.vaq[0][1](event),event);
});
test('settings opt in and out locally without touching other storage keys', () => {
  const values = new Map([['licence','untouched']]);
  const nodes = {};
  const document = {getElementById:id=>nodes[id]={addEventListener(k,f){this[k]=f;}}};
  const localStorage = {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  vm.runInNewContext(read('analytics-settings.js'),{document,localStorage,window:{addEventListener(){}}});
  nodes.exclude.click();
  assert.equal(values.get('nullifycv_internal'),'true');
  nodes.restore.click();
  assert.deepEqual([...values],[['licence','untouched']]);
});
