import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Flag,
  Hand,
  History,
  Loader2,
  Scissors,
  Shield,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { InGameChat } from '@/components/games/InGameChat';
import { MatchCancelledCard } from '@/components/games/MatchCancelledCard';
import { MatchResultPanel } from '@/components/games/MatchResultPanel';
import { MultiplayerLobby } from '@/components/games/MultiplayerLobby';
import { TurnWaitBanner, useTurnWaitNotice } from '@/components/games/TurnWaitBanner';
import { useAuth } from '@/hooks/useAuth';
import { useSessionQueryJoin } from '@/hooks/useSessionQueryJoin';
import {
  fetchGameMatchHistory,
  fetchSessionById,
  forfeitMatch,
  requestMatchRematch,
  submitRpsMove,
  subscribeToGameSession,
} from '@/services/gameService';
import type { GameResultItem, GameSession, RpsChoice, RpsRoundHistoryItem } from '@/types';
import { cn } from '@/utils/cn';

type Mode = 'lobby' | 'multiplayer' | 'practice';

const CHOICES: Array<{ key: RpsChoice; icon: typeof Hand }> = [
  { key: 'rock', icon: Shield },
  { key: 'paper', icon: Hand },
  { key: 'scissors', icon: Scissors },
];

function resolveRpsRound(p1: RpsChoice, p2: RpsChoice): 'p1' | 'p2' | 'draw' {
  if (p1 === p2) return 'draw';
  if (
    (p1 === 'rock' && p2 === 'scissors') ||
    (p1 === 'scissors' && p2 === 'paper') ||
    (p1 === 'paper' && p2 === 'rock')
  ) {
    return 'p1';
  }
  return 'p2';
}

