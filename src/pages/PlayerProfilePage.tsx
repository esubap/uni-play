import { useEffect, useState } from 'react';
import { ArrowLeft, GraduationCap, Loader2 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { AchievementsGrid } from '@/components/profile/AchievementsGrid';
import { fetchPlayerProfileByUsername } from '@/services/profileService';
import type { PublicPlayerView } from '@/types';

export function PlayerProfilePage() {
  const { username = '' } = useParams();
  const { t } = useTranslation();
  const [player, setPlayer] = useState<PublicPlayerView | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchPlayerProfileByUsername(username)
      .then((res) => {
        if (active) setPlayer(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [username]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-purple-600 dark:text-violet-400" />
      </div>
    );
  }

  if (!player) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="uni-card p-8">
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {t('profile.notFoundTitle')}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {t('profile.notFoundDesc', { username })}
          </p>
          <Link to="/dashboard" className="uni-btn-primary mt-6">
            <ArrowLeft className="h-4 w-4" />
            <span>{t('pages.backHome')}</span>
          </Link>
        </div>
      </div>
    );
  }

  const { profile, stats, achievements } = player;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <section className="uni-card p-6 sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <UserAvatar name={profile.full_name} avatarUrl={profile.avatar_url} size="xl" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                  {profile.full_name}
                </h1>
                <RoleBadge role={profile.role} />
              </div>
              <p className="text-xs font-semibold text-purple-600 dark:text-violet-400">
                @{profile.username}
              </p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <GraduationCap className="h-3.5 w-3.5" />
                <span>
                  {profile.university} · {profile.department} ({profile.academic_year})
                </span>
              </p>
              {profile.bio && (
                <p className="mt-2 max-w-xl text-sm text-slate-700 dark:text-slate-200">
                  {profile.bio}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {[
              { label: t('profilePreview.wins'), value: stats?.wins ?? 0 },
              { label: t('profilePreview.losses'), value: stats?.losses ?? 0 },
              { label: t('profilePreview.draws'), value: stats?.draws ?? 0 },
              { label: t('profilePreview.points'), value: stats?.points ?? 0 },
            ].map((item) => (
              <div key={item.label} className="uni-surface px-3 py-2.5 text-center">
                <p className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {item.value}
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {item.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <AchievementsGrid items={achievements} />
    </div>
  );
}
