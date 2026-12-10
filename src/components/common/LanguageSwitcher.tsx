import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@/hooks/useLanguage';
import type { LanguageCode } from '@/types';
import { cn } from '@/utils/cn';

interface LanguageSwitcherProps {
  variant?: 'dropdown' | 'pills';
  className?: string;
}

export function LanguageSwitcher({ variant = 'dropdown', className }: LanguageSwitcherProps) {
  const { t } = useTranslation();
  const { currentLanguage, setLanguage, languages } = useLanguage();

  if (variant === 'pills') {
    return (
      <div
        className={cn('inline-flex flex-wrap gap-2', className)}
        role="group"
        aria-label={t('language.select')}
      >
        {languages.map((lang) => {
          const isActive = currentLanguage === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => setLanguage(lang.code)}
              className={cn(
                'rounded-xl px-3.5 py-2 text-xs font-semibold transition-all',
                isActive
                  ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                  : 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700'
              )}
            >
              {lang.nativeLabel}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <label
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100/90 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors focus-within:border-purple-500 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200',
        className
      )}
    >
      <Globe className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-violet-400" />
      <span className="sr-only">{t('language.select')}</span>
      <select
        value={currentLanguage}
        onChange={(e) => setLanguage(e.target.value as LanguageCode)}
        aria-label={t('language.select')}
        className="cursor-pointer bg-transparent pr-1 text-xs font-semibold outline-none dark:bg-navy-800"
      >
        {languages.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.nativeLabel}
          </option>
        ))}
      </select>
    </label>
  );
}
