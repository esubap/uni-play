import { useEffect, useMemo, useState } from 'react';
import { Eye, Gamepad2, History, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { UserAvatar } from '@/components/common/UserAvatar';
import { GAME_CATALOG } from '@/games/catalog';
import { useAuth } from '@/hooks/useAuth';
import { fetchAllMatchHistoryForUser } from '@/services/gameService';
import type { GameResultItem, GameSlug } from '@/types';
import { cn } from '@/utils/cn';

type OutcomeFilter = 'all' | 'wins' | 'losses' | 'draws';

export function MatchesPage() {
  const { t } = useTranslation();
  const { user, stats } = useAuth();
  const [gameFilter, setGameFilter] = useState<GameSlug | 'all'>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');
  const [matches, setMatches] = useState<GameResultItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    void fetchAllMatchHistoryForUser(user.id, gameFilter, 40)
      .then((rows) => {
        if (active) setMatches(rows);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [gameFilter, user]);

  const filteredMatches = useMemo(() => {
    if (!user || outcomeFilter === 'all') return matches;
    return matches.filter((m) => {
      if (outcomeFilter === 'draws') return m.is_draw;
      if (outcomeFilter === 'wins') return !m.is_draw && m.winner_id === user.id;
      return !m.is_draw && m.winner_id !== null && m.winner_id !== user.id;
    });
  }, [matches, outcomeFilter, user]);

  const getGameTitle = (slug: GameSlug) => {
    const found = GAME_CATALOG.find((g) => g.slug === slug);
    return found ? t(found.titleKey) : slug;
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 dark:border-navy-700 md:flex-row md:items-end">
        <div className="space-y-1.5">
          <BackButton fallbackTo="/games" />
          <div className="inline-flex items-center gap-2 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
            <History className="h-3.5 w-3.5" />
            <span>{t('matches.navLabel')}</span>
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('matches.title')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {t('matches.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={gameFilter}
            onChange={(e) => setGameFilter(e.target.value as GameSlug | 'all')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-navy-700 dark:bg-navy-800 dark:text-white"
          >
            <option value="all">{t('leaderboard.allGames')}</option>
            {GAME_CATALOG.map((g) => (
              <option key={g.slug} value={g.slug}>
                {t(g.titleKey)}
              </option>
            ))}
          </select>

          <select
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value as OutcomeFilter)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-navy-700 dark:bg-navy-800 dark:text-white"
          >
            <option value="all">{t('matches.filterAllOutcomes')}</option>
            <option value="wins">{t('matches.filterWins')}</option>
            <option value="losses">{t('matches.filterLosses')}</option>
            <option value="draws">{t('matches.filterDraws')}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: t('profilePreview.wins'), value: stats?.wins ?? 0 },
          { label: t('profilePreview.losses'), value: stats?.losses ?? 0 },
          { label: t('profilePreview.draws'), value: stats?.draws ?? 0 },
          { label: t('profilePreview.points'), value: stats?.points ?? 0 },
        ].map((item) => (
          <div key={item.label} className="uni-card p-4 text-center">
            <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {item.value}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              {item.label}
            </p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-purple-600 dark:text-violet-400" />
        </div>
      ) : filteredMatches.length === 0 ? (
        <div className="uni-card flex flex-col items-center gap-3 p-8 text-center">
          <History className="h-9 w-9 text-purple-500/70 dark:text-violet-400/70" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {t('lobby.noHistory')}
          </p>
          <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
            {t('matches.practiceNote')}
          </p>
          <Link to="/games" className="uni-btn-primary mt-1 text-xs">
            <Gamepad2 className="h-4 w-4" />
            <span>{t('hero.ctaPlay')}</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMatches.map((item) => {
            const iWon = !item.is_draw && item.winner_id === user?.id;
            const iLost = !item.is_draw && item.winner_id !== null && item.winner_id !== user?.id;

            return (
              <div
                key={item.id}
                className="uni-card flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded-full bg-purple-100 px-2.5 py-1 text-[11px] font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
                    {getGameTitle(item.game_slug)}
                  </span>

                  <div className="flex items-center gap-2">
                    <UserAvatar
                      name={item.player1?.full_name ?? 'P1'}
                      avatarUrl={item.player1?.avatar_url}
                      size="sm"
                    />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {item.player1?.full_name}
                    </span>
                    <span className="text-xs text-slate-400">{t('lobby.vs')}</span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {item.player2?.full_name}
                    </span>
                    <UserAvatar
                      name={item.player2?.full_name ?? 'P2'}
                      avatarUrl={item.player2?.avatar_url}
                      size="sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-extrabold',
                      item.is_draw && 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-200',
                      iWon && 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
                      iLost && 'bg-slate-200 text-slate-700 dark:bg-navy-700 dark:text-slate-300'
                    )}
                  >
                    {item.is_draw
                      ? t('matchResult.draw')
                      : iWon
                        ? t('matchResult.winner')
                        : t('matchResult.loser')}
                  </span>

                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {new Date(item.created_at).toLocaleDateString()}
                  </span>

                  <Link to={`/matches/${item.session_id}`} className="uni-btn-secondary px-3 py-1.5 text-xs">
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t('matches.viewMatch')}</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
