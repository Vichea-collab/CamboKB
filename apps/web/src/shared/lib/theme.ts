import { create } from 'zustand';

export type Theme = 'dark' | 'light';

const KEY = 'cambo.theme';
/** The browser's own top bar. Keep the light one in step with public/theme.js. */
const BAR: Record<Theme, string> = { dark: '#14171c', light: '#f4f5f7' };

/** Dark is the shop's own look; light only for someone who chose it. */
function initialTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

const applyToDocument = (theme: Theme) => {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
};

type ThemeState = { theme: Theme; setTheme: (theme: Theme) => void };

export const useTheme = create<ThemeState>((set) => ({
  theme: initialTheme(),
  setTheme: (theme) => {
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* the choice just won't be remembered */
    }
    applyToDocument(theme);
    set({ theme });
  },
}));

applyToDocument(useTheme.getState().theme);
