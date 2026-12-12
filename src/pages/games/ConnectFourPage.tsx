import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Flag, History, Loader2, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { InGameChat } from '@/components/games/InGameChat';
import { MatchCancelledCard } from '@/components/games/MatchCancelledCard';
import { MatchResultPanel } from '@/components/games/MatchResultPanel';
import { MultiplayerLobby } from '@/components/games/MultiplayerLobby';
import { TurnWaitBanner, useTurnWaitNotice } from '@/components/games/TurnWaitBanner';
import {
  C4_COLS,
  C4_ROWS,
  createEmptyC4Board,
  evaluateC4Board,
  getLowestEmptyRow,
  pickBotC4Column,
  type C4Cell,
} from '@/games/connectFourLogic';
import { useAuth } from '@/hooks/useAuth';
import { useSessionQueryJoin } from '@/hooks/useSessionQueryJoin';
import {
  fetchGameMatchHistory,
  fetchSessionById,
  forfeitMatch,
  requestMatchRematch,
  submitConnect4Move,
  subscribeToGameSession,
} from '@/services/gameService';
import type { GameResultItem, GameSession } from '@/types';
import { cn } from '@/utils/cn';

type Mode = 'lobby' | 'multiplayer' | 'practice';

export function ConnectFourPage() {
  const { t } = useTranslation();
  const { user, profile, refreshProfile } = useAuth();

  const [mode, setMode] = useState<Mode>('lobby');
  const [session, setSession] = useState<GameSession | null>(null);
  const [history, setHistory] = useState<GameResultItem[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyMove, setBusyMove] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [practiceBoard, setPracticeBoard] = useState<C4Cell[]>(createEmptyC4Board);
  const [practiceTurn, setPracticeTurn] = useState<'P1' | 'P2'>('P1');
  const [practiceStartTime, setPracticeStartTime] = useState(Date.now());
  const [practiceEndTime, setPracticeEndTime] = useState<number | null>(null);

  const loadHistory = useCallback(async () => {
    const items = await fetchGameMatchHistory('connect-four', user?.id, 6);
    setHistory(items);
  }, [user?.id]);

  const handleQueryJoined = useCallback((joined: GameSession) => {
    setSession(joined);
    setMode('multiplayer');
  }, []);
  useSessionQueryJoin('connect-four', handleQueryJoined);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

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

  const practiceEval = useMemo(() => evaluateC4Board(practiceBoard), [practiceBoard]);

  useEffect(() => {
    if (mode !== 'practice' || practiceTurn !== 'P2') return;
    if (practiceEval.winner || practiceEval.isDraw) return;

    const timer = window.setTimeout(() => {
      const col = pickBotC4Column(practiceBoard, 'P2');
      const row = getLowestEmptyRow(practiceBoard, col);
      if (col !== -1 && row !== -1) {
        const next = [...practiceBoard];
        next[row * C4_COLS + col] = 'P2';
        setPracticeBoard(next);
        const after = evaluateC4Board(next);
        if (after.winner || after.isDraw) {
          setPracticeEndTime(Date.now());
        } else {
          setPracticeTurn('P1');
        }
      }
    }, 380);

    return () => window.clearTimeout(timer);
  }, [mode, practiceBoard, practiceEval.isDraw, practiceEval.winner, practiceTurn]);

  const startPractice = () => {
    setErrorMsg(null);
    setPracticeBoard(createEmptyC4Board());
    setPracticeTurn('P1');
    setPracticeStartTime(Date.now());
    setPracticeEndTime(null);
    setMode('practice');
  };

  const handlePracticeDrop = (col: number) => {
    if (practiceTurn !== 'P1' || practiceEval.winner || practiceEval.isDraw) return;
    const row = getLowestEmptyRow(practiceBoard, col);
    if (row === -1) return;
    const next = [...practiceBoard];
    next[row * C4_COLS + col] = 'P1';
    setPracticeBoard(next);
    const after = evaluateC4Board(next);
    if (after.winner || after.isDraw) {
      setPracticeEndTime(Date.now());
    } else {
      setPracticeTurn('P2');
    }
  };

  const handleMpDrop = async (col: number) => {
    if (!session || !user || busyMove) return;
    if (session.status !== 'active' || session.current_turn_user_id !== user.id) return;
    const board = (session.state.board as C4Cell[] | undefined) ?? createEmptyC4Board();
    if (getLowestEmptyRow(board, col) === -1) return;

    setBusyMove(true);
    setErrorMsg(null);
    try {
      const updated = await submitConnect4Move(session.id, col);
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

  const handleCopyCode = async () => {
    if (!session?.room_code) return;
    await navigator.clipboard.writeText(session.room_code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const humanName = profile?.full_name ?? t('lobby.guestName');
  const mpBoard = ((session?.state?.board as C4Cell[] | undefined) ?? createEmptyC4Board()) as C4Cell[];
  const mpWinCells = (session?.state?.winning_cells as number[] | null | undefined) ?? null;
  const mpMoves = (session?.state?.moves_count as number | undefined) ?? mpBoard.filter(Boolean).length;

  const activeBoard = mode === 'practice' ? practiceBoard : mpBoard;
  const activeWinCells = mode === 'practice' ? practiceEval.winningCells : mpWinCells;
  const isMyTurnMp =
    mode === 'multiplayer' &&
    session?.status === 'active' &&
    session.current_turn_user_id === user?.id;

  const turnPlayerName =
    session?.current_turn_user_id === session?.player1_id
      ? (session?.player1?.full_name ?? 'Player')
      : (session?.player2?.full_name ?? 'Player');

  const isUserTurn =
    mode === 'practice'
      ? practiceTurn === 'P1' && !practiceEval.winner && !practiceEval.isDraw
      : isMyTurnMp;
  const { waitNotice, showWaitNotice } = useTurnWaitNotice(isUserTurn);

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                {t('games.catalog.connectFour.title')}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t('games.catalog.connectFour.rules')}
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

      {mode === 'lobby' && (
        <MultiplayerLobby
          gameSlug="connect-four"
          onSessionJoined={(joined) => {
            setSession(joined);
            setMode('multiplayer');
          }}
          onStartPractice={startPractice}
        />
      )}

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
                <button type="button" onClick={() => void handleCopyCode()} className="uni-btn-primary text-xs">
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

          {(mode === 'practice' || (session && session.player2 && session.status !== 'abandoned')) && (
            <div className="uni-card grid grid-cols-3 items-center gap-3 p-4">
              <div className="flex items-center gap-3">
                <UserAvatar
                  name={mode === 'practice' ? humanName : (session?.player1?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? profile?.avatar_url : session?.player1?.avatar_url}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? humanName : session?.player1?.full_name}
                  </p>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-purple-600 dark:text-violet-300">
                    <span className="h-2.5 w-2.5 rounded-full bg-purple-600" />
                    {t('connect4.purpleDisc')}
                  </span>
                </div>
              </div>

              <div className="text-center">
                <span className="inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                  {mode === 'practice'
                    ? practiceTurn === 'P1'
                      ? t('connect4.yourTurn')
                      : t('connect4.opponentTurn', { name: t('lobby.botName') })
                    : session?.status === 'completed'
                      ? t('matchResult.title')
                      : isMyTurnMp
                        ? t('connect4.yourTurn')
                        : t('connect4.opponentTurn', { name: turnPlayerName })}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 text-right">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? t('lobby.botName') : session?.player2?.full_name}
                  </p>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-300">
                    {t('connect4.blueDisc')}
                    <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                  </span>
                </div>
                <UserAvatar
                  name={mode === 'practice' ? t('lobby.botName') : (session?.player2?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? null : session?.player2?.avatar_url}
                  size="md"
                />
              </div>
            </div>
          )}

          {(mode === 'practice' || session?.status === 'active' || session?.status === 'completed') && (
            <div className="flex flex-col items-center gap-4">
              <TurnWaitBanner message={waitNotice} />
              <div className="w-full max-w-md rounded-3xl border border-indigo-200 bg-indigo-950 p-3 shadow-glow sm:p-4">
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                  {Array.from({ length: C4_ROWS * C4_COLS }, (_, idx) => {
                    const col = idx % C4_COLS;
                    const cell = activeBoard[idx];
                    const isWin = activeWinCells?.includes(idx) ?? false;
                    const canDrop =
                      mode === 'practice'
                        ? practiceTurn === 'P1' &&
                          !practiceEval.winner &&
                          !practiceEval.isDraw &&
                          getLowestEmptyRow(practiceBoard, col) !== -1
                        : isMyTurnMp && !busyMove && getLowestEmptyRow(mpBoard, col) !== -1;

                    const handleBoardTap = () => {
                      if (mode === 'practice') {
                        if (practiceEval.winner || practiceEval.isDraw) return;
                        if (practiceTurn !== 'P1') {
                          showWaitNotice(t('lobby.waitOpponentMove', { name: t('lobby.botName') }));
                          return;
                        }
                        if (getLowestEmptyRow(practiceBoard, col) === -1) {
                          showWaitNotice(t('lobby.columnFull'));
                          return;
                        }
                        handlePracticeDrop(col);
                        return;
                      }

                      if (session?.status !== 'active') return;
                      if (!isMyTurnMp) {
                        showWaitNotice(t('lobby.waitOpponentMove', { name: turnPlayerName }));
                        return;
                      }
                      if (getLowestEmptyRow(mpBoard, col) === -1) {
                        showWaitNotice(t('lobby.columnFull'));
                        return;
                      }
                      void handleMpDrop(col);
                    };

                    return (
                      <button
                        key={idx}
                        type="button"
                        aria-disabled={!canDrop}
                        aria-label={t('connect4.dropColumn', { col: col + 1 })}
                        onClick={handleBoardTap}
                        className={cn(
                          'aspect-square w-full rounded-full border-2 transition-all',
                          cell === null && 'border-indigo-900 bg-navy-950/90',
                          cell === 'P1' &&
                            'border-purple-300 bg-gradient-to-br from-purple-500 to-violet-600 shadow-inner',
                          cell === 'P2' &&
                            'border-blue-300 bg-gradient-to-br from-blue-400 to-cyan-500 shadow-inner',
                          isWin && 'ring-4 ring-amber-400',
                          canDrop && 'cursor-pointer hover:brightness-110',
                          !canDrop && 'cursor-not-allowed'
                        )}
                      />
                    );
                  })}
                </div>
              </div>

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

          {mode === 'practice' && (practiceEval.winner || practiceEval.isDraw) && (
            <MatchResultPanel
              player1={{
                id: user?.id ?? 'human',
                fullName: humanName,
                username: profile?.username,
                avatarUrl: profile?.avatar_url,
                statLabel: t('connect4.discColor'),
                statValue: t('connect4.purpleDisc'),
              }}
              player2={{
                id: 'bot',
                fullName: t('lobby.botName'),
                statLabel: t('connect4.discColor'),
                statValue: t('connect4.blueDisc'),
              }}
              winnerId={
                practiceEval.winner === 'P1'
                  ? (user?.id ?? 'human')
                  : practiceEval.winner === 'P2'
                    ? 'bot'
                    : null
              }
              isDraw={practiceEval.isDraw}
              matchDateIso={new Date().toISOString()}
              durationSeconds={
                practiceEndTime ? Math.round((practiceEndTime - practiceStartTime) / 1000) : 0
              }
              detailsSummary={`${t('connect4.movesStat')}: ${practiceBoard.filter(Boolean).length}`}
              onPlayAgain={startPractice}
              onRematch={startPractice}
            />
          )}

          {mode === 'multiplayer' && session?.status === 'completed' && session.player1 && session.player2 && (
            <MatchResultPanel
              isMultiplayer
              player1={{
                id: session.player1.id,
                fullName: session.player1.full_name,
                username: session.player1.username,
                avatarUrl: session.player1.avatar_url,
                statLabel: t('connect4.discColor'),
                statValue: t('connect4.purpleDisc'),
              }}
              player2={{
                id: session.player2.id,
                fullName: session.player2.full_name,
                username: session.player2.username,
                avatarUrl: session.player2.avatar_url,
                statLabel: t('connect4.discColor'),
                statValue: t('connect4.blueDisc'),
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
              detailsSummary={`${t('connect4.movesStat')}: ${mpMoves}`}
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
                  <span className="font-bold">{item.player1?.full_name ?? 'Player'}</span>
                  <span className="text-slate-400">{t('lobby.vs')}</span>
                  <span className="font-bold">{item.player2?.full_name ?? 'Player'}</span>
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
