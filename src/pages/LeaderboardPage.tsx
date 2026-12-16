import { useEffect, useState } from 'react';
import { Award, Loader2, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { GAME_CATALOG } from '@/games/catalog';
import { useAuth } from '@/hooks/useAuth';
import { fetchLeaderboard } from '@/services/gameService';
import type { GameSlug, LeaderboardEntry, LeaderboardTimeframe } from '@/types';
import { cn } from '@/utils/cn';

export function LeaderboardPage() {
  const { t } = useTranslation();
  const { user } = useAuth();

  const [timeframe, setTimeframe] = useState<LeaderboardTimeframe>('all_time');
  const [gameSlug, setGameSlug] = useState<GameSlug | 'all'>('all');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    void fetchLeaderboard(timeframe, gameSlug)
      .then((rows) => {
        if (active) setEntries(rows);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [gameSlug, timeframe, user]);

  const timeframes: Array<{ key: LeaderboardTimeframe; label: string }> = [
    { key: 'weekly', label: t('leaderboard.weekly') },
    { key: 'monthly', label: t('leaderboard.monthly') },
    { key: 'all_time', label: t('leaderboard.allTime') },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 dark:border-navy-700 md:flex-row md:items-end">
        <div className="space-y-1.5">
          <BackButton fallbackTo="/games" />
          <div className="inline-flex items-center gap-2 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
            <Trophy className="h-3.5 w-3.5" />
            <span>{t('nav.leaderboard')}</span>
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('leaderboard.title')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {t('leaderboard.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {timeframes.map((tf) => (
            <button
              key={tf.key}
              type="button"
              onClick={() => setTimeframe(tf.key)}
              className={cn(
                'rounded-xl px-4 py-2 text-xs font-semibold transition-all',
                timeframe === tf.key
                  ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                  : 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
              )}
            >
              {tf.label}
            </button>
          ))}

          <select
            value={gameSlug}
            onChange={(e) => setGameSlug(e.target.value as GameSlug | 'all')}
            aria-label={t('leaderboard.allGames')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-navy-700 dark:bg-navy-800 dark:text-white"
          >
            <option value="all">{t('leaderboard.allGames')}</option>
            {GAME_CATALOG.map((g) => (
              <option key={g.slug} value={g.slug}>
                {t(g.titleKey)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!user ? (
        <div className="uni-card p-8 text-center">
          <Award className="mx-auto h-10 w-10 text-purple-600 dark:text-violet-400" />
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            {t('leaderboard.signInHint')}
          </p>
          <Link to="/auth" className="uni-btn-primary mt-5">
            {t('nav.login')}
          </Link>
        </div>
      ) : loading ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-purple-600 dark:text-violet-400" />
        </div>
      ) : entries.length === 0 ? (
        <div className="uni-card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {t('leaderboard.empty')}
        </div>
      ) : (
        <div className="uni-card overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 dark:border-navy-700 dark:bg-navy-800/70">
              <tr>
                <th className="px-4 py-3 font-bold">{t('leaderboard.rank')}</th>
                <th className="px-4 py-3 font-bold">{t('leaderboard.player')}</th>
                <th className="px-3 py-3 text-center font-bold">{t('leaderboard.wins')}</th>
                <th className="px-3 py-3 text-center font-bold">{t('leaderboard.losses')}</th>
                <th className="px-3 py-3 text-center font-bold">{t('leaderboard.draws')}</th>
                <th className="px-3 py-3 text-center font-bold">{t('leaderboard.total')}</th>
                <th className="px-3 py-3 text-center font-bold">{t('leaderboard.winRate')}</th>
                <th className="px-4 py-3 text-right font-bold">{t('leaderboard.points')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-700/70">
              {entries.map((entry) => {
                const isMe = entry.user_id === user.id;
                return (
                  <tr
                    key={entry.user_id}
                    className={cn(
                      'transition-colors hover:bg-slate-50/80 dark:hover:bg-navy-800/50',
                      isMe && 'bg-purple-50/70 dark:bg-violet-500/10'
                    )}
                  >
                    <td className="px-4 py-3 font-extrabold">
                      <span
                        className={cn(
                          'inline-flex h-7 w-7 items-center justify-center rounded-full text-xs',
                          entry.rank === 1 && 'bg-amber-400 text-slate-950',
                          entry.rank === 2 && 'bg-slate-300 text-slate-900',
                          entry.rank === 3 && 'bg-amber-700 text-white',
                          entry.rank > 3 && 'text-slate-600 dark:text-slate-300'
                        )}
                      >
                        {entry.rank}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/players/${entry.username}`}
                        className="flex items-center gap-3 hover:underline"
                      >
                        <UserAvatar
                          name={entry.full_name}
                          avatarUrl={entry.avatar_url}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate font-bold text-slate-900 dark:text-white">
                              {entry.full_name}
                            </p>
                            <RoleBadge role={entry.role} />
                          </div>
                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            @{entry.username} · {entry.university}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-center font-bold text-emerald-600 dark:text-emerald-400">
                      {entry.wins}
                    </td>
                    <td className="px-3 py-3 text-center text-slate-600 dark:text-slate-300">
                      {entry.losses}
                    </td>
                    <td className="px-3 py-3 text-center text-slate-600 dark:text-slate-300">
                      {entry.draws}
                    </td>
                    <td className="px-3 py-3 text-center text-slate-600 dark:text-slate-300">
                      {entry.total_games}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold">{entry.win_rate}%</td>
                    <td className="px-4 py-3 text-right font-extrabold text-purple-600 dark:text-violet-300">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
