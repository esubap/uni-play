import {
  ArrowRight,
  Award,
  CheckCircle2,
  Coffee,
  CupSoda,
  Gamepad2,
  Languages,
  MessageCircleHeart,
  Sparkles,
  Trophy,
  Utensils,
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
  const featuredGames = [
    GAME_CATALOG[6], // Math Challenge
    GAME_CATALOG[4], // Chess
    GAME_CATALOG[0], // Tic Tac Toe
  ];

  const featureItems = [
    {
      icon: Gamepad2,
      title: t('features.items.games.title'),
      description: t('features.items.games.description'),
      gradient: 'from-purple-600 to-violet-600',
    },
    {
      icon: Trophy,
      title: t('features.items.results.title'),
      description: t('features.items.results.description'),
      gradient: 'from-violet-600 to-blue-600',
    },
    {
      icon: MessageCircleHeart,
      title: t('features.items.social.title'),
      description: t('features.items.social.description'),
      gradient: 'from-blue-600 to-indigo-600',
    },
    {
      icon: Languages,
      title: t('features.items.multilingual.title'),
      description: t('features.items.multilingual.description'),
      gradient: 'from-purple-600 to-blue-600',
    },
  ];

  const treatItems = [
    { icon: Coffee, label: t('treats.coffee'), accent: 'text-amber-600 dark:text-amber-400' },
    { icon: CupSoda, label: t('treats.tea'), accent: 'text-emerald-600 dark:text-emerald-400' },
    { icon: Sparkles, label: t('treats.juice'), accent: 'text-blue-600 dark:text-blue-400' },
    { icon: Utensils, label: t('treats.snacks'), accent: 'text-purple-600 dark:text-violet-400' },
  ];

  return (
    <div className="space-y-16 pb-16">
      {/* Hero section */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-purple-50/70 via-white to-white py-14 dark:border-navy-700/70 dark:from-navy-950 dark:via-navy-900 dark:to-navy-900 sm:py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-purple-500/15 blur-3xl dark:bg-purple-600/20"
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-6 lg:col-span-7 animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-purple-200 bg-white/90 px-3.5 py-1.5 text-xs font-bold text-purple-700 shadow-sm dark:border-violet-500/30 dark:bg-navy-850 dark:text-violet-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t('hero.badge')}</span>
              <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] dark:bg-violet-500/20">
                {t('app.stageBadge')}
              </span>
            </div>

            <div className="space-y-3">
              <p className="text-sm font-bold uppercase tracking-wider text-purple-600 dark:text-violet-400">
                {t('app.tagline')}
              </p>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
                {t('hero.titleStart')}{' '}
                <span className="bg-gradient-to-r from-purple-600 via-violet-600 to-blue-600 bg-clip-text text-transparent dark:from-purple-300 dark:via-violet-300 dark:to-blue-300">
                  {t('hero.titleHighlight')}
                </span>
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                {t('hero.description')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link to="/games" className="uni-btn-primary">
                <Gamepad2 className="h-4 w-4" />
                <span>{t('hero.ctaPlay')}</span>
              </Link>
              <Link to="/auth" className="uni-btn-secondary">
                <span>{t('hero.ctaRegister')}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 sm:max-w-lg">
              <div className="uni-surface px-3 py-2.5 text-center">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t('hero.statGames')}
                </p>
              </div>
              <div className="uni-surface px-3 py-2.5 text-center">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t('hero.statLanguages')}
                </p>
              </div>
              <div className="uni-surface px-3 py-2.5 text-center">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t('hero.statCommunity')}
                </p>
              </div>
            </div>
          </div>

          {/* Real Player Card (logged-in user) or Guest Invitation Card */}
          <div className="lg:col-span-5 animate-fade-up">
            <div className="uni-card relative overflow-hidden p-6 shadow-glow">
              <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-r from-purple-600 via-violet-600 to-blue-600 opacity-90" />
              <div className="relative pt-8">
                {user && profile ? (
                  <>
                    <div className="flex items-end justify-between gap-4">
                      <UserAvatar
                        name={profile.full_name}
                        avatarUrl={profile.avatar_url}
                        size="lg"
                        className="h-16 w-16 border-4 border-white shadow-md dark:border-navy-850"
                      />
                      <Link
                        to="/profile"
                        className="rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 transition-colors hover:bg-purple-200 dark:bg-violet-500/20 dark:text-violet-200 dark:hover:bg-violet-500/30"
                      >
                        {t('profilePreview.title')}
                      </Link>
                    </div>

                    <div className="mt-4">
                      <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                        {profile.full_name}
                      </h2>
                      <p className="text-xs font-semibold text-purple-600 dark:text-violet-400">
                        @{profile.username}
                      </p>
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                        {profile.university}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {profile.department} · {profile.academic_year}
                      </p>
                    </div>

                    <div className="mt-5 grid grid-cols-4 gap-2">
                      {[
                        { label: t('profilePreview.wins'), value: String(stats?.wins ?? 0) },
                        { label: t('profilePreview.losses'), value: String(stats?.losses ?? 0) },
                        { label: t('profilePreview.draws'), value: String(stats?.draws ?? 0) },
                        { label: t('profilePreview.points'), value: String(stats?.points ?? 0) },
                      ].map((stat) => (
                        <div key={stat.label} className="uni-surface p-2.5 text-center">
                          <p className="text-base font-extrabold text-slate-900 dark:text-white">
                            {stat.value}
                          </p>
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {stat.label}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-3">
                      <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {t('profilePreview.subtitle')}
                      </p>
                      <Link to="/profile" className="uni-btn-secondary shrink-0 px-3 py-1.5 text-xs">
                        {t('profilePreview.viewProfile')}
                      </Link>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-end justify-between gap-4">
                      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-4 border-white bg-gradient-to-br from-purple-600 to-blue-600 text-white shadow-md dark:border-navy-850">
                        <Gamepad2 className="h-7 w-7" />
                      </div>
                      <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
                        {t('profilePreview.title')}
                      </span>
                    </div>

                    <div className="mt-4">
                      <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                        {t('profilePreview.guestTitle')}
                      </h2>
                      <p className="text-xs font-semibold text-purple-600 dark:text-violet-400">
                        {t('profilePreview.guestHandle')}
                      </p>
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                        {t('profilePreview.guestUniversity')}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t('profilePreview.guestDepartment')}
                      </p>
                    </div>

                    <div className="mt-5 grid grid-cols-4 gap-2">
                      {[
                        { label: t('profilePreview.wins'), value: '0' },
                        { label: t('profilePreview.losses'), value: '0' },
                        { label: t('profilePreview.draws'), value: '0' },
                        { label: t('profilePreview.points'), value: '0' },
                      ].map((stat) => (
                        <div key={stat.label} className="uni-surface p-2.5 text-center">
                          <p className="text-base font-extrabold text-slate-900 dark:text-white">
                            {stat.value}
                          </p>
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {stat.label}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {t('profilePreview.subtitle')}
                      </p>
                      <Link to="/auth" className="uni-btn-primary shrink-0 px-3.5 py-1.5 text-xs">
                        {t('nav.register')}
                      </Link>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core pillars */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
            {t('features.sectionTitle')}
          </h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t('features.sectionSubtitle')}
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {featureItems.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="uni-card p-5 hover:-translate-y-0.5">
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${item.gradient} text-white shadow-sm`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Featured games preview */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
              {t('games.sectionTitle')}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {t('games.sectionSubtitle')}
            </p>
          </div>
          <Link to="/games" className="uni-btn-secondary shrink-0 text-xs">
            <span>{t('games.viewAll')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-7 grid gap-5 md:grid-cols-3">
          {featuredGames.map((game) => (
            <GameCard key={game.slug} game={game} />
          ))}
        </div>
      </section>

      {/* Voluntary treat invitations & build status */}
      <section className="mx-auto grid max-w-7xl gap-6 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
        <div className="uni-card p-6 lg:col-span-7">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
            <Award className="h-3.5 w-3.5" />
            {t('treats.badge')}
          </span>
          <h2 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
            {t('treats.title')}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t('treats.description')}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {treatItems.map((treat) => {
              const Icon = treat.icon;
              return (
                <div
                  key={treat.label}
                  className="uni-surface flex items-center gap-2.5 px-3.5 py-3"
                >
                  <Icon className={`h-5 w-5 shrink-0 ${treat.accent}`} />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {treat.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="uni-card flex flex-col justify-between p-6 lg:col-span-5">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {t('roadmap.title')}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {t('roadmap.subtitle')}
            </p>
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{t('roadmap.currentStage')}</span>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <Link to="/settings" className="uni-btn-secondary text-xs">
              {t('nav.settings')}
            </Link>
            <Link to="/games" className="uni-btn-primary text-xs">
              {t('nav.games')}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
