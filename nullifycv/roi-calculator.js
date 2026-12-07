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
  const update = () => {
    if (!form.checkValidity()) { output.textContent = 'Enter valid values in every field.'; return; }
    const values = ['volume','manual','batch','rate'].map(k => document.getElementById('roi-'+k).valueAsNumber);
    const result = estimateROI(...values);
    const money = n => new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(n);
    output.textContent = `Annual hours saved: ${result.hours.toFixed(1)} | Manual cost: ${money(result.manualCost)} | Batch cost including licence: ${money(result.batchCost)} | Net estimated savings: ${money(result.net)}`;
  };
  form.addEventListener('input', update);
  form.addEventListener('submit', e => {e.preventDefault(); update();});
  update();
}
