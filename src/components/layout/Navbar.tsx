import { useState } from 'react';
import {
  Gamepad2,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  ShieldCheck,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UniPlayLogo } from '@/components/branding/UniPlayLogo';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { NotificationsBell } from '@/components/common/NotificationsBell';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/utils/cn';

export function Navbar() {
  const { t } = useTranslation();
  const { user, profile, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isStaff = Boolean(
    profile && ['moderator', 'admin', 'super_admin'].includes(profile.role)
  );

  // Clean core links for desktop header
  const desktopNavItems = [
    { to: '/', label: t('nav.home'), icon: Home, end: true },
    { to: '/games', label: t('nav.games'), icon: Gamepad2 },
    { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/chat', label: t('nav.chat'), icon: MessageSquare },
    { to: '/leaderboard', label: t('nav.leaderboard'), icon: Trophy },
    { to: '/settings', label: t('nav.settings'), icon: Settings },
  ];

  // Full menu grid for mobile drawer
  const mobileDrawerItems = [
    { to: '/', label: t('nav.home'), icon: Home, end: true },
    { to: '/games', label: t('nav.games'), icon: Gamepad2 },
    { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/settings', label: t('nav.settings'), icon: Settings },
    { to: '/chat', label: t('nav.chat'), icon: MessageSquare },
    { to: '/matches', label: t('matches.navLabel'), icon: Trophy },
    { to: '/social', label: t('nav.social'), icon: Users },
    { to: '/leaderboard', label: t('nav.leaderboard'), icon: Trophy },
    { to: '/profile', label: t('nav.profile'), icon: User },
  ];

  const mobileBottomItems = [
    { to: '/', label: t('nav.home'), icon: Home, end: true },
    { to: '/games', label: t('nav.games'), icon: Gamepad2 },
    { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/settings', label: t('nav.settings'), icon: Settings },
  ];

  const displayName =
    profile?.full_name ??
    (user?.user_metadata?.full_name as string | undefined) ??
    'Member';

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-navy-700/80 dark:bg-navy-900/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/" className="shrink-0" onClick={() => setMobileOpen(false)}>
            <UniPlayLogo size="sm" />
          </Link>

          {/* Desktop navigation */}
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            {desktopNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all',
                      isActive
                        ? 'bg-purple-50 text-purple-700 dark:bg-violet-500/20 dark:text-violet-200'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-navy-800 dark:hover:text-white'
                    )
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Desktop controls */}
          <div className="hidden items-center gap-2 md:flex">
            <LanguageSwitcher />
            <ThemeToggle compact />
            <NotificationsBell />
            {user ? (
              <>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
                >
                  <UserAvatar
                    name={displayName}
                    avatarUrl={profile?.avatar_url}
                    size="sm"
                    className="h-6 w-6 rounded-lg text-[10px]"
                  />
                  <span>{t('nav.profile')}</span>
                </Link>
                {isStaff && (
                  <Link
                    to="/admin"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-navy-800"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-purple-600 dark:text-violet-400" />
                    <span>{t('nav.admin')}</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:border-navy-700 dark:text-slate-200 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('nav.logout')}</span>
                </button>
              </>
            ) : (
              <Link to="/auth" className="uni-btn-primary px-4 py-2 text-xs">
                {t('nav.login')}
              </Link>
            )}
          </div>

          {/* Mobile clean controls: Bell + Home + Menu */}
          <div className="flex items-center gap-2 md:hidden">
            <NotificationsBell />
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              aria-label={t('nav.home')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3 text-xs font-bold text-purple-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200"
            >
              <Home className="h-4 w-4" />
              <span>{t('nav.home')}</span>
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.menu')}
              aria-expanded={mobileOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile drawer */}
        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 animate-fade-up dark:border-navy-700 dark:bg-navy-900 lg:hidden">
            <nav className="grid grid-cols-2 gap-2" aria-label="Mobile navigation">
              {mobileDrawerItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors',
                        isActive
                          ? 'bg-purple-50 text-purple-700 dark:bg-violet-500/20 dark:text-violet-200'
                          : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-navy-850 dark:text-slate-200 dark:hover:bg-navy-800'
                      )
                    }
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
              {isStaff && (
                <Link
                  to="/admin"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-700 dark:bg-navy-850 dark:text-slate-200"
                >
                  <ShieldCheck className="h-4 w-4 text-purple-600 dark:text-violet-400" />
                  <span>{t('nav.admin')}</span>
                </Link>
              )}
            </nav>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-navy-700">
              <LanguageSwitcher />
              <ThemeToggle compact />
            </div>

            <div className="mt-3 flex flex-col gap-2">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void signOut();
                  }}
                  className="uni-btn-secondary w-full justify-center"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{t('nav.logout')}</span>
                </button>
              ) : (
                <Link
                  to="/auth"
                  onClick={() => setMobileOpen(false)}
                  className="uni-btn-primary w-full justify-center"
                >
                  {t('nav.login')} / {t('nav.register')}
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Sticky Mobile Bottom Home Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-navy-700 dark:bg-navy-900/95 md:hidden"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-bold transition-colors',
                  isActive
                    ? 'text-purple-600 dark:text-violet-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                )
              }
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </>
  );
}
