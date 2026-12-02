// The design's dark tokens apply under data-ui-theme="dark"; follow the OS setting, which is what
// the app did before with `color-scheme: light dark`.
export function followSystemTheme(root: HTMLElement = document.documentElement): void {
  const dark = window.matchMedia('(prefers-color-scheme: dark)')
  const apply = () => {
    root.dataset.uiTheme = dark.matches ? 'dark' : 'sage'
  }
  apply()
  dark.addEventListener('change', apply)
}
