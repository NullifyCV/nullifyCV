// Install before Vercel drains queued events and emits its first pageview.
(() => {
  function filter(event) {
    try {
      return localStorage.getItem('nullifycv_internal') === 'true' ? null : event;
    } catch {
      return event;
    }
  }
  if (window.vai && typeof window.va === 'function') window.va('beforeSend', filter);
  else (window.vaq = window.vaq || []).unshift(['beforeSend', filter]);
})();