export function RockPaperScissorsPage() {
  const { t } = useTranslation();
  const { user, profile, refreshProfile } = useAuth();

  const [mode, setMode] = useState<Mode>('lobby');
  const [totalRounds, setTotalRounds] = useState<1 | 3 | 5>(3);
  const [session, setSession] = useState<GameSession | null>(null);
  const [history, setHistory] = useState<GameResultItem[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyMove, setBusyMove] = useState(false);
  const [submittedChoiceThisRound, setSubmittedChoiceThisRound] = useState<RpsChoice | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleQueryJoined = useCallback((joined: GameSession) => {
    setSubmittedChoiceThisRound(null);
    setSession(joined);
    setMode('multiplayer');
  }, []);
  useSessionQueryJoin('rock-paper-scissors', handleQueryJoined);

  // Practice mode state
  const [practiceRound, setPracticeRound] = useState(1);
  const [practiceP1Score, setPracticeP1Score] = useState(0);
  const [practiceP2Score, setPracticeP2Score] = useState(0);
  const [practiceHistory, setPracticeHistory] = useState<RpsRoundHistoryItem[]>([]);
  const [practiceDone, setPracticeDone] = useState(false);
  const [practiceStartTime, setPracticeStartTime] = useState(Date.now());
  const [practiceEndTime, setPracticeEndTime] = useState<number | null>(null);

  const loadHistory = useCallback(async () => {
    const items = await fetchGameMatchHistory('rock-paper-scissors', user?.id, 6);
    setHistory(items);
  }, [user?.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (mode !== 'multiplayer' || !session?.id) return;
    const unsubscribe = subscribeToGameSession(session.id, (updated) => {
      setSession((prev) => {
        const prevRound = (prev?.state?.current_round as number | undefined) ?? 1;
        const nextRound = (updated.state?.current_round as number | undefined) ?? 1;
        if (nextRound !== prevRound || updated.status === 'completed') {
          setSubmittedChoiceThisRound(null);
        }
        return updated;
      });
      if (updated.status === 'completed') {
        void loadHistory();
        void refreshProfile();
      }
      if (updated.rematch_session_id) {
        void fetchSessionById(updated.rematch_session_id).then((nextSess) => {
          if (nextSess) {
            setSubmittedChoiceThisRound(null);
            setSession(nextSess);
          }
        });
      }
    });
    return unsubscribe;
  }, [loadHistory, mode, refreshProfile, session?.id]);

  const startPractice = () => {
    setErrorMsg(null);
    setPracticeRound(1);
    setPracticeP1Score(0);
    setPracticeP2Score(0);
    setPracticeHistory([]);
    setPracticeDone(false);
    setPracticeStartTime(Date.now());
    setPracticeEndTime(null);
    setMode('practice');
  };

  const handlePracticeChoice = (choice: RpsChoice) => {
    if (practiceDone) return;
    const botChoices: RpsChoice[] = ['rock', 'paper', 'scissors'];
    const botChoice = botChoices[Math.floor(Math.random() * 3)];
    const winner = resolveRpsRound(choice, botChoice);

    const nextP1 = practiceP1Score + (winner === 'p1' ? 1 : 0);
    const nextP2 = practiceP2Score + (winner === 'p2' ? 1 : 0);
    const nextHistory = [
      ...practiceHistory,
      { round: practiceRound, p1_choice: choice, p2_choice: botChoice, winner },
    ];

    setPracticeP1Score(nextP1);
    setPracticeP2Score(nextP2);
    setPracticeHistory(nextHistory);

    const needed = Math.ceil(totalRounds / 2);
    if (nextP1 >= needed || nextP2 >= needed || practiceRound >= totalRounds) {
      setPracticeDone(true);
      setPracticeEndTime(Date.now());
    } else {
      setPracticeRound((r) => r + 1);
    }
  };

  const handleMultiplayerChoice = async (choice: RpsChoice) => {
    if (!session || !user || busyMove || session.status !== 'active') return;
    setBusyMove(true);
    setErrorMsg(null);
    try {
      const prevRound = (session.state?.current_round as number | undefined) ?? 1;
      const updated = await submitRpsMove(session.id, choice);
      const nextRound = (updated.state?.current_round as number | undefined) ?? 1;
      if (nextRound === prevRound && updated.status === 'active') {
        setSubmittedChoiceThisRound(choice);
      } else {
        setSubmittedChoiceThisRound(null);
      }
      setSession(updated);
      if (updated.status === 'completed') {
        void loadHistory();
        void refreshProfile();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusyMove(false);
    }
  };

  const handleCopyRoomCode = async () => {
    if (!session?.room_code) return;
    await navigator.clipboard.writeText(session.room_code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const humanName = profile?.full_name ?? t('lobby.guestName');
  const humanUsername = profile?.username;
  const humanAvatar = profile?.avatar_url;

  const mpTotalRounds = (session?.state?.total_rounds as number | undefined) ?? totalRounds;
  const mpCurrentRound = (session?.state?.current_round as number | undefined) ?? 1;
  const mpP1Score = (session?.state?.p1_score as number | undefined) ?? 0;
  const mpP2Score = (session?.state?.p2_score as number | undefined) ?? 0;
  const mpP1Submitted = Boolean(session?.state?.p1_submitted);
  const mpP2Submitted = Boolean(session?.state?.p2_submitted);
  const mpHistory = (session?.state?.history as RpsRoundHistoryItem[] | undefined) ?? [];

  const isP1 = session?.player1_id === user?.id;
  const mySubmitted = isP1 ? mpP1Submitted : mpP2Submitted;
  const opponentSubmitted = isP1 ? mpP2Submitted : mpP1Submitted;
  const opponentName = isP1
    ? (session?.player2?.full_name ?? 'Player')
    : (session?.player1?.full_name ?? 'Player');

  const roundList = mode === 'practice' ? practiceHistory : mpHistory;
  const p1Score = mode === 'practice' ? practiceP1Score : mpP1Score;
  const p2Score = mode === 'practice' ? practiceP2Score : mpP2Score;

  const isWaitingOpponentRps =
    mode === 'multiplayer' && session?.status === 'active' && mySubmitted;
  const { waitNotice, showWaitNotice } = useTurnWaitNotice(!isWaitingOpponentRps);

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/games"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 hover:underline dark:text-violet-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('matchResult.returnToCenter')}</span>
          </Link>
          <div className="mt-2 flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-blue-600 text-white shadow-sm">
              <Hand className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                {t('games.catalog.rockPaperScissors.title')}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t('games.catalog.rockPaperScissors.rules')}
              </p>
            </div>
          </div>
        </div>

        {mode !== 'lobby' && (
          <button
            type="button"
            onClick={() => {
              setSession(null);
              setSubmittedChoiceThisRound(null);
              setMode('lobby');
            }}
            className="uni-btn-secondary text-xs"
          >
            {t('lobby.backToLobby')}
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* LOBBY */}
      {mode === 'lobby' && (
        <MultiplayerLobby
          gameSlug="rock-paper-scissors"
          config={{ rounds: totalRounds }}
          extraConfigUi={
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('rps.roundsLabel')}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {([1, 3, 5] as const).map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setTotalRounds(count)}
                    className={cn(
                      'rounded-xl py-2 text-xs font-bold transition-all',
                      totalRounds === count
                        ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                        : 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
                    )}
                  >
                    {t('rps.bestOf', { count })}
                  </button>
                ))}
              </div>
            </div>
          }
          onSessionJoined={(joined) => {
            setSubmittedChoiceThisRound(null);
            setSession(joined);
            setMode('multiplayer');
          }}
          onStartPractice={startPractice}
        />
      )}

      {/* ACTIVE OR WAITING GAME */}
      {mode !== 'lobby' && (
        <div className="space-y-6">
          {mode === 'multiplayer' && session?.status === 'waiting' && (
            <div className="uni-card flex flex-col items-center justify-between gap-4 p-6 text-center sm:flex-row sm:text-left">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-purple-700 dark:text-violet-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t('lobby.waitingOpponent')}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {t('lobby.roomCodeLabel')}:{' '}
                  <span className="font-mono text-base font-extrabold tracking-widest text-slate-900 dark:text-white">
                    {session.room_code}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleCopyRoomCode()} className="uni-btn-primary text-xs">
                  {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedCode ? t('lobby.copied') : t('lobby.copyCode')}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void forfeitMatch(session.id).then(() => {
                      setSession(null);
                      setMode('lobby');
                    })
                  }
                  className="uni-btn-secondary text-xs"
                >
                  {t('lobby.cancelRoom')}
                </button>
              </div>
            </div>
          )}

          {mode === 'multiplayer' && session?.status === 'abandoned' && (
            <MatchCancelledCard
              onBackToLobby={() => {
                setSession(null);
                setMode('lobby');
              }}
            />
          )}

          {/* Scoreboard Strip */}
          {(mode === 'practice' || (session && session.player2 && session.status !== 'abandoned')) && (
            <div className="uni-card grid grid-cols-3 items-center gap-3 p-4">
              <div className="flex items-center gap-3">
                <UserAvatar
                  name={mode === 'practice' ? humanName : (session?.player1?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? humanAvatar : session?.player1?.avatar_url}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? humanName : session?.player1?.full_name}
                  </p>
                  <p className="text-base font-extrabold text-purple-600 dark:text-violet-300">
                    {p1Score}
                  </p>
                </div>
              </div>

              <div className="text-center">
                <span className="inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                  {t('rps.roundProgress', {
                    current: mode === 'practice' ? practiceRound : mpCurrentRound,
                    total: mode === 'practice' ? totalRounds : mpTotalRounds,
                  })}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 text-right">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? t('lobby.botName') : session?.player2?.full_name}
                  </p>
                  <p className="text-base font-extrabold text-blue-600 dark:text-blue-300">
                    {p2Score}
                  </p>
                </div>
                <UserAvatar
                  name={mode === 'practice' ? t('lobby.botName') : (session?.player2?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? null : session?.player2?.avatar_url}
                  size="md"
                />
              </div>
            </div>
          )}

          {/* Choice Buttons */}
          {((mode === 'practice' && !practiceDone) || session?.status === 'active') && (
            <div className="uni-card space-y-5 p-6 text-center">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {t('rps.chooseMove')}
              </p>

              {mode === 'multiplayer' && opponentSubmitted && !mySubmitted && (
                <p className="text-xs font-semibold text-purple-600 dark:text-violet-300">
                  {t('rps.opponentLocked', { name: opponentName })}
                </p>
              )}

              <TurnWaitBanner message={waitNotice} />

              {mode === 'multiplayer' && mySubmitted ? (
                <button
                  type="button"
                  onClick={() => showWaitNotice(t('lobby.waitOpponentMove', { name: opponentName }))}
                  className="mx-auto block w-full max-w-md rounded-2xl border border-purple-200 bg-purple-50/70 p-4 text-xs font-semibold text-purple-800 transition-colors hover:bg-purple-100/70 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200"
                >
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  <p>{t('rps.lockedIn', { name: opponentName })}</p>
                  {submittedChoiceThisRound && (
                    <p className="mt-1 font-bold uppercase">
                      {t(`rps.${submittedChoiceThisRound}`)}
                    </p>
                  )}
                </button>
              ) : (
                <div className="mx-auto grid max-w-lg grid-cols-3 gap-3">
                  {CHOICES.map(({ key, icon: Icon }) => (
                    <button
                      key={key}
                      type="button"
                      disabled={busyMove}
                      onClick={() =>
                        mode === 'practice'
                          ? handlePracticeChoice(key)
                          : void handleMultiplayerChoice(key)
                      }
                      className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm font-bold text-slate-900 transition-all hover:-translate-y-0.5 hover:border-purple-500 hover:shadow-glow dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:hover:border-violet-400"
                    >
                      <Icon className="h-7 w-7 text-purple-600 dark:text-violet-400" />
                      <span>{t(`rps.${key}`)}</span>
                    </button>
                  ))}
                </div>
              )}

              {mode === 'multiplayer' && session?.status === 'active' && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => void forfeitMatch(session.id).then(setSession)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{t('lobby.forfeitMatch')}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Round Breakdown */}
          {roundList.length > 0 && (
            <div className="uni-card p-5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('rps.roundHistory')}
              </h2>
              <div className="mt-3 space-y-2">
                {roundList.map((item) => {
                  const p1Name =
                    mode === 'practice' ? humanName : (session?.player1?.full_name ?? 'P1');
                  const p2Name =
                    mode === 'practice' ? t('lobby.botName') : (session?.player2?.full_name ?? 'P2');
                  return (
                    <div
                      key={item.round}
                      className="uni-surface flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <span className="font-bold">{t('rps.roundLabel', { round: item.round })}</span>
                      <span>
                        {p1Name}: <strong>{t(`rps.${item.p1_choice}`)}</strong> {t('lobby.vs')}{' '}
                        {p2Name}: <strong>{t(`rps.${item.p2_choice}`)}</strong>
                      </span>
                      <span className="font-bold text-purple-600 dark:text-violet-300">
                        {item.winner === 'draw'
                          ? t('rps.roundDraw')
                          : t('rps.roundWinner', {
                              name: item.winner === 'p1' ? p1Name : p2Name,
                            })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PRACTICE RESULT */}
          {mode === 'practice' && practiceDone && (
            <MatchResultPanel
              player1={{
                id: user?.id ?? 'human',
                fullName: humanName,
                username: humanUsername,
                avatarUrl: humanAvatar,
                statLabel: t('rps.roundsWon'),
                statValue: `${practiceP1Score}`,
              }}
              player2={{
                id: 'bot',
                fullName: t('lobby.botName'),
                avatarUrl: null,
                statLabel: t('rps.roundsWon'),
                statValue: `${practiceP2Score}`,
              }}
              winnerId={
                practiceP1Score > practiceP2Score
                  ? (user?.id ?? 'human')
                  : practiceP2Score > practiceP1Score
                    ? 'bot'
                    : null
              }
              isDraw={practiceP1Score === practiceP2Score}
              matchDateIso={new Date().toISOString()}
              durationSeconds={
                practiceEndTime ? Math.round((practiceEndTime - practiceStartTime) / 1000) : 0
              }
              detailsSummary={`${t('rps.bestOf', { count: totalRounds })} · ${practiceP1Score} - ${practiceP2Score}`}
              onPlayAgain={startPractice}
              onRematch={startPractice}
            />
          )}

          {/* MULTIPLAYER RESULT */}
          {mode === 'multiplayer' && session?.status === 'completed' && session.player1 && session.player2 && (
            <MatchResultPanel
              isMultiplayer
              player1={{
                id: session.player1.id,
                fullName: session.player1.full_name,
                username: session.player1.username,
                avatarUrl: session.player1.avatar_url,
                statLabel: t('rps.roundsWon'),
                statValue: `${mpP1Score}`,
              }}
              player2={{
                id: session.player2.id,
                fullName: session.player2.full_name,
                username: session.player2.username,
                avatarUrl: session.player2.avatar_url,
                statLabel: t('rps.roundsWon'),
                statValue: `${mpP2Score}`,
              }}
              winnerId={session.winner_id}
              isDraw={session.is_draw}
              matchDateIso={session.ended_at ?? session.updated_at}
              durationSeconds={
                session.started_at && session.ended_at
                  ? Math.round(
                      (new Date(session.ended_at).getTime() -
                        new Date(session.started_at).getTime()) /
                        1000
                    )
                  : null
              }
              detailsSummary={`${t('rps.bestOf', { count: mpTotalRounds })} · ${mpP1Score} - ${mpP2Score}`}
              rematchAcceptedByMe={
                user?.id === session.player1_id
                  ? session.rematch_p1_accepted
                  : session.rematch_p2_accepted
              }
              rematchAcceptedByOpponent={
                user?.id === session.player1_id
                  ? session.rematch_p2_accepted
                  : session.rematch_p1_accepted
              }
              onPlayAgain={() => {
                setSession(null);
                setMode('lobby');
              }}
              onRematch={async () => {
                setErrorMsg(null);
                const updated = await requestMatchRematch(session.id);
                setSession(updated);
                if (updated.rematch_session_id) {
                  const nextSess = await fetchSessionById(updated.rematch_session_id);
                  if (nextSess) {
                    setSubmittedChoiceThisRound(null);
                    setSession(nextSess);
                  }
                }
              }}
            />
          )}
        </div>
      )}

      {/* Match History */}
      <section className="uni-card p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
          <History className="h-4 w-4 text-purple-600 dark:text-violet-400" />
          <span>{t('lobby.matchHistory')}</span>
        </h2>
        {history.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {t('lobby.noHistory')}
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {history.map((item) => (
              <div
                key={item.id}
                className="uni-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {item.player1?.full_name ?? 'Player'} ({item.player1_score})
                  </span>
                  <span className="text-slate-400">{t('lobby.vs')}</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {item.player2?.full_name ?? 'Player'} ({item.player2_score})
                  </span>
                </div>
                <span className="font-bold text-purple-600 dark:text-violet-300">
                  {item.is_draw
                    ? t('matchResult.draw')
                    : item.winner_id === item.player1_id
                      ? `${t('matchResult.winner')}: ${item.player1?.full_name ?? ''}`
                      : `${t('matchResult.winner')}: ${item.player2?.full_name ?? ''}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
      <InGameChat session={mode === 'multiplayer' ? session : null} />
    </div>
  );
}
