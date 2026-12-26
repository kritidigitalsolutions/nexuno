const themeKey = 'bhiyu-admin-theme';

/** The panel's colour scheme, kept in this browser only. */
export function readTheme() {
  try {
    return localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export const saveTheme = theme => localStorage.setItem(themeKey, theme);
