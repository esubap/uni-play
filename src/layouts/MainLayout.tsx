import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Info, ShieldCheck, Wrench } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UniPlayLogo } from '@/components/branding/UniPlayLogo';
import { ActiveMatchBanner } from '@/components/common/ActiveMatchBanner';
import { GameInviteBanner } from '@/components/common/GameInviteBanner';
import { IncomingMessagePopup } from '@/components/common/IncomingMessagePopup';
import { Footer } from '@/components/layout/Footer';
import { Navbar } from '@/components/layout/Navbar';
import { useAuth } from '@/hooks/useAuth';
import { fetchSiteSettings, subscribeToSiteSettings } from '@/services/adminService';
import { isSupabaseConfigured } from '@/services/supabase';
import type { SiteSettings } from '@/types';

export function MainLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { profile } = useAuth();
  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);

  const isHomePage = pathname === '/';
  const isAuthRoute = pathname === '/auth' || pathname === '/auth/reset-password';
  const isSuperAdmin = profile?.role === 'super_admin' && profile?.status === 'active';

  useEffect(() => {
    let active = true;
    const load = () => {
      void fetchSiteSettings().then((data) => {
        if (active && data) setSiteSettings(data);
      });
    };
    load();

    const unsub = subscribeToSiteSettings((next) => {
      if (active) setSiteSettings(next);
    });

    const onChanged = () => load();
    window.addEventListener('uniplay:site-settings-changed', onChanged);

    const poll = window.setInterval(load, 15000);

    return () => {
      active = false;
      unsub();
      window.removeEventListener('uniplay:site-settings-changed', onChanged);
      window.clearInterval(poll);
    };
  }, []);

  const isMaintenance = Boolean(siteSettings?.maintenance_mode);

  // Block public & non-super-admin users when Maintenance Mode is enabled (keep /auth open so Super Admin can sign in)
  if (isMaintenance && !isSuperAdmin && !isAuthRoute) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 text-center text-slate-900 dark:bg-navy-900 dark:text-slate-100">
        <div className="uni-card w-full max-w-md space-y-6 p-8 shadow-2xl">
          <div className="flex justify-center">
            <UniPlayLogo size="md" />
          </div>
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 via-violet-600 to-blue-600 text-white shadow-glow">
            <Wrench className="h-8 w-8" />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{t('admin.maintenance.statusActive')}</span>
            </span>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {t('admin.maintenance.publicTitle')}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {siteSettings?.maintenance_message || t('admin.maintenance.publicDefaultBody')}
            </p>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-navy-700">
            <Link
              to="/auth?tab=login"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-600 hover:underline dark:text-violet-400"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{t('admin.maintenance.adminLoginLink')}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900 dark:bg-navy-900 dark:text-slate-100">
      <Navbar />
      <IncomingMessagePopup />
      {isMaintenance && isSuperAdmin && (
        <div className="border-b border-amber-400/50 bg-gradient-to-r from-amber-500/20 via-purple-600/20 to-rose-500/20 px-4 py-2 text-xs font-bold text-amber-900 dark:text-amber-200">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <Wrench className="h-4 w-4 shrink-0 text-amber-500" />
              <span>{t('admin.maintenance.bannerActive')}</span>
            </span>
            <Link
              to="/admin"
              className="rounded-lg bg-amber-500 px-3 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-400"
            >
              {t('admin.maintenance.manageBtn')}
            </Link>
          </div>
        </div>
      )}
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
