import { afterEach, describe, expect, it, vi } from 'vitest';
import startup from '../../../public/theme.js?raw';
import { configureTelegramApp } from './telegram';
import { useTheme } from './theme';

afterEach(() => {
  useTheme.getState().setTheme('dark');
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.removeProperty('--color-bg');
});

describe('dark and light theme', () => {
  it('starts dark', () => {
    expect(useTheme.getState().theme).toBe('dark');
  });

  it('puts the choice on the page and remembers it', () => {
    useTheme.getState().setTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('cambo.theme')).toBe('light');
  });

  it('is already applied by the startup script, before the app loads, so light users see no dark flash', () => {
    localStorage.setItem('cambo.theme', 'light');
    new Function(startup)();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it("repaints Telegram's bars when switched, and ignores a dark phone's background on the light theme", () => {
    const app = {
      ready: vi.fn(),
      expand: vi.fn(),
      setHeaderColor: vi.fn(),
      colorScheme: 'dark' as const,
      themeParams: { bg_color: '#000000' },
    };
    configureTelegramApp(app, () => (document.documentElement.dataset.theme === 'light' ? '#f4f5f7' : '#12151a'));
    expect(app.setHeaderColor).toHaveBeenLastCalledWith('#000000');
    useTheme.getState().setTheme('light');
    expect(app.setHeaderColor).toHaveBeenLastCalledWith('#f4f5f7');
    expect(document.documentElement.style.getPropertyValue('--color-bg')).toBe('');
  });
});
