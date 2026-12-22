(() => {
  const key = 'nullifycv_internal';
  const state = document.getElementById('state');
  const exclude = document.getElementById('exclude');
  const restore = document.getElementById('restore');
  function refresh(change) {
    try {
      if (change === true) localStorage.setItem(key, 'true');
      if (change === false) localStorage.removeItem(key);
      const active = localStorage.getItem(key) === 'true';
      if (typeof change === 'boolean' && active !== change) throw Error();
      state.textContent = active ? 'Excluded from Web Analytics on this browser.' : 'Standard analytics settings on this browser.';
      exclude.disabled = active;
      restore.disabled = !active;
    } catch {
      state.textContent = 'Cannot verify the setting. Allow local storage before testing.';
    }
  }
  exclude.addEventListener('click', () => refresh(true));
  restore.addEventListener('click', () => refresh(false));
  window.addEventListener('storage', () => refresh());
  window.addEventListener('pageshow', () => refresh());
  refresh();
})();
