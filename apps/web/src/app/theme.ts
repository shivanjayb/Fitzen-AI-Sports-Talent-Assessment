export type Theme = 'light' | 'dark';
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach(meta =>
    meta.setAttribute('content', theme === 'light' ? '#f4f4f1' : '#12151c'));
}
