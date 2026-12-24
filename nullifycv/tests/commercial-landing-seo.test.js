const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const us = read('us.html');
const agency = read('cv-redaction-for-staffing-agencies.html');
const blog = read('blog/redact-cv-client-submission.html');
const scripts = html => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);

test('US landing retains canonical, localized product routes and clear plan terms', () => {
  assert.match(us, /rel="canonical" href="https:\/\/www\.nullifycv\.com\/us\.html"/);
  assert.match(us, /hreflang="en-US"/);
  assert.match(us, /<h1[^>]*>Resume redaction software for recruiters<\/h1>/);
  for (const href of ['/?currency=usd', '/?currency=usd#sample-cv', '/?offer=single&amp;currency=usd#drop', '/pro.html?currency=usd', '/cv-redaction-for-staffing-agencies.html?currency=usd']) {
    assert.ok(us.includes('href="' + href + '"'), href);
  }
  assert.match(us, /\$4\.99/);
  assert.match(us, /\$99/);
  assert.match(us, /Renews annually until canceled/);
});

test('US copy describes review limits and accurate export types without unverified guarantees', () => {
  assert.match(us, /not a certification or guarantee of compliance/);
  assert.match(us, /cannot prevent a direct hire or guarantee a placement fee/);
  assert.match(us, /Uncertain exports may be blocked/);
  assert.match(us, /optional image masking/);
  assert.match(us, /DOCX exports are plain-text files/);
  assert.doesNotMatch(us, /EEOC-aligned|all location signals|nothing is retained or cached|File author metadata|disparate impact litigation/i);
});

test('US click tracking queues only named CTA events and never prevents navigation', () => {
  const names = [...us.matchAll(/data-us-event="([^"]+)"/g)].map(m => m[1]);
  assert.equal(names.length, 6);
  assert.equal(new Set(names).size, names.length);
  const links = names.map(name => ({
    dataset: { usEvent: name },
    addEventListener(type, cb) { assert.equal(type, 'click'); this.click = cb; }
  }));
  const window = {};
  vm.runInNewContext(scripts(us).find(s => s.includes('a[data-us-event]')), {
    window, document: { querySelectorAll: () => links }
  });
  assert.equal(window.vaq, undefined);
  for (const link of links) link.click();
  assert.equal(JSON.stringify(window.vaq.map(a => Array.from(a))),
    JSON.stringify(names.map(name => ['event', { name }])));
  window.va = () => { throw Error('Analytics unavailable'); };
  assert.doesNotThrow(() => links[0].click());
});

test('agency purchase routes retain selected currencies and sample assets', () => {
  const routes = [...agency.matchAll(/<a\b[^>]*>/g)]
    .map(m => m[0]).filter(a => a.includes('data-keep-currency'))
    .map(a => ({ href: new URL(a.match(/href="([^"]+)"/)[1], 'https://www.nullifycv.com').href }));
  for (const currency of ['usd', 'gbp', 'eur']) {
    const links = routes.map(l => ({...l}));
    const nodes = {};
    const select = { value: '037', add() {}, addEventListener() {} };
    vm.runInNewContext(scripts(agency).find(s => s.includes('const agencyCurrency')), {
      URL, URLSearchParams, location:{search:'?currency='+currency},
      Option: function(){},
      document:{
        querySelectorAll:()=>links,
        getElementById(id){return id==='ag-ref'?select:(nodes[id]??={});}
      }
    });
    const paid = links.filter(a => a.href.includes('/pro.html#') || a.href.includes('/pro.html?') || a.href.includes('offer=single'));
    assert.equal(paid.length, 3);
    for(const a of paid) {
      const u = new URL(a.href);
      assert.equal(u.searchParams.get('currency'),currency==='eur'?null:currency);
      assert.ok(['#plans','#drop'].includes(u.hash));
    }
    assert.equal(nodes['ag-price'].textContent, ({usd:'$',gbp:'£',eur:'€'})[currency]+'99');
  }
  for(const name of ['fictional-cv-before.pdf','fictional-cv-after.pdf','fictional-customer-batch.zip','fictional-register.xlsx']) {
    assert.ok(agency.includes('/examples/agency/'+name));
  }
  assert.match(agency, /agency_hero_pro_click/);
  assert.match(agency, /agency_single_plan_click/);
});

test('client submission CTA title overrides blog body heading color', () => {
  assert.match(blog, /\.blog-body \.blog-cta h3\s*\{[^}]*color:\s*#fff;/);
});
