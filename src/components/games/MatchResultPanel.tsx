import { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Coffee,
  Eye,
  Handshake,
  Loader2,
  RotateCcw,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/utils/cn';

export interface MatchParticipantResult {
  id: string;
  fullName: string;
  username?: string;
  avatarUrl?: string | null;
  statLabel: string;
  statValue: string;
}

interface MatchResultPanelProps {
  player1: MatchParticipantResult;
  player2: MatchParticipantResult;
  winnerId: string | null;
  isDraw: boolean;
  matchDateIso?: string | null;
  durationSeconds?: number | null;
  detailsSummary?: string | null;
  rematchAcceptedByMe?: boolean;
  rematchAcceptedByOpponent?: boolean;
  rematchPending?: boolean;
  isMultiplayer?: boolean;
  onPlayAgain: () => void;
  onRematch?: () => void | Promise<void>;
}

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function MatchResultPanel({
  player1,
  player2,
  winnerId,
  isDraw,
  matchDateIso,
  durationSeconds,
  detailsSummary,
  rematchAcceptedByMe = false,
  rematchAcceptedByOpponent = false,
  rematchPending = false,
  isMultiplayer = false,
  onPlayAgain,
  onRematch,
}: MatchResultPanelProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [showDetails, setShowDetails] = useState(false);
  const [localRematchPending, setLocalRematchPending] = useState(false);
  const [rematchError, setRematchError] = useState<string | null>(null);

  const isBusy = rematchPending || localRematchPending;

  const handleRematchClick = async () => {
    if (!onRematch || isBusy) return;
    setRematchError(null);
    setLocalRematchPending(true);
    try {
      await onRematch();
    } catch (err) {
      setRematchError(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setLocalRematchPending(false);
    }
  };

  const opponentId =
    isMultiplayer && user
      ? player1.id === user.id
        ? player2.id
        : player1.id
      : null;
  const inviteLink = opponentId
    ? `/social?tab=invites&recipient=${encodeURIComponent(opponentId)}`
    : '/social?tab=invites';

  const renderCard = (participant: MatchParticipantResult) => {
    const isWinner = !isDraw && winnerId === participant.id;
    const isLoser = !isDraw && winnerId !== null && winnerId !== participant.id;

    return (
      <div
        className={cn(
          'flex flex-col items-center rounded-2xl border p-5 text-center transition-all',
          isWinner &&
            'border-amber-400 bg-amber-50/70 ring-2 ring-amber-400/30 dark:border-amber-400/60 dark:bg-amber-500/10',
          isLoser &&
            'border-slate-200 bg-slate-50/80 dark:border-navy-700 dark:bg-navy-800/60',
          isDraw &&
            'border-blue-300 bg-blue-50/60 dark:border-blue-500/40 dark:bg-blue-500/10'
        )}
      >
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wider',
            isWinner && 'bg-amber-400 text-slate-950',
            isLoser && 'bg-slate-200 text-slate-700 dark:bg-navy-700 dark:text-slate-200',
            isDraw && 'bg-blue-600 text-white'
          )}
        >
          {isWinner && <Trophy className="h-3.5 w-3.5" />}
          {isDraw && <Handshake className="h-3.5 w-3.5" />}
          <span>
            {isDraw
              ? t('matchResult.draw')
              : isWinner
                ? t('matchResult.winner')
                : t('matchResult.loser')}
          </span>
        </span>

        <div className="mt-4">
          <UserAvatar
            name={participant.fullName}
            avatarUrl={participant.avatarUrl}
            size="xl"
          />
        </div>

        <h3 className="mt-3 text-lg font-extrabold text-slate-900 dark:text-white">
          {participant.fullName}
        </h3>
        {participant.username && (
          <p className="text-xs font-semibold text-purple-600 dark:text-violet-400">
            @{participant.username}
          </p>
        )}

        <div className="mt-4 w-full rounded-xl border border-slate-200/80 bg-white/80 px-4 py-2.5 dark:border-navy-700 dark:bg-navy-900/70">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {participant.statLabel}
          </p>
          <p className="text-base font-extrabold text-slate-900 dark:text-white">
            {participant.statValue}
          </p>
        </div>
      </div>
    );
  };

  return (
    <section className="uni-card space-y-6 p-6 shadow-glow animate-fade-up">
      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
          <Sparkles className="h-3.5 w-3.5" />
          <span>{t('matchResult.title')}</span>
        </span>
      </div>

      {/* Side-by-side comparison */}
      <div className="grid gap-4 sm:grid-cols-2">
        {renderCard(player1)}
        {renderCard(player2)}
      </div>

      {/* Match metadata */}
      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        {matchDateIso && (
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            <span>{new Date(matchDateIso).toLocaleString()}</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          <span>
            {t('matchResult.duration')}: {formatDuration(durationSeconds)}
          </span>
        </span>
      </div>

      {isMultiplayer && (rematchAcceptedByMe || rematchAcceptedByOpponent) && (
        <div
          className={cn(
            'rounded-xl border px-4 py-3 text-center text-xs font-bold',
            !rematchAcceptedByMe && rematchAcceptedByOpponent
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'border-purple-200 bg-purple-50/70 text-purple-800 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200'
          )}
        >
          {rematchAcceptedByMe && !rematchAcceptedByOpponent
            ? t('matchResult.waitingRematchOpponent')
            : !rematchAcceptedByMe && rematchAcceptedByOpponent
              ? t('matchResult.opponentWantsRematch')
              : t('matchResult.rematchStarting')}
        </div>
      )}

      {rematchError && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-center text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
          {rematchError}
        </div>
      )}

      {showDetails && detailsSummary && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 dark:border-navy-700 dark:bg-navy-800/80 dark:text-slate-200">
          {detailsSummary}
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-200 pt-5 dark:border-navy-700">
        {isMultiplayer && onRematch ? (
          <>
            <button
              type="button"
              disabled={isBusy || rematchAcceptedByMe}
              onClick={() => void handleRematchClick()}
              className={cn(
                'inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition-all disabled:opacity-60',
                !rematchAcceptedByMe && rematchAcceptedByOpponent
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-gradient-to-r from-purple-600 to-blue-600 hover:opacity-95'
              )}
            >
              {isBusy || (rematchAcceptedByMe && !rematchAcceptedByOpponent) ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              <span>
                {rematchAcceptedByMe
                  ? t('matchResult.rematchAccepted')
                  : rematchAcceptedByOpponent
                    ? t('matchResult.acceptRematch')
                    : t('matchResult.playAgain')}
              </span>
            </button>

            <button type="button" onClick={onPlayAgain} className="uni-btn-secondary text-xs">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('lobby.backToLobby')}</span>
            </button>
          </>
        ) : (
          <button type="button" onClick={onPlayAgain} className="uni-btn-primary text-xs">
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t('matchResult.playAgain')}</span>
          </button>
        )}

        {detailsSummary && (
          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            className="uni-btn-secondary text-xs"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>{t('matchResult.viewDetails')}</span>
          </button>
        )}

        {isMultiplayer && (
          <Link to={inviteLink} className="uni-btn-secondary text-xs">
            <Coffee className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>{t('matchResult.inviteTreat')}</span>
          </Link>
        )}

        <Link to="/games" className="uni-btn-secondary text-xs">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t('matchResult.returnToCenter')}</span>
        </Link>
      </div>
    </section>
  );
}
