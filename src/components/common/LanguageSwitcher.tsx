import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/utils/cn';

interface LanguageSwitcherProps {
  variant?: 'dropdown' | 'pills';
  compact?: boolean;
  className?: string;
}

export function LanguageSwitcher({
  variant = 'dropdown',
  compact = false,
  className,
}: LanguageSwitcherProps) {
  const { t } = useTranslation();
  const { currentLanguage, setLanguage, languages } = useLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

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
                'rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors',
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

  const activeLang = languages.find((l) => l.code === currentLanguage) ?? languages[0];

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={t('language.select')}
        className={cn(
          'inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/90 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700',
          compact ? 'h-9 px-2.5' : 'px-2.5 py-1.5'
        )}
      >
        <Globe className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-violet-400" />
        <span>{compact ? activeLang.shortLabel : activeLang.nativeLabel}</span>
        <ChevronDown
          className={cn('h-3 w-3 shrink-0 transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1.5 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-navy-700 dark:bg-navy-900"
        >
          {languages.map((lang) => {
            const isActive = currentLanguage === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                role="menuitem"
                onClick={() => {
                  setLanguage(lang.code);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold transition-colors',
                  isActive
                    ? 'bg-purple-50 text-purple-700 dark:bg-violet-500/20 dark:text-violet-200'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-800'
                )}
              >
                <span>{lang.nativeLabel}</span>
                {isActive && <Check className="h-3.5 w-3.5 text-purple-600 dark:text-violet-300" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
