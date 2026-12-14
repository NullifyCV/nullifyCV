function trackTemplateAction(element) {
  try {
    const name = element.dataset.templateEvent;
    if (!name) return;
    if (typeof window.va === 'function') window.va('event', { name });
    else (window.vaq = window.vaq || []).push(['event', { name }]);
  } catch { /* Analytics must never interrupt copying or navigation. */ }
}

document.querySelectorAll('a[data-template-event]').forEach(link => {
  link.addEventListener('click', () => trackTemplateAction(link));
});

document.querySelectorAll('.template-copy[data-copy]').forEach(button => {
  const block = document.getElementById(button.dataset.copy);
  const status = button.closest('.template-card')?.querySelector('.template-status');
  if (!block || !status) return;
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(block.textContent);
      trackTemplateAction(button);
      status.textContent = 'Copied. Replace the example details before sending.';
    } catch {
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(block);
        block.focus();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      status.textContent = 'Clipboard unavailable. Select or copy the text manually, or download the template file above.';
    }
  });
});
