(() => {
  const key = 'one-layer-deeper.theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  let preference;
  try { preference = localStorage.getItem(key); } catch {}

  function applyTheme() {
    const dark = preference === 'dark' || (preference !== 'light' && system.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const button = document.querySelector('[data-theme-switch]');
    if (button) {
      const label = dark ? button.dataset.light : button.dataset.dark;
      button.textContent = dark ? '☀️' : '🌙';
      button.title = label;
      button.setAttribute('aria-label', label);
    }
  }

  applyTheme();
  system.addEventListener('change', applyTheme);
  window.addEventListener('pageshow', () => {
    try { preference = localStorage.getItem(key); } catch {}
    applyTheme();
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      preference = event.newValue;
      applyTheme();
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('[data-theme-switch]');
    applyTheme();
    button.hidden = false;
    button.addEventListener('click', () => {
      preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, preference); } catch {}
      applyTheme();
    });
  });
})();
