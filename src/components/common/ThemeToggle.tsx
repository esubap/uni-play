import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/utils/cn';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({ compact = false, className }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useTranslation();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? t('theme.switchToLight') : t('theme.switchToDark')}
      title={isDark ? t('theme.switchToLight') : t('theme.switchToDark')}
      className={cn(
        'inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100/90 px-3 py-2 text-xs font-semibold text-slate-700 transition-all hover:border-purple-400/60 hover:bg-slate-200/70 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:border-violet-500/60 dark:hover:bg-navy-700',
        className
      )}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4 text-purple-600" />
      )}
      {!compact && <span>{isDark ? t('theme.dark') : t('theme.light')}</span>}
    </button>
  );
}
