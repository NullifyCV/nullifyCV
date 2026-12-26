'use strict';
const annualFee = 99;
function estimateROI(volume, manual, batch, rate) {
  const manualCost = volume * 12 * manual / 60 * rate;
  const batchCost = volume * 12 * batch / 60 * rate + annualFee;
  return {hours: volume * 12 * (manual - batch) / 60, manualCost, batchCost, net: manualCost - batchCost};
}

// Inputs use tenths of a minute and whole cents. Keep thresholds exact.
function forecast(volume, manual, batch, rate) {
  const minutes = Math.round(manual * 10) - Math.round(batch * 10);
  const gain = minutes * Math.round(rate * 100);
  // gain is in 1/60000 currency units per CV (tenths of minutes × cents).
  const fee = annualFee * 60000;
  return {
    ...estimateROI(volume, manual, batch, rate),
    hours: volume * 12 * minutes / 600,
    net: (volume * 12 * gain - fee) / 60000,
    breakEven: gain > 0 ? Math.ceil(fee / gain) : null,
    monthlyThreshold: gain > 0 ? Math.ceil(fee / (12 * gain)) : null
  };
}
function currencyCode(value) {
  return ['USD','GBP','EUR'].includes(String(value).toUpperCase()) ? String(value).toUpperCase() : 'EUR';
}
function routes(code) {
  const q = code === 'EUR' ? '' : 'currency=' + code.toLowerCase();
  return {pro:'/pro.html' + (q ? '?' + q : ''), start:'/?mode=batch' + (q ? '&' + q : '')};
}
function summary(values, currency) {
  const [volume,manual,batch,rate] = values;
  const r = forecast(...values);
  const money = n => new Intl.NumberFormat('en-' + ({EUR:'IE',GBP:'GB',USD:'US'})[currency],
    {style:'currency',currency}).format(n);
  const duration = hours => {
    const seconds = Math.round(Math.abs(hours) * 3600);
    const time = [Math.floor(seconds/3600)+'h',Math.floor(seconds/60)%60+'m'];
    if (seconds%60) time.push(seconds%60+'s');
    return time.join(' ') + (hours < 0 ? ' extra' : hours > 0 ? ' saved' : ' change');
  };
  return {
    ...r, manualLabel:money(r.manualCost), batchLabel:money(r.batchCost),
    feeLabel:money(annualFee), netLabel:money(r.net),
    month:duration(r.hours/12), year:duration(r.hours),
    threshold:r.breakEven === null ? 'No break-even at these rates' :
      r.breakEven + (r.breakEven === 1 ? ' CV/year · ' : ' CVs/year · ') + r.monthlyThreshold + '/month at steady volume',
    percent: (100*r.net/annualFee).toLocaleString('en',{maximumFractionDigits:1})+'%',
    rows:[['Currency',currency],['CVs per month',volume],['Manual minutes per CV',manual],
      ['Batch minutes per CV including review',batch],['Hourly staff cost',money(rate)]]
  };
}
function report(s) {
  const rows = [...s.rows,['One annual licence',s.feeLabel],['Manual cost per year',s.manualLabel],
    ['Batch cost including licence',s.batchLabel],['Time per month',s.month],['Time per year',s.year],
    ['Net annual value',s.netLabel],['Return on licence cost',s.percent],['Break-even volume',s.threshold]];
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>NullifyCV | Batch redaction business case</title><style>body{font:16px/1.5 system-ui;color:#194631;max-width:680px;margin:5% auto;padding:16px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:7px;border-bottom:1px solid #bdd4c6}td{text-align:right}tr{break-inside:avoid}</style>'+
    '<h1>NullifyCV · Batch redaction</h1><p>Business case prepared '+new Date().toISOString().slice(0,10)+' (UTC)</p><table>'+
    rows.map(([k,v])=>'<tr><th scope="row">'+k+'</th><td>'+v+'</td></tr>').join('')+
    '</table><p>Net value = 12 × monthly CVs × (manual − batch minutes) ÷ 60 × hourly cost − one annual licence. Return = net value ÷ licence cost × 100%.</p>'+
    '<p>Assumes constant volume and an unchanged hourly rate. Break-even rounds up to whole CVs. Time released is potential capacity. Cash savings depend on staffing decisions. No exchange rate conversion.</p></html>';
}
if (typeof module !== 'undefined') module.exports = {estimateROI,forecast,currencyCode,routes,summary,report};
if (typeof document !== 'undefined') {
  const el = id => document.getElementById('roi-'+id);
  const form = el('form');
  let used = false;
  const track = name => { try { if (typeof window.va === 'function') window.va('event', {name}); } catch {} };
  const query = window.location ? new URLSearchParams(window.location.search).get('currency') : '';
  el('currency').value = currencyCode(query);
  function update(interaction=false) {
    const code = currencyCode(el('currency').value);
    const links = routes(code);
    el('start').href = links.start;
    el('cta').href = links.pro;
    for (const link of document.querySelectorAll?.('.top-bar a.logo, .top-bar a.nav-pro') || []) {
      link.href = code === 'EUR' ? '/' : '/?currency=' + code.toLowerCase();
    }
    el('unit').textContent = code;
    el('fee').textContent = ({USD:'$',EUR:'€',GBP:'£'})[code] + annualFee;
    const valid = form.checkValidity();
    el('metrics').hidden = !valid;
    el('download').disabled = !valid;
    if (!valid) {
      el('result').textContent = 'Check the highlighted fields. Use whole CVs, minutes to one decimal and costs to two decimals.';
      return;
    }
    const s = summary(['volume','manual','batch','rate'].map(k => el(k).valueAsNumber),code);
    for (const [id,label] of Object.entries({net:s.netLabel,month:s.month,hours:s.year,
      threshold:s.threshold,return:s.percent,'manual-cost':s.manualLabel,'batch-cost':s.batchLabel})) {
      el(id).textContent = label;
    }
    el('result').textContent = '';
    el('net').dataset.negative = String(s.net < 0);
    el('outcome').textContent = s.net<0 ? 'Additional annual cost' : s.net===0 ? 'Break-even' : 'Net annual value';
    const max = Math.max(s.manualCost,s.batchCost,1);
    el('manual-bar').style.width = 100*s.manualCost/max+'%';
    el('batch-bar').style.width = 100*s.batchCost/max+'%';
    el('preset').value = ['25','100','500'].includes(String(el('volume').valueAsNumber)) ? String(el('volume').valueAsNumber) : '';
    if (interaction && !used) { used=true; track('roi_calculator_used'); }
    return s;
  }
  el('preset').addEventListener('change',()=>{
    if (el('preset').value) el('volume').value = el('preset').value;
    else el('volume').focus();
    update(true);
  });
  form.addEventListener('input',e=>{if (e?.target !== el('preset')) update(true);});
  form.addEventListener('submit',e=>{e.preventDefault();update(true);});
  for (const id of ['start','cta']) el(id).addEventListener('click',()=>track('roi_cta_clicked'));
  el('download').addEventListener('click',()=>{
    const s = update();
    if (!s) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([report(s)],{type:'text/html;charset=utf-8'}));
    link.download = 'NullifyCV-business-case.html';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  });
  update();
}
