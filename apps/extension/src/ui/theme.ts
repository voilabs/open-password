import type { ThemePreference } from '../shared/messages';

let themeTimer: ReturnType<typeof setTimeout> | undefined;

export function applyTheme(theme: ThemePreference | undefined, animate = false): void {
  if (animate) {
    // Yalnızca kullanıcı temayı değiştirdiğinde renkler yumuşakça geçsin
    document.documentElement.classList.add('op-theme-anim');
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => document.documentElement.classList.remove('op-theme-anim'), 320);
  }
  if (!theme || theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function loadSavedTheme(): void {
  try {
    void chrome.storage?.local?.get('cfg:theme').then((r) => {
      applyTheme(r?.['cfg:theme'] as ThemePreference | undefined);
    });
  } catch {
    /* yoksay */
  }
}
