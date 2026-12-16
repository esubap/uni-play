import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ActiveMatchBanner } from '@/components/common/ActiveMatchBanner';
import { GameInviteBanner } from '@/components/common/GameInviteBanner';
import { Footer } from '@/components/layout/Footer';
import { Navbar } from '@/components/layout/Navbar';
import { isSupabaseConfigured } from '@/services/supabase';

export function MainLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const isHomePage = pathname === '/';

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900 dark:bg-navy-900 dark:text-slate-100">
      <Navbar />
      <GameInviteBanner />
      <ActiveMatchBanner />
      {!isSupabaseConfigured && (
        <div className="border-b border-purple-200/80 bg-purple-50/80 px-4 py-2 text-center text-xs font-medium text-purple-900 dark:border-violet-500/20 dark:bg-navy-850 dark:text-violet-200">
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-violet-400" />
            <span>{t('app.supabaseNotice')}</span>
          </span>
        </div>
      )}
      <main className="flex-1 pb-20 md:pb-0">{children}</main>
      {isHomePage && <Footer />}
    </div>
  );
}
