import { useState } from 'react';
import { Check, CheckCircle2, Globe, Moon, Settings as SettingsIcon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { useTheme } from '@/hooks/useTheme';
import { syncUserPreferences } from '@/services/profileService';
import type { LanguageCode, ThemeMode } from '@/types';
import { cn } from '@/utils/cn';

export function SettingsPage() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { currentLanguage, setLanguage, languages } = useLanguage();
  const { user } = useAuth();
  const [syncedNotice, setSyncedNotice] = useState(false);

  const handleThemeSelect = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    if (user) {
      void syncUserPreferences(user.id, { preferred_theme: nextTheme }).then(() => {
        setSyncedNotice(true);
        window.setTimeout(() => setSyncedNotice(false), 2000);
      });
    }
  };

  const handleLanguageSelect = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    if (user) {
      void syncUserPreferences(user.id, { preferred_language: nextLang }).then(() => {
        setSyncedNotice(true);
        window.setTimeout(() => setSyncedNotice(false), 2000);
      });
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
            <SettingsIcon className="h-3.5 w-3.5" />
            <span>{t('nav.settings')}</span>
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('pages.settings.title')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {t('pages.settings.description')}
          </p>
        </div>

        {syncedNotice && (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            <span>{t('dashboard.syncedPreference')}</span>
          </div>
        )}
      </div>

      {/* Theme selection */}
      <section className="uni-card p-6">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t('theme.label')}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleThemeSelect('dark')}
            className={cn(
              'flex items-start justify-between rounded-2xl border p-4 text-left transition-all',
              theme === 'dark'
                ? 'border-violet-500 bg-navy-800/90 ring-2 ring-violet-500/30'
                : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-navy-700 dark:bg-navy-800/40'
            )}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Moon className="h-4 w-4 text-violet-400" />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('theme.dark')}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {t('theme.darkDescription')}
              </p>
            </div>
            {theme === 'dark' && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleThemeSelect('light')}
            className={cn(
              'flex items-start justify-between rounded-2xl border p-4 text-left transition-all',
              theme === 'light'
                ? 'border-purple-500 bg-purple-50/70 ring-2 ring-purple-500/25'
                : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-navy-700 dark:bg-navy-800/40'
            )}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Sun className="h-4 w-4 text-amber-500" />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('theme.light')}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {t('theme.lightDescription')}
              </p>
            </div>
            {theme === 'light' && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-600 text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>
        </div>
      </section>

      {/* Language selection */}
      <section className="uni-card p-6">
        <div className="flex items-center gap-2">
          <Globe className="h-5 w-5 text-purple-600 dark:text-violet-400" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {t('language.label')}
          </h2>
        </div>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {t('language.instantSwitch')}
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t('language.select')}>
          {languages.map((lang) => {
            const isActive = currentLanguage === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleLanguageSelect(lang.code)}
                className={cn(
                  'rounded-xl px-4 py-2 text-xs font-semibold transition-all',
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
      </section>
    </div>
  );
}
