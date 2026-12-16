import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Ban, Gamepad2, Loader2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GAME_CATALOG } from '@/games/catalog';
import { useAuth } from '@/hooks/useAuth';
import { fetchMyActiveSessions, forfeitMatch } from '@/services/gameService';
import { supabase } from '@/services/supabase';
import type { GameSession } from '@/types';

export function ActiveMatchBanner() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [activeMatches, setActiveMatches] = useState<GameSession[]>([]);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancellingAll, setCancellingAll] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const loadActive = useCallback(async () => {
    if (!user) {
      setActiveMatches([]);
      return;
    }
    try {
      const list = await fetchMyActiveSessions(user.id);
      setActiveMatches(list);
    } catch {
      // Ignore transient polling failures
    }
  }, [user]);

  useEffect(() => {
    if (!user || !supabase) {
      setActiveMatches([]);
      return;
    }

    void loadActive();

    const channel = supabase
      .channel(`active_matches_banner_${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_sessions' },
        () => {
          void loadActive();
        }
      )
      .subscribe();

    const timer = window.setInterval(() => {
      void loadActive();
    }, 5000);

    const onSync = () => {
      void loadActive();
    };
    window.addEventListener('uniplay:notifications-changed', onSync);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('uniplay:notifications-changed', onSync);
      void supabase?.removeChannel(channel);
    };
  }, [loadActive, user]);

  if (!user) return null;

  // Hide the banner for a game while the user is already inside that game's route
  const visibleMatches = activeMatches.filter(
    (m) => location.pathname !== `/games/${m.game_slug}`
  );
  const current = visibleMatches[0];
  if (!current) return null;

  const gameDef = GAME_CATALOG.find((g) => g.slug === current.game_slug);
  const gameTitle = gameDef ? t(gameDef.titleKey) : current.game_slug;
  const opponent =
    current.player1_id === user.id ? current.player2 : current.player1;
  const opponentName = opponent?.full_name ?? t('lobby.opponentFallback');
  const isWaitingMyMove =
    !current.current_turn_user_id || current.current_turn_user_id === user.id;

  const handleCancel = async () => {
    setCancellingId(current.id);
    setCancelError(null);
    const targetId = current.id;
    try {
      await forfeitMatch(targetId);
      setActiveMatches((prev) => prev.filter((m) => m.id !== targetId));
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
      await loadActive();
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : t('auth.errors.unknown'));
      await loadActive();
    } finally {
      setCancellingId(null);
    }
  };

  const handleCancelAll = async () => {
    setCancellingAll(true);
    setCancelError(null);
    const targetIds = visibleMatches.map((m) => m.id);
    try {
      await Promise.all(targetIds.map((id) => forfeitMatch(id)));
      const idSet = new Set(targetIds);
      setActiveMatches((prev) => prev.filter((m) => !idSet.has(m.id)));
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
      await loadActive();
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : t('auth.errors.unknown'));
      await loadActive();
    } finally {
      setCancellingAll(false);
    }
  };

  return (
    <div className="border-b border-emerald-300/80 bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-blue-500/15 px-4 py-2.5 dark:border-emerald-500/30 dark:from-emerald-900/40 dark:via-navy-850 dark:to-blue-900/30">
      <div className="mx-auto flex max-w-5xl flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <Gamepad2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                {t('lobby.activeMatchBadge')}
                {visibleMatches.length > 1 ? ` (1/${visibleMatches.length})` : ''}
              </span>
              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                {gameTitle} · vs {opponentName}
              </span>
            </div>
            <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
              {isWaitingMyMove
                ? t('lobby.waitingYourMove', { name: opponentName })
                : t('lobby.waitingTheirMove', { name: opponentName })}
            </p>
            {cancelError && (
              <p className="mt-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                {cancelError}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => navigate(`/games/${current.game_slug}?session=${current.id}`)}
            className="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow-sm transition-colors hover:bg-emerald-700 sm:flex-initial"
          >
            <span>{t('lobby.returnToGame')}</span>
            <ArrowRight className="h-3 w-3" />
          </button>
          <button
            type="button"
            disabled={cancellingId === current.id || cancellingAll}
            onClick={() => void handleCancel()}
            className="inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700"
          >
            {cancellingId === current.id ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Ban className="h-3 w-3" />
            )}
            <span>{t('lobby.cancelMatchBtn')}</span>
          </button>
          {visibleMatches.length > 1 && (
            <button
              type="button"
              disabled={cancellingId === current.id || cancellingAll}
              onClick={() => void handleCancelAll()}
              className="inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-60 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
            >
              {cancellingAll ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Ban className="h-3 w-3" />
              )}
              <span>{t('lobby.cancelAllMatchesBtn')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
