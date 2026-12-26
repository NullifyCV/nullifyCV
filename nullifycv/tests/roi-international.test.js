const test = require('node:test');
const assert = require('node:assert/strict');
const {forecast, currencyCode, routes, summary, report} = require('../roi-calculator.js');
test('break-even volume uses the unrounded per-CV contribution',()=>{
  const r = forecast(100,5,1,35);
  assert.equal(r.breakEven,43);
  assert.equal(r.monthlyThreshold,4);
  assert.equal(r.hours,80);
  assert.equal(r.net,2701);
});
test('exact cost recovery stays at zero with decimal minutes',()=>{
  const r = forecast(25,1.3,1,66);
  assert.equal(r.net,0);
  assert.equal(r.monthlyThreshold,25);
  assert.equal(r.breakEven,300);
});
test('no saving per file means no attainable break-even',()=>{
  for (const values of [[100,1,1,35],[100,1,5,35],[100,5,1,0]]) {
    assert.equal(forecast(...values).breakEven,null);
    assert.equal(forecast(...values).monthlyThreshold,null);
  }
  assert.equal(forecast(0,5,1,35).net,-99);
});
test('currency choice preserves local plan prices and batch routes',()=>{
  for (const [code,symbol] of [['EUR','€'],['GBP','£'],['USD','$']]) {
    const s = summary([100,5,1,35],code);
    assert.equal(s.feeLabel,symbol+'99.00');
    assert.equal(s.month,'6h 40m saved');
    assert.equal(s.netLabel,symbol+'2,701.00');
    for (const href of Object.values(routes(code))) {
      assert.equal(new URL(href,'https://www.nullifycv.com').searchParams.get('currency')||'eur',code.toLowerCase());
    }
    assert.ok(routes(code).start.includes('mode=batch'));
  }
  assert.equal(currencyCode('usd'),'USD');
  assert.equal(currencyCode('JPY'),'EUR');
});
test('business case is self-contained and keeps negative results',()=>{
  const s = summary([100,1,5,35],'GBP');
  const html = report(s);
  assert.ok(html.includes('-£2,899.00'));
  assert.ok(html.includes('80h 0m extra'));
  assert.doesNotMatch(html,/https?:|<script|<iframe|<img|<form/i);
});
test('presets include one licence and reproduce the visible examples',()=>{
  for (const [n,net] of [[25,601],[100,2701],[500,13901]]) {
    assert.equal(forecast(n,5,1,35).net,net);
  }
});
