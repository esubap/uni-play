import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Flag,
  Gamepad2,
  GraduationCap,
  LogOut,
  Megaphone,
  Pencil,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { UserAvatar } from '@/components/common/UserAvatar';
import { AchievementsGrid } from '@/components/profile/AchievementsGrid';
import { useAuth } from '@/hooks/useAuth';
import { fetchAnnouncements, submitReport } from '@/services/adminService';
import type { AnnouncementItem } from '@/types';

export function DashboardPage() {
  const { t } = useTranslation();
  const { user, profile, stats, achievements, refreshProfile, signOut } = useAuth();
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);

  useEffect(() => {
    void fetchAnnouncements(true).then(setAnnouncements);
  }, []);

  const displayName =
    profile?.full_name ??
    (user?.user_metadata?.full_name as string | undefined) ??
    'Uni Play Member';
  const displayUsername =
    profile?.username ?? (user?.user_metadata?.username as string | undefined) ?? 'member';

  const totalGames = stats?.total_games ?? 0;
  const winRate = totalGames > 0 ? Math.round(((stats?.wins ?? 0) / totalGames) * 100) : 0;
  const needsProfileCompletion = Boolean(profile && (!profile.bio || !profile.avatar_url));

  const handleReportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || reportReason.trim().length < 3) return;
    await submitReport({
      reporterId: user.id,
      targetType: 'other',
      reason: reportReason,
    });
    setReportReason('');
    setReportSent(true);
    window.setTimeout(() => setReportSent(false), 3000);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <BackButton fallbackTo="/" />
      {/* Active Admin Announcements */}
      {announcements.length > 0 && (
        <div className="space-y-3">
          {announcements.slice(0, 2).map((ann) => (
            <div
              key={ann.id}
              className="flex items-start gap-3 rounded-2xl border border-purple-200 bg-purple-50/80 p-4 dark:border-violet-500/30 dark:bg-violet-500/10"
            >
              <Megaphone className="mt-0.5 h-5 w-5 shrink-0 text-purple-600 dark:text-violet-400" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-violet-300">
                  {t('admin.announcements.bannerTitle')}
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{ann.title}</p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{ann.body}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Header Card */}
      <section className="uni-card relative overflow-hidden p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <UserAvatar name={displayName} avatarUrl={profile?.avatar_url} size="xl" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  {t('dashboard.accountActive')}
                </span>
                {profile && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
                    <ShieldCheck className="h-3 w-3" />
                    {t('dashboard.roleLabel')}: {t(`admin.roles.${profile.role}`)}
                  </span>
                )}
              </div>
              <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                {t('dashboard.welcome', { name: displayName })}
              </h1>
              <p className="text-xs font-semibold text-purple-600 dark:text-violet-400">
                @{displayUsername}
              </p>
              {profile?.bio ? (
                <p className="mt-1.5 max-w-xl text-xs text-slate-600 dark:text-slate-300">
                  {profile.bio}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {t('dashboard.subtitle')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to="/profile" className="uni-btn-secondary text-xs">
              <Pencil className="h-3.5 w-3.5" />
              <span>{t('dashboard.editProfile')}</span>
            </Link>
            <Link to="/games" className="uni-btn-primary text-xs">
              <Gamepad2 className="h-4 w-4" />
              <span>{t('dashboard.openGames')}</span>
            </Link>
            <button type="button" onClick={() => void signOut()} className="uni-btn-secondary text-xs">
              <LogOut className="h-4 w-4" />
              <span>{t('nav.logout')}</span>
            </button>
          </div>
        </div>

        {!profile && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <span>{t('dashboard.profileMissing')}</span>
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white hover:bg-amber-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t('dashboard.refresh')}</span>
            </button>
          </div>
        )}

        {needsProfileCompletion && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-purple-200 bg-purple-50/70 p-3.5 text-xs text-purple-900 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-purple-600 dark:text-violet-400" />
              <span>{t('dashboard.completeProfileTip')}</span>
            </span>
            <Link
              to="/profile"
              className="rounded-lg bg-purple-600 px-3 py-1.5 font-bold text-white hover:bg-purple-700"
            >
              {t('dashboard.editProfile')}
            </Link>
          </div>
        )}
      </section>

      <div className="grid gap-6 md:grid-cols-12">
        {/* Academic & Campus Info */}
        <section className="uni-card p-6 md:col-span-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <GraduationCap className="h-5 w-5 text-purple-600 dark:text-violet-400" />
            <span>{t('dashboard.academicInfo')}</span>
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="uni-surface flex items-center justify-between px-4 py-2.5">
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t('auth.fields.university')}
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-white">
                {profile?.university ?? (user?.user_metadata?.university as string) ?? '—'}
              </dd>
            </div>
            <div className="uni-surface flex items-center justify-between px-4 py-2.5">
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t('auth.fields.department')}
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-white">
                {profile?.department ?? (user?.user_metadata?.department as string) ?? '—'}
              </dd>
            </div>
            <div className="uni-surface flex items-center justify-between px-4 py-2.5">
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t('auth.fields.academicYear')}
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-white">
                {profile?.academic_year ?? (user?.user_metadata?.academic_year as string) ?? '—'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Stats & Quick Actions */}
        <section className="uni-card flex flex-col justify-between p-6 md:col-span-7">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Trophy className="h-5 w-5 text-purple-600 dark:text-violet-400" />
              <span>{t('dashboard.statsSummary')}</span>
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-6">
              {[
                { label: t('profilePreview.wins'), value: stats?.wins ?? 0 },
                { label: t('profilePreview.losses'), value: stats?.losses ?? 0 },
                { label: t('profilePreview.draws'), value: stats?.draws ?? 0 },
                { label: t('dashboard.totalGames'), value: totalGames },
                { label: t('profilePreview.points'), value: stats?.points ?? 0 },
                { label: t('dashboard.winRate'), value: `${winRate}%` },
              ].map((item) => (
                <div key={item.label} className="uni-surface p-3 text-center">
                  <p className="text-xl font-extrabold text-slate-900 dark:text-white">
                    {item.value}
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {item.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 border-t border-slate-200 pt-4 dark:border-navy-700">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('dashboard.quickActions')}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to="/profile" className="uni-btn-secondary text-xs">
                <Pencil className="h-3.5 w-3.5" />
                <span>{t('dashboard.editProfile')}</span>
              </Link>
              <Link to="/games" className="uni-btn-secondary text-xs">
                <Gamepad2 className="h-3.5 w-3.5" />
                <span>{t('dashboard.openGames')}</span>
              </Link>
              <Link to="/matches" className="uni-btn-secondary text-xs">
                <Trophy className="h-3.5 w-3.5" />
                <span>{t('matches.title')}</span>
              </Link>
              <Link to="/settings" className="uni-btn-secondary text-xs">
                <Settings className="h-3.5 w-3.5" />
                <span>{t('dashboard.editSettings')}</span>
              </Link>
              {profile && ['moderator', 'admin', 'super_admin'].includes(profile.role) && (
                <Link to="/admin" className="uni-btn-primary text-xs">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{t('nav.admin')}</span>
                </Link>
              )}
            </div>
          </div>
        </section>
      </div>

      {achievements.length > 0 && <AchievementsGrid items={achievements} />}

      {/* Quick Report Form */}
      <section className="uni-card p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
          <Flag className="h-4 w-4 text-purple-600 dark:text-violet-400" />
          <span>{t('admin.reports.submitTitle')}</span>
        </h2>
        <form onSubmit={handleReportSubmit} className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            minLength={3}
            maxLength={500}
            required
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder={t('admin.reports.submitPlaceholder')}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-navy-700 dark:bg-navy-800 dark:text-white"
          />
          <button type="submit" className="uni-btn-secondary text-xs">
            {t('admin.reports.submitButton')}
          </button>
        </form>
        {reportSent && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            <span>{t('admin.reports.submitSuccess')}</span>
          </p>
        )}
      </section>
    </div>
  );
}
