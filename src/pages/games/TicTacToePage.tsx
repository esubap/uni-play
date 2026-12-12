import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Flag,
  Grid3X3,
  History,
  Loader2,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { InGameChat } from '@/components/games/InGameChat';
import { MatchCancelledCard } from '@/components/games/MatchCancelledCard';
import { MatchResultPanel } from '@/components/games/MatchResultPanel';
import { MultiplayerLobby } from '@/components/games/MultiplayerLobby';
import { TurnWaitBanner, useTurnWaitNotice } from '@/components/games/TurnWaitBanner';
import { evaluateXoBoard, pickBotXoMove, type XoCell } from '@/games/xoLogic';
import { useAuth } from '@/hooks/useAuth';
import { useSessionQueryJoin } from '@/hooks/useSessionQueryJoin';
import {
  fetchGameMatchHistory,
  fetchSessionById,
  forfeitMatch,
  requestMatchRematch,
  submitXoMove,
  subscribeToGameSession,
} from '@/services/gameService';
import type { GameResultItem, GameSession } from '@/types';
import { cn } from '@/utils/cn';

type Mode = 'lobby' | 'multiplayer' | 'practice';

export function TicTacToePage() {
  const { t } = useTranslation();
  const { user, profile, refreshProfile } = useAuth();

  const [mode, setMode] = useState<Mode>('lobby');
  const [session, setSession] = useState<GameSession | null>(null);
  const [history, setHistory] = useState<GameResultItem[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyMove, setBusyMove] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Practice mode state
  const [practiceBoard, setPracticeBoard] = useState<XoCell[]>(Array(9).fill(null));
  const [practiceTurn, setPracticeTurn] = useState<'X' | 'O'>('X');
  const [practicePaused, setPracticePaused] = useState(false);
  const [practiceStartTime, setPracticeStartTime] = useState<number>(Date.now());
  const [practiceEndTime, setPracticeEndTime] = useState<number | null>(null);

  const loadHistory = useCallback(async () => {
    const items = await fetchGameMatchHistory('tic-tac-toe', user?.id, 6);
    setHistory(items);
  }, [user?.id]);

  const handleQueryJoined = useCallback((joined: GameSession) => {
    setSession(joined);
    setMode('multiplayer');
  }, []);
  useSessionQueryJoin('tic-tac-toe', handleQueryJoined);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // Subscribe to realtime updates for active multiplayer session
  useEffect(() => {
    if (mode !== 'multiplayer' || !session?.id) return;
    const unsubscribe = subscribeToGameSession(session.id, (updated) => {
      setSession(updated);
      if (updated.status === 'completed') {
        void loadHistory();
        void refreshProfile();
      }
      if (updated.rematch_session_id) {
        void fetchSessionById(updated.rematch_session_id).then((nextSess) => {
          if (nextSess) setSession(nextSess);
        });
      }
    });
    return unsubscribe;
  }, [loadHistory, mode, refreshProfile, session?.id]);

  // Bot move effect for Practice mode
  useEffect(() => {
    if (mode !== 'practice' || practicePaused || practiceTurn !== 'O') return;
    const evalRes = evaluateXoBoard(practiceBoard);
    if (evalRes.winner || evalRes.isDraw) return;

    const timer = window.setTimeout(() => {
      const botCell = pickBotXoMove(practiceBoard, 'O');
      if (botCell !== -1) {
        const next = [...practiceBoard];
        next[botCell] = 'O';
        setPracticeBoard(next);
        const after = evaluateXoBoard(next);
        if (after.winner || after.isDraw) {
          setPracticeEndTime(Date.now());
        } else {
          setPracticeTurn('X');
        }
      }
    }, 380);

    return () => window.clearTimeout(timer);
  }, [mode, practiceBoard, practicePaused, practiceTurn]);

  const practiceEval = useMemo(() => evaluateXoBoard(practiceBoard), [practiceBoard]);

  const startPractice = () => {
    setErrorMsg(null);
    setPracticeBoard(Array(9).fill(null));
    setPracticeTurn('X');
    setPracticePaused(false);
    setPracticeStartTime(Date.now());
    setPracticeEndTime(null);
    setMode('practice');
  };

  const handlePracticeCellClick = (index: number) => {
    if (practicePaused || practiceTurn !== 'X') return;
    if (practiceBoard[index] !== null || practiceEval.winner || practiceEval.isDraw) return;

    const next = [...practiceBoard];
    next[index] = 'X';
    setPracticeBoard(next);
    const after = evaluateXoBoard(next);
    if (after.winner || after.isDraw) {
      setPracticeEndTime(Date.now());
    } else {
      setPracticeTurn('O');
    }
  };

  const handleMultiplayerCellClick = async (index: number) => {
    if (!session || !user || busyMove) return;
    if (session.status !== 'active' || session.current_turn_user_id !== user.id) return;
    const board = (session.state.board as XoCell[] | undefined) ?? Array(9).fill(null);
    if (board[index] !== null) return;

    setBusyMove(true);
    setErrorMsg(null);
    try {
      const updated = await submitXoMove(session.id, index);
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

  const mpBoard = ((session?.state?.board as XoCell[] | undefined) ?? Array(9).fill(null)) as XoCell[];
  const mpWinLine = (session?.state?.winning_line as number[] | null | undefined) ?? null;
  const mpMoves = (session?.state?.moves_count as number | undefined) ?? mpBoard.filter(Boolean).length;

  const activeBoard = mode === 'practice' ? practiceBoard : mpBoard;
  const activeWinLine = mode === 'practice' ? practiceEval.winningLine : mpWinLine;

  const isMyTurnMp =
    mode === 'multiplayer' &&
    session?.status === 'active' &&
    session.current_turn_user_id === user?.id;

  const myMpMark = session?.player1_id === user?.id ? 'X' : 'O';
  const currentTurnPlayerName =
    session?.current_turn_user_id === session?.player1_id
      ? (session?.player1?.full_name ?? 'Player')
      : (session?.player2?.full_name ?? 'Player');

  const isUserTurn =
    mode === 'practice'
      ? !practicePaused && practiceTurn === 'X' && !practiceEval.winner && !practiceEval.isDraw
      : isMyTurnMp;
  const { waitNotice, showWaitNotice } = useTurnWaitNotice(isUserTurn);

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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-violet-600 text-white shadow-sm">
              <Grid3X3 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                {t('games.catalog.ticTacToe.title')}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t('games.catalog.ticTacToe.rules')}
              </p>
            </div>
          </div>
        </div>

        {mode !== 'lobby' && (
          <button
            type="button"
            onClick={() => {
              setSession(null);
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
          gameSlug="tic-tac-toe"
          onSessionJoined={(joined) => {
            setSession(joined);
            setMode('multiplayer');
          }}
          onStartPractice={startPractice}
        />
      )}

      {/* ACTIVE OR WAITING GAME */}
      {mode !== 'lobby' && (
        <div className="space-y-6">
          {/* Waiting Room Banner */}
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

          {/* Player Header Strip */}
          {(mode === 'practice' || (session && session.player2 && session.status !== 'abandoned')) && (
            <div className="uni-card grid grid-cols-3 items-center gap-3 p-4">
              {/* Player 1 (X) */}
              <div
                className={cn(
                  'flex items-center gap-3 rounded-xl p-2 transition-all',
                  (mode === 'practice' ? practiceTurn === 'X' : session?.current_turn_user_id === session?.player1_id) &&
                    'bg-purple-50 ring-1 ring-purple-300 dark:bg-violet-500/15 dark:ring-violet-500/40'
                )}
              >
                <UserAvatar
                  name={mode === 'practice' ? humanName : (session?.player1?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? humanAvatar : session?.player1?.avatar_url}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? humanName : session?.player1?.full_name}
                  </p>
                  <p className="text-xs font-extrabold text-purple-600 dark:text-violet-300">
                    X
                  </p>
                </div>
              </div>

              {/* Center Turn Badge */}
              <div className="text-center">
                <span className="inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                  {mode === 'practice'
                    ? practicePaused
                      ? t('xo.paused')
                      : practiceTurn === 'X'
                        ? t('xo.yourTurn', { mark: 'X' })
                        : t('xo.opponentTurn', { name: t('lobby.botName'), mark: 'O' })
                    : session?.status === 'completed'
                      ? t('matchResult.title')
                      : isMyTurnMp
                        ? t('xo.yourTurn', { mark: myMpMark })
                        : t('xo.opponentTurn', {
                            name: currentTurnPlayerName,
                            mark: myMpMark === 'X' ? 'O' : 'X',
                          })}
                </span>
              </div>

              {/* Player 2 (O) */}
              <div
                className={cn(
                  'flex items-center justify-end gap-3 rounded-xl p-2 text-right transition-all',
                  (mode === 'practice' ? practiceTurn === 'O' : session?.current_turn_user_id === session?.player2_id) &&
                    'bg-blue-50 ring-1 ring-blue-300 dark:bg-blue-500/15 dark:ring-blue-500/40'
                )}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? t('lobby.botName') : session?.player2?.full_name}
                  </p>
                  <p className="text-xs font-extrabold text-blue-600 dark:text-blue-300">O</p>
                </div>
                <UserAvatar
                  name={mode === 'practice' ? t('lobby.botName') : (session?.player2?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? null : session?.player2?.avatar_url}
                  size="md"
                />
              </div>
            </div>
          )}

          {/* 3x3 Board */}
          {(mode === 'practice' || session?.status === 'active' || session?.status === 'completed') && (
            <div className="flex flex-col items-center gap-5">
              <TurnWaitBanner message={waitNotice} />
              <div className="grid grid-cols-3 gap-3 rounded-3xl border border-slate-200 bg-slate-100/80 p-4 shadow-sm dark:border-navy-700 dark:bg-navy-850">
                {activeBoard.map((cell, idx) => {
                  const isWinningCell = activeWinLine?.includes(idx) ?? false;
                  const canClick =
                    mode === 'practice'
                      ? !practicePaused &&
                        practiceTurn === 'X' &&
                        cell === null &&
                        !practiceEval.winner &&
                        !practiceEval.isDraw
                      : isMyTurnMp && cell === null && !busyMove;

                  const handleBoardTap = () => {
                    if (mode === 'practice') {
                      if (practiceEval.winner || practiceEval.isDraw) return;
                      if (practicePaused) {
                        showWaitNotice(t('lobby.pausedNotice'));
                        return;
                      }
                      if (practiceTurn !== 'X') {
                        showWaitNotice(t('lobby.waitOpponentMove', { name: t('lobby.botName') }));
                        return;
                      }
                      if (cell !== null) {
                        showWaitNotice(t('lobby.cellOccupied'));
                        return;
                      }
                      handlePracticeCellClick(idx);
                      return;
                    }

                    if (session?.status !== 'active') return;
                    if (!isMyTurnMp) {
                      showWaitNotice(t('lobby.waitOpponentMove', { name: currentTurnPlayerName }));
                      return;
                    }
                    if (cell !== null) {
                      showWaitNotice(t('lobby.cellOccupied'));
                      return;
                    }
                    void handleMultiplayerCellClick(idx);
                  };

                  return (
                    <button
                      key={idx}
                      type="button"
                      aria-disabled={!canClick}
                      onClick={handleBoardTap}
                      aria-label={`Cell ${idx + 1}${cell ? `: ${cell}` : ''}`}
                      className={cn(
                        'flex h-24 w-24 items-center justify-center rounded-2xl border text-4xl font-extrabold transition-all sm:h-28 sm:w-28',
                        isWinningCell
                          ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-400/50 dark:bg-amber-500/20'
                          : 'border-slate-200 bg-white dark:border-navy-700 dark:bg-navy-800',
                        canClick &&
                          'cursor-pointer hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-glow dark:hover:border-violet-400',
                        !canClick && 'cursor-not-allowed'
                      )}
                    >
                      {cell === 'X' && (
                        <span className="bg-gradient-to-br from-purple-600 to-violet-600 bg-clip-text text-transparent dark:from-purple-300 dark:to-violet-300">
                          X
                        </span>
                      )}
                      {cell === 'O' && (
                        <span className="bg-gradient-to-br from-blue-600 to-cyan-500 bg-clip-text text-transparent dark:from-blue-300 dark:to-cyan-300">
                          O
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Game Controls */}
              {mode === 'practice' && !practiceEval.winner && !practiceEval.isDraw && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPracticePaused((prev) => !prev)}
                    className="uni-btn-secondary text-xs"
                  >
                    {practicePaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    <span>{practicePaused ? t('xo.resume') : t('xo.pause')}</span>
                  </button>
                  <button type="button" onClick={startPractice} className="uni-btn-secondary text-xs">
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{t('xo.restart')}</span>
                  </button>
                </div>
              )}

              {mode === 'multiplayer' && session?.status === 'active' && (
                <button
                  type="button"
                  onClick={() => void forfeitMatch(session.id).then(setSession)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{t('lobby.forfeitMatch')}</span>
                </button>
              )}
            </div>
          )}

          {/* PRACTICE RESULT */}
          {mode === 'practice' && (practiceEval.winner || practiceEval.isDraw) && (
            <MatchResultPanel
              player1={{
                id: user?.id ?? 'human',
                fullName: humanName,
                username: humanUsername,
                avatarUrl: humanAvatar,
                statLabel: t('xo.markLabel'),
                statValue: 'X',
              }}
              player2={{
                id: 'bot',
                fullName: t('lobby.botName'),
                avatarUrl: null,
                statLabel: t('xo.markLabel'),
                statValue: 'O',
              }}
              winnerId={
                practiceEval.winner === 'X'
                  ? (user?.id ?? 'human')
                  : practiceEval.winner === 'O'
                    ? 'bot'
                    : null
              }
              isDraw={practiceEval.isDraw}
              matchDateIso={new Date().toISOString()}
              durationSeconds={
                practiceEndTime ? Math.round((practiceEndTime - practiceStartTime) / 1000) : 0
              }
              detailsSummary={
                practiceEval.isDraw
                  ? t('xo.drawSummary')
                  : t('xo.winSummary', {
                      name: practiceEval.winner === 'X' ? humanName : t('lobby.botName'),
                    })
              }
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
                statLabel: t('xo.markLabel'),
                statValue: 'X',
              }}
              player2={{
                id: session.player2.id,
                fullName: session.player2.full_name,
                username: session.player2.username,
                avatarUrl: session.player2.avatar_url,
                statLabel: t('xo.markLabel'),
                statValue: 'O',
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
              detailsSummary={`${t('xo.movesStat')}: ${mpMoves}`}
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
                  if (nextSess) setSession(nextSess);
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
                    {item.player1?.full_name ?? 'Player'}
                  </span>
                  <span className="text-slate-400">{t('lobby.vs')}</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {item.player2?.full_name ?? 'Player'}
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
