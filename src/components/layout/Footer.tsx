import { Mail, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UniPlayLogo } from '@/components/branding/UniPlayLogo';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { ThemeToggle } from '@/components/common/ThemeToggle';

function TelegramLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#229ED9]" fill="currentColor" aria-hidden="true">
      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0h-.056zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  );
}

function InstagramLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-pink-600 dark:text-pink-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

export function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="border-t border-slate-200/80 bg-slate-50/90 dark:border-navy-700/80 dark:bg-navy-950">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <UniPlayLogo size="sm" showTagline />
            <p className="max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {t('footer.note')}
            </p>
            <p className="text-xs font-medium text-purple-700 dark:text-violet-300">
              {t('footer.privacyNote')}
            </p>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              {t('footer.contactUs')}
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href="mailto:sesuba21@gmail.com"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-purple-300 hover:text-purple-700 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200 dark:hover:border-violet-500/40 dark:hover:text-violet-300"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-violet-400" />
                <span>sesuba21@gmail.com</span>
              </a>

              <a
                href="tel:+251903974728"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-300 hover:text-emerald-700 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200 dark:hover:border-emerald-500/40 dark:hover:text-emerald-300"
              >
                <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>+251903974728</span>
              </a>

              <a
                href="https://t.me/esubap"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:text-sky-700 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200 dark:hover:border-sky-500/40 dark:hover:text-sky-300"
              >
                <TelegramLogo />
                <span>@esubap</span>
              </a>

              <a
                href="https://instagram.com/esubap"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-pink-300 hover:text-pink-700 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200 dark:hover:border-pink-500/40 dark:hover:text-pink-300"
              >
                <InstagramLogo />
                <span>@esubap</span>
              </a>
            </div>
          </div>

          <div className="flex flex-col gap-3 md:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Link to="/games" className="hover:text-purple-600 dark:hover:text-violet-300">
                {t('nav.games')}
              </Link>
              <Link to="/social" className="hover:text-purple-600 dark:hover:text-violet-300">
                {t('nav.social')}
              </Link>
              <Link to="/leaderboard" className="hover:text-purple-600 dark:hover:text-violet-300">
                {t('nav.leaderboard')}
              </Link>
              <Link to="/settings" className="hover:text-purple-600 dark:hover:text-violet-300">
                {t('nav.settings')}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
