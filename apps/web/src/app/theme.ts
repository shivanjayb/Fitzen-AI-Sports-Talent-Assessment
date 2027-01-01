export type Theme = 'light' | 'dark';
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach(meta =>
    meta.setAttribute('content', theme === 'light' ? '#ececeb' : '#0c0c0d'));
}
