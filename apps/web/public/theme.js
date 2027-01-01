/* Runs before the first paint so the page never flashes in the wrong theme. Same rule as src/x/Appearance.tsx. */
(function () {
  var p = 'System';
  try { p = localStorage.getItem('fitzen.appearance') || (localStorage.getItem('fitzen.theme') === 'dark' ? 'Dark' : p); } catch (e) { /* private storage */ }
  document.documentElement.dataset.theme = p === 'Dark' || (p === 'System' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
})();
