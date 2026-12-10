import { Moon, Sun } from 'lucide-react';
import { t } from '../shared/lib/strings';
import { useTheme } from '../shared/lib/theme';

/** One button that shows the theme you would switch to: a sun in the dark, a moon in the light. */
export function ThemeToggle() {
  const theme = useTheme((s) => s.theme);
  const setTheme = useTheme((s) => s.setTheme);
  const dark = theme === 'dark';
  const label = dark ? t.theme.toLight : t.theme.toDark;
  const Icon = dark ? Sun : Moon;
  return (
    <button type="button" onClick={() => setTheme(dark ? 'light' : 'dark')} className="btn-icon" aria-label={label} title={label}>
      <Icon className="size-[18px]" strokeWidth={2.2} aria-hidden />
    </button>
  );
}
