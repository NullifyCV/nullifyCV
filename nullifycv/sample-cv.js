(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const dialog = byId('sample-cv');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const open = byId('sample-open'), toggle = byId('sample-toggle');
  const options = byId('sample-options'), note = byId('sample-note');
  const fields = dialog.querySelector('.sc-fields');
  const sample = [
    ['NAME', 'Name', 'Jordan Rivera'],
    ['EMAIL', 'Email', 'jordan.rivera@example.com'],
    ['PHONE', 'Phone', '+1 202 555 0148']
  ];
  const text = sample.map(row => row[2]).concat(
    Array.from(dialog.querySelectorAll('.sc-paper > :not(.sc-fields)'), el => el.textContent)
  ).join('\n');
  let after = false, completed = false, pending = false;
  function track(name) {
    try { if (typeof window.va === 'function') window.va('event', { name }); } catch {}
  }
  const controls = sample.map(([type, label, value]) => {
    const line = document.createElement('span');
    const box = document.createElement('input');
    const choice = document.createElement('label');
    box.type = 'checkbox';
    choice.append(box, label);
    fields.append(line);
    options.append(choice);
    box.onchange = () => { after = false; render(); };
    return { type, label, value, line, box };
  });
  function render() {
    let count = 0;
    for (const { line, value, box, label } of controls) {
      if (box.checked) count++;
      line.className = box.checked ? (after ? 'sc-hidden' : 'sc-mark') : '';
      line.textContent = after && box.checked ? label + ' hidden' : value;
    }
    note.textContent = after
      ? 'After · ' + count + ' of 3 hidden. Check what remains visible.'
      : 'Before · 3 details detected. ' + count + ' selected.';
    toggle.disabled = count === 0;
    toggle.textContent = after ? 'Show original' : 'Redact selected details';
  }
  function start() {
    if (dialog.open) return;
    completed = after = false;
    dialog.showModal();
    dialog.scrollTop = 0;
    try {
      const hits = scanForPII(text, { name: true, contact: true });
      for (const c of controls) {
        c.box.checked = hits.some(h => h.type === c.type && h.value === c.value);
        if (!c.box.checked) throw new Error('Sample mismatch');
      }
      options.disabled = false;
      render();
      track('demo_started');
    } catch {
      for (const c of controls) c.box.checked = false;
      render();
      options.disabled = true;
      note.textContent = 'The sample scanner is unavailable. Reload the page to try again.';
    }
  }
  toggle.onclick = () => {
    after = !after;
    render();
    if (after && !completed) {
      completed = true;
      pending = true;
      track('demo_completed');
    }
  };
  byId('sample-close').onclick = () => dialog.close();
  byId('sample-own').onclick = () => {
    dialog.close();
    const target = byId('drop').getClientRects().length ? byId('drop') : byId('frow');
    target.scrollIntoView({block:'center'});
    (target.querySelector('button') || target).focus({preventScroll:true});
  };
  // Only count an accepted single-file selection after a completed demo on this page.
  function accepted() {
    if (pending && byId('frow').classList.contains('show')) {
      pending = false;
      track('demo_to_real_upload');
    }
  }
  function observe(file) {
    if (!pending || !file || !/\.(pdf|docx?)$/i.test(file.name)) return;
    if (typeof currentFile !== 'undefined' && currentFile === file) accepted();
  }
  byId('fi').addEventListener('change', e => observe(e.target.files[0]));
  byId('drop').addEventListener('drop', e => observe(e.dataTransfer.files[0]));
  open.onclick = start;
  open.hidden = false;
  if (location.hash === '#sample-cv') {
    history.replaceState(history.state, '', location.pathname + location.search);
    start();
  }
})();
