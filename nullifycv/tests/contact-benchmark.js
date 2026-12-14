// Synthetic detection-only benchmark; no network or candidate data.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const ctx = vm.createContext({console,libphonenumber:{findPhoneNumbersInText:(text,options)=>require('../vendor/libphonenumber-js/libphonenumber-max.js').findPhoneNumbersInText(text,{...options})}});
vm.runInContext(source.slice(source.indexOf('const PII_PATTERNS='), source.indexOf('const $=')) + '\n' + source.slice(source.indexOf('function hybridPhoneMatches('), source.indexOf('function applyTextRedactions(')), ctx);
const cases=[];
function add(group,type,value,prefix='',suffix='') { cases.push({group,type,value,text:prefix+value+suffix}); }
for(let i=0;i<30;i++) add('regular email','EMAIL',`fixture${i}@example.test`,'Email: ');
for(let i=0;i<30;i++) add('complex email','EMAIL',[`first.last+${i}@sub.example.test`,`o'fixture${i}@example.test`,`fixture!${i}@example.test`,`fixture${i}@example.technology`,`fixture_${i}@example.test`][i%5],'Email: ');
// Number strings are synthetic format probes, not verified assigned numbers. Never dial.
const intl=['+31 6 0000 0000','+44 7700 900000','+49 151 00000000','+33 6 00 00 00 00','+32 470 00 00 00','+41 79 000 00 00','+1 202 555 0100','+34 600 000 000'];
for(let i=0;i<40;i++) add('international phone','PHONE',intl[i%8],['Phone: ','Tel: ','Mobile: ','Contact: ',''][Math.floor(i/8)]);
const formats=['(202) 555-0100','202.555.0100','0031 6 0000 0000','+31 (0)6 0000 0000','06-00000000','020 000 0000'];
for(let i=0;i<30;i++) add('phone formats','PHONE',formats[i%6],['Phone: ','Tel: ','Mobile: ','Contact: ',''][Math.floor(i/6)]);
for(let i=0;i<30;i++) {const v=[`fixture${i}@\nexample.test`,`fixture${i}\n@example.test`,'+44 7700\n900000','06 0000\n0000','+1 202\n555 0100'][i%5];add('multiline',i%5<2?'EMAIL':'PHONE',v,'Contact: ');}
const negatives=['KvK: 12345678','Project ID: 1234567890','Invoice: 2025550100','ISBN: 9781234567890','Employment: 2020 - 2024','Budget: 1234567890 EUR','Serial: 0000000000','Version: 1.2.3.4'];
for(let i=0;i<40;i++) cases.push({group:'negative',type:null,value:null,text:negatives[i%8]+['','\nSkills','\nExperience','\nEducation','\nProjects'][Math.floor(i/8)]});
const groups={};const failures=[];
for(const c of cases){const hits=ctx.scanForPII(c.text,{contact:1}).filter(x=>['EMAIL','PHONE'].includes(x.type));const norm=s=>s.replace(/\s+/g,' ').trim();const exact=c.type?hits.some(h=>h.type===c.type&&norm(h.value)===norm(c.value)):false;const extra=hits.filter(h=>!c.type||h.type!==c.type||norm(h.value)!==norm(c.value)).length;const g=groups[c.group]??={cases:0,tp:0,fn:0,fp:0,clean:0};g.cases++;g.tp+=+exact;g.fn+=+(!!c.type&&!exact);g.fp+=extra;g.clean+=+(!c.type&&!hits.length);if((c.type&&!exact)||extra)failures.push({group:c.group,text:c.text,expected:c.value,actual:hits.map(h=>h.value)});}
console.table(groups);const totals=Object.values(groups).reduce((a,g)=>({tp:a.tp+g.tp,fn:a.fn+g.fn,fp:a.fp+g.fp}),{tp:0,fn:0,fp:0});console.log(JSON.stringify({...totals,recall:totals.tp/(totals.tp+totals.fn),precision:totals.tp/(totals.tp+totals.fp)},null,2));if(process.argv.includes('--details'))console.log(JSON.stringify(failures,null,2));
