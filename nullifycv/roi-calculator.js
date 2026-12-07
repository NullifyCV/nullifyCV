'use strict';
function estimateROI(volume, manual, batch, rate) {
  const manualCost = volume * 12 * manual / 60 * rate;
  const batchCost = volume * 12 * batch / 60 * rate + 49;
  return {hours: volume * 12 * (manual - batch) / 60, manualCost, batchCost, net: manualCost - batchCost};
}
if (typeof module !== 'undefined') module.exports = {estimateROI};
if (typeof document !== 'undefined') {
  const form = document.getElementById('roi-form');
  const output = document.getElementById('roi-result');
  let used = false;
  const track = name => { try { if (typeof window.va === 'function') window.va('event', {name}); } catch {} };
  const update = (interaction = false) => {
    const metrics = document.getElementById('roi-metrics');
    if (!form.checkValidity()) { metrics.hidden = true; output.textContent = 'Enter valid values in every field.'; return; }
    metrics.hidden = false;
    const values = ['volume','manual','batch','rate'].map(k => document.getElementById('roi-'+k).valueAsNumber);
    const result = estimateROI(...values);
    const money = n => new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(n);
    const el = id => document.getElementById('roi-' + id);
    el('net').textContent = money(result.net);
    el('net').dataset.negative = String(result.net < 0);
    el('hours').textContent = `${result.hours.toFixed(1)} hours saved per year`;
    el('manual-cost').textContent = money(result.manualCost);
    el('batch-cost').textContent = money(result.batchCost);
    const max = Math.max(result.manualCost, result.batchCost, 1);
    el('manual-bar').style.width = `${100 * result.manualCost / max}%`;
    el('batch-bar').style.width = `${100 * result.batchCost / max}%`;
    output.textContent = '';
    if (interaction && !used) { used = true; track('roi_calculator_used'); }
  };
  form.addEventListener('input', () => update(true));
  for (const id of ['roi-start', 'roi-cta']) {
    document.getElementById(id).addEventListener('click', () => track('roi_cta_clicked'));
  }
  form.addEventListener('submit', e => {e.preventDefault(); update(true);});
  update();
}
