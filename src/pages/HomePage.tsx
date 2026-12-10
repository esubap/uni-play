import {
  ArrowRight,
  Gamepad2,
  History,
  LayoutDashboard,
  MessageSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { GameCard } from '@/components/games/GameCard';
import { GAME_CATALOG } from '@/games/catalog';
import { useAuth } from '@/hooks/useAuth';

export function HomePage() {
  const { t } = useTranslation();
  const { user, profile, stats } = useAuth();

  const isStaff = Boolean(
    profile && ['moderator', 'admin', 'super_admin'].includes(profile.role)
  );

  const featuredGames = [
    GAME_CATALOG[0], // Tic Tac Toe
    GAME_CATALOG[4], // Chess
    GAME_CATALOG[6], // Math Challenge
  ];

  const homeMenuItems = [
    {
      to: '/games',
      label: t('nav.games'),
      icon: Gamepad2,
      color: 'from-purple-600 to-violet-600',
    },
    {
      to: '/dashboard',
      label: t('nav.dashboard'),
      icon: LayoutDashboard,
      color: 'from-blue-600 to-indigo-600',
    },
    {
      to: '/chat',
      label: t('nav.chat'),
      icon: MessageSquare,
      color: 'from-emerald-600 to-teal-600',
    },
    {
      to: '/settings',
      label: t('nav.settings'),
      icon: Settings,
      color: 'from-slate-600 to-slate-800',
    },
    {
      to: '/matches',
      label: t('matches.navLabel'),
      icon: History,
      color: 'from-amber-500 to-orange-600',
    },
    {
      to: '/leaderboard',
      label: t('nav.leaderboard'),
      icon: Trophy,
      color: 'from-violet-600 to-fuchsia-600',
    },
    {
      to: '/social',
      label: t('nav.social'),
      icon: Users,
      color: 'from-pink-600 to-rose-600',
    },
    {
      to: '/profile',
      label: t('nav.profile'),
      icon: User,
      color: 'from-cyan-600 to-blue-600',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      {/* Compact Welcome + Player Card OR Guest Sign-in Banner */}
      <section className="grid gap-6 lg:grid-cols-12 lg:items-center">
        <div className="space-y-4 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-purple-200 bg-purple-50/80 px-3 py-1 text-xs font-bold text-purple-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t('app.tagline')}</span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
            {user && profile ? (
              t('dashboard.welcome', { name: profile.full_name })
            ) : (
              <>
                {t('hero.titleStart')}{' '}
                <span className="bg-gradient-to-r from-purple-600 via-violet-600 to-blue-600 bg-clip-text text-transparent dark:from-purple-300 dark:via-violet-300 dark:to-blue-300">
                  {t('hero.titleHighlight')}
                </span>
              </>
            )}
          </h1>

          <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t('homeMenu.subtitle')}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Link to="/games" className="uni-btn-primary">
              <Gamepad2 className="h-4 w-4" />
              <span>{t('hero.ctaPlay')}</span>
            </Link>
            {user ? (
              <Link to="/dashboard" className="uni-btn-secondary">
                <LayoutDashboard className="h-4 w-4" />
                <span>{t('nav.dashboard')}</span>
              </Link>
            ) : (
              <Link to="/auth" className="uni-btn-secondary">
                <span>{t('nav.login')} / {t('nav.register')}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>

        {/* Compact Player Stats Card */}
        <div className="lg:col-span-5">
          <div className="uni-card p-5">
            {user && profile ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar
                      name={profile.full_name}
                      avatarUrl={profile.avatar_url}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-base font-extrabold text-slate-900 dark:text-white">
                        {profile.full_name}
                      </p>
                      <p className="truncate text-xs font-semibold text-purple-600 dark:text-violet-400">
                        @{profile.username} · {profile.department}
                      </p>
                    </div>
                  </div>
                  <Link to="/profile" className="uni-btn-secondary shrink-0 px-3 py-1.5 text-xs">
                    {t('nav.profile')}
                  </Link>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {[
                    { label: t('profilePreview.wins'), value: String(stats?.wins ?? 0) },
                    { label: t('profilePreview.losses'), value: String(stats?.losses ?? 0) },
                    { label: t('profilePreview.draws'), value: String(stats?.draws ?? 0) },
                    { label: t('profilePreview.points'), value: String(stats?.points ?? 0) },
                  ].map((stat) => (
                    <div key={stat.label} className="uni-surface p-2 text-center">
                      <p className="text-base font-extrabold text-slate-900 dark:text-white">
                        {stat.value}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {stat.label}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-base font-extrabold text-slate-900 dark:text-white">
                    {t('profilePreview.guestTitle')}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t('profilePreview.subtitle')}
                  </p>
                </div>
                <Link to="/auth" className="uni-btn-primary shrink-0 px-3.5 py-2 text-xs">
                  {t('nav.register')}
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Home Quick Menu Hub (Mobile & Desktop) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
            {t('homeMenu.title')}
          </h2>
          {isStaff && (
            <Link to="/admin" className="uni-btn-secondary px-3 py-1.5 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-purple-600 dark:text-violet-400" />
              <span>{t('nav.admin')}</span>
            </Link>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {homeMenuItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="uni-card flex items-center gap-3 p-4 transition-transform hover:-translate-y-0.5"
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${item.color} text-white shadow-sm`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Featured Games Quick Launch */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
            {t('games.sectionTitle')}
          </h2>
          <Link to="/games" className="uni-btn-secondary px-3 py-1.5 text-xs">
            <span>{t('games.viewAll')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {featuredGames.map((game) => (
            <GameCard key={game.slug} game={game} />
          ))}
        </div>
      </section>
    </div>
  );
}
