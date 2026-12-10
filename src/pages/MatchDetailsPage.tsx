import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MatchResultPanel } from '@/components/games/MatchResultPanel';
import { GAME_CATALOG } from '@/games/catalog';
import { useAuth } from '@/hooks/useAuth';
import {
  fetchMatchResultBySessionId,
  fetchSessionById,
  requestMatchRematch,
  subscribeToGameSession,
} from '@/services/gameService';
import type { GameResultItem, GameSession } from '@/types';

export function MatchDetailsPage() {
  const { sessionId = '' } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();

  const [result, setResult] = useState<GameResultItem | null>(null);
  const [session, setSession] = useState<GameSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [rematchBusy, setRematchBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      fetchMatchResultBySessionId(sessionId),
      fetchSessionById(sessionId),
    ])
      .then(([resData, sessData]) => {
        if (!active) return;
        setResult(resData);
        setSession(sessData);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  useEffect(() => {
    if (!session?.id) return;
    return subscribeToGameSession(session.id, (updated) => {
      setSession(updated);
      if (updated.rematch_session_id) {
        navigate(`/games/${updated.game_slug}?session=${updated.rematch_session_id}`);
      }
    });
  }, [navigate, session?.id]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-purple-600 dark:text-violet-400" />
      </div>
    );
  }

  if (!result) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="uni-card p-8">
          <p className="text-base font-bold text-slate-900 dark:text-white">
            {t('matches.notFound')}
          </p>
          <Link to="/matches" className="uni-btn-primary mt-5">
            <ArrowLeft className="h-4 w-4" />
            <span>{t('matches.backToHistory')}</span>
          </Link>
        </div>
      </div>
    );
  }

  const gameMeta = GAME_CATALOG.find((g) => g.slug === result.game_slug);
  const canRematch = Boolean(
    session && user && (user.id === session.player1_id || user.id === session.player2_id)
  );

  const handleRematch = async () => {
    if (!session || rematchBusy) return;
    setRematchBusy(true);
    try {
      const updated = await requestMatchRematch(session.id);
      setSession(updated);
      if (updated.rematch_session_id) {
        navigate(`/games/${updated.game_slug}?session=${updated.rematch_session_id}`);
      }
    } finally {
      setRematchBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/matches"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 hover:underline dark:text-violet-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('matches.backToHistory')}</span>
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {gameMeta ? t(gameMeta.titleKey) : result.game_slug}
          </h1>
        </div>
      </div>

      <MatchResultPanel
        isMultiplayer={canRematch}
        player1={{
          id: result.player1_id,
          fullName: result.player1?.full_name ?? 'Player 1',
          username: result.player1?.username,
          avatarUrl: result.player1?.avatar_url,
          statLabel: t('matches.scoreLabel'),
          statValue:
            result.game_slug === 'math-challenge'
              ? `${result.player1_score} / 10`
              : `${result.player1_score}`,
        }}
        player2={{
          id: result.player2_id ?? 'p2',
          fullName: result.player2?.full_name ?? 'Player 2',
          username: result.player2?.username,
          avatarUrl: result.player2?.avatar_url,
          statLabel: t('matches.scoreLabel'),
          statValue:
            result.game_slug === 'math-challenge'
              ? `${result.player2_score} / 10`
              : `${result.player2_score}`,
        }}
        winnerId={result.winner_id}
        isDraw={result.is_draw}
        matchDateIso={result.created_at}
        durationSeconds={result.duration_seconds}
        detailsSummary={JSON.stringify(result.summary)}
        rematchAcceptedByMe={
          session && user
            ? user.id === session.player1_id
              ? session.rematch_p1_accepted
              : session.rematch_p2_accepted
            : false
        }
        rematchAcceptedByOpponent={
          session && user
            ? user.id === session.player1_id
              ? session.rematch_p2_accepted
              : session.rematch_p1_accepted
            : false
        }
        rematchPending={rematchBusy}
        onPlayAgain={() => navigate(`/games/${result.game_slug}`)}
        onRematch={canRematch ? () => void handleRematch() : undefined}
      />
    </div>
  );
}
