// Frozen synthetic release probes; no real CV data. Exact occurrence spans.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const lib=require('../vendor/libphonenumber-js/libphonenumber-max.js');
const ctx=vm.createContext({console,libphonenumber:{findPhoneNumbersInText:(text,options)=>lib.findPhoneNumbersInText(text,{...options})}});
vm.runInContext(source.slice(source.indexOf('const PII_PATTERNS='),source.indexOf('const $='))+'\n'+source.slice(source.indexOf('function hybridPhoneMatches('),source.indexOf('function applyTextRedactions(')),ctx);
// [[...]] denotes each expected contact occurrence, including repetitions.
const cases=[
['international','Mobile: [[+358 40 123 4567]]'],
['international','[[+420 601 123 456]]'],
['international','Tel: [[+64 21 123 4567]]'],
['international','[[+65 8123 4567]]'],
['international','Tel: [[+27 82 123 4567]]'],
['international','[[+971 50 123 4567]]'],
['international','Phone: [[+52 55 1234 5678]]'],
['international','Tel: [[+90 532 123 4567]]'],
['international','[[+43 660 1234567]]'],
['international','Phone: [[+31 (0)6 1234 5678]]'],
['national','Mobile: [[07123 456789]]'],
['national','Telefon: [[030 12345678]]'],
['national','Téléphone: [[06 23 45 67 89]]'],
['national','Teléfono: [[612 345 678]]'],
['national','Phone: [[(202) 555-0147]]'],
['national','Tel: [[020 7946 0123]]'],
['extension','Phone: [[+1 202 555 0147 extension 205]]'],
['extension','Telefon: [[+49 30 12345678 Durchwahl 7]]'],
['extension','Tel: [[+31 20 123 4567 toestel 321]]'],
['email','[[søren+jobs@sample.example]]'],
['email','[[δοκιμή@παράδειγμα.test]]'],
['email','[[maria_o\'neil@sample.example]]'],
['email','Email: [[a@xn--caf-dma.example]]'],
['email','<[[candidate@team.sample.example]]>'],
['wrapped','Email: [[recruit.\nment@sample.example]]'],
['wrapped','Contact: [[candidate@team.\nsample.example]]'],
['wrapped','[[candidate@sam\nple.example]]'],
['wrapped','[[first.\nsecond@sample.example]]'],
['wrapped','Phone: [[+33 6 12\n34 56 78]]'],
['mixed','Email: [[a@sample.example]]\nFooter: [[a@sample.example]]'],
['mixed','Phone: [[+1 202 555 0147]]\nPhone: [[+1 202 555 0147]]'],
['mixed','Experience 2020–2024\nEmail: [[a@sample.example]]\nPhone: [[+31 6 1234 5678]]'],
['mixed','[[a@sample.example]] / [[b@sample.example]]'],
['mixed','Phone: [[+44 20 7946 0123]]\n2024 – Present'],
['negative','Certification ID: 02079460123'],
['negative','Personnel number: 0612345678'],
['negative','Account number: 2025550147'],
['negative','Invoice: 2025550147'],
['negative','Employee ID: 0612345678'],
['negative','Reference: +31 6 1234 5678'],
['negative','2020–2025 | 40 hours/week'],
['negative','Revenue: EUR 125.000.000'],
['negative','ISBN: 978-1-4028-9462-6'],
['negative','Version: 12.34.56'],
['negative','Skills: Excel, Python, SQL'],
['negative','Order: 02079460123'],
];
let tp=0,fn=0,fp=0;const failures=[];
for(const [group,marked] of cases){let text='',last=0;const expected=[];for(const m of marked.matchAll(/\[\[([\s\S]*?)\]\]/g)){text+=marked.slice(last,m.index);const start=text.length;text+=m[1];expected.push(`${start}:${text.length}`);last=m.index+m[0].length;}text+=marked.slice(last);const actual=[];ctx.scanForPII(text,{contact:1},undefined,s=>actual.push(`${s.start}:${s.end}`));const remaining=[...actual],missing=[];for(const e of expected){const i=remaining.indexOf(e);if(i<0){fn++;missing.push(e);}else{tp++;remaining.splice(i,1);}}fp+=remaining.length;if(missing.length||remaining.length)failures.push({group,text,expected,actual});}
const recall=tp/(tp+fn),precision=tp/(tp+fp);console.log(JSON.stringify({cases:cases.length,tp,fn,fp,recall,precision,failures},null,2));if(recall<.98||precision<.99)process.exitCode=1;
