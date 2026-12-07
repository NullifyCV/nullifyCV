const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = p => fs.readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
test('ROI events exclude inputs and fire only on valid interaction and CTA',()=>{
 const events=[], nodes={}, listeners={}; let valid=true;
 const node=id=>nodes[id]??=( {valueAsNumber:5,style:{},dataset:{},addEventListener:(type,fn)=>listeners[id+type]=fn,checkValidity:()=>valid} );
 vm.runInNewContext(read('roi-calculator.js'),{document:{getElementById:node},window:{va:(...args)=>events.push(args)},Intl});
 assert.equal(events.length,0); valid=false; listeners['roi-forminput'](); assert.equal(events.length,0);
 valid=true; listeners['roi-forminput'](); listeners['roi-forminput'](); listeners['roi-ctaclick'](); listeners['roi-startclick']();
 assert.equal(JSON.stringify(events),JSON.stringify([['event',{name:'roi_calculator_used'}],['event',{name:'roi_cta_clicked'}],['event',{name:'roi_cta_clicked'}]]));
});
test('ROI page includes analytics and CTA hook',()=>{const html=read('blog/manual-vs-batch-cv-redaction.html');assert.match(html,/id="roi-cta"/);assert.match(html,/id="roi-start" href="\/\?mode=batch">Start batch redacting/);assert.doesNotMatch(html,/>Calculate<\/button>/);assert.match(html,/\/_vercel\/insights\/script.js/);});
test('checkout completion follows verification and storage; batch event follows access guard',()=>{const s=read('success.js'), a=read('app.js').split('async function batchRun()')[1];assert.ok(s.indexOf("track('checkout_completed'")>s.indexOf('localStorage.setItem'));assert.ok(a.indexOf("name:'batch_started'")>a.indexOf('batchRunning = true'));assert.match(read('checkout.js'),/track\('checkout_started'/);});
