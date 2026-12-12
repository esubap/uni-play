import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Crown, Flag, Gamepad2, History, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { InGameChat } from '@/components/games/InGameChat';
import { MatchCancelledCard } from '@/components/games/MatchCancelledCard';
import { MatchResultPanel } from '@/components/games/MatchResultPanel';
import { MultiplayerLobby } from '@/components/games/MultiplayerLobby';
import { TurnWaitBanner, useTurnWaitNotice } from '@/components/games/TurnWaitBanner';
import {
  applyCheckerMove,
  checkCheckersWinner,
  countPieces,
  createInitialCheckersBoard,
  getLegalMovesForPlayer,
  getPieceOwner,
  isKingPiece,
  pickBotCheckerMove,
  type CheckerCoord,
  type CheckerPiece,
  type CheckerPlayer,
} from '@/games/checkersLogic';
import { useAuth } from '@/hooks/useAuth';
import { useSessionQueryJoin } from '@/hooks/useSessionQueryJoin';
import {
  fetchGameMatchHistory,
  fetchSessionById,
  forfeitMatch,
  requestMatchRematch,
  submitCheckersMove,
  subscribeToGameSession,
} from '@/services/gameService';
import type { GameResultItem, GameSession } from '@/types';
import { cn } from '@/utils/cn';

type Mode = 'lobby' | 'multiplayer' | 'practice';

export function CheckersPage() {
  const { t } = useTranslation();
  const { user, profile, refreshProfile } = useAuth();

  const [mode, setMode] = useState<Mode>('lobby');
  const [session, setSession] = useState<GameSession | null>(null);
  const [history, setHistory] = useState<GameResultItem[]>([]);
  const [selected, setSelected] = useState<CheckerCoord | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyMove, setBusyMove] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [practiceBoard, setPracticeBoard] = useState<CheckerPiece[][]>(createInitialCheckersBoard);
  const [practiceTurn, setPracticeTurn] = useState<CheckerPlayer>('p1');
  const [practiceMustJump, setPracticeMustJump] = useState<CheckerCoord | null>(null);
  const [practiceWinner, setPracticeWinner] = useState<CheckerPlayer | null>(null);
  const [practiceMovesCount, setPracticeMovesCount] = useState(0);
  const [practiceStartTime, setPracticeStartTime] = useState(Date.now());
  const [practiceEndTime, setPracticeEndTime] = useState<number | null>(null);

  const handleQueryJoined = useCallback((joined: GameSession) => {
    setSelected(null);
    setSession(joined);
    setMode('multiplayer');
  }, []);
  useSessionQueryJoin('checkers', handleQueryJoined);

  const loadHistory = useCallback(async () => {
    const items = await fetchGameMatchHistory('checkers', user?.id, 6);
    setHistory(items);
  }, [user?.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (mode !== 'multiplayer' || !session?.id) return;
    const unsubscribe = subscribeToGameSession(session.id, (updated) => {
      setSession(updated);
      setSelected(null);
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

  // Bot turn for practice mode
  useEffect(() => {
    if (mode !== 'practice' || practiceTurn !== 'p2' || practiceWinner) return;
    const timer = window.setTimeout(() => {
      const move = pickBotCheckerMove(practiceBoard, practiceMustJump);
      if (!move) {
        setPracticeWinner('p1');
        setPracticeEndTime(Date.now());
        return;
      }
      const res = applyCheckerMove(practiceBoard, move);
      setPracticeBoard(res.nextBoard);
      setPracticeMovesCount((c) => c + 1);

      if (res.canContinueJump && res.nextMustJumpFrom) {
        setPracticeMustJump(res.nextMustJumpFrom);
      } else {
        setPracticeMustJump(null);
        const winner = checkCheckersWinner(res.nextBoard, 'p1');
        if (winner) {
          setPracticeWinner(winner);
          setPracticeEndTime(Date.now());
        } else {
          setPracticeTurn('p1');
        }
      }
    }, 420);
    return () => window.clearTimeout(timer);
  }, [mode, practiceBoard, practiceMustJump, practiceTurn, practiceWinner]);

  const startPractice = () => {
    setErrorMsg(null);
    setSelected(null);
    setPracticeBoard(createInitialCheckersBoard());
    setPracticeTurn('p1');
    setPracticeMustJump(null);
    setPracticeWinner(null);
    setPracticeMovesCount(0);
    setPracticeStartTime(Date.now());
    setPracticeEndTime(null);
    setMode('practice');
  };

  const mpBoard =
    (session?.state?.board as CheckerPiece[][] | undefined) ?? createInitialCheckersBoard();
  const mpMustJump = (session?.state?.must_jump_from as CheckerCoord | null | undefined) ?? null;
  const mpMovesCount = (session?.state?.moves_count as number | undefined) ?? 0;

  const isMyTurnMp =
    mode === 'multiplayer' &&
    session?.status === 'active' &&
    session.current_turn_user_id === user?.id;
  const myMpRole: CheckerPlayer = session?.player1_id === user?.id ? 'p1' : 'p2';

  const activeBoard = mode === 'practice' ? practiceBoard : mpBoard;
  const activePlayer: CheckerPlayer | null =
    mode === 'practice'
      ? practiceTurn === 'p1' && !practiceWinner
        ? 'p1'
        : null
      : isMyTurnMp
        ? myMpRole
        : null;
  const activeMustJump = mode === 'practice' ? practiceMustJump : mpMustJump;

  const legalMoves = useMemo(() => {
    if (!activePlayer) return [];
    return getLegalMovesForPlayer(activeBoard, activePlayer, activeMustJump);
  }, [activeBoard, activeMustJump, activePlayer]);

  const { waitNotice, showWaitNotice } = useTurnWaitNotice(Boolean(activePlayer));

  const selectedTargets = useMemo(() => {
    if (!selected) return [];
    return legalMoves.filter((m) => m.from.r === selected.r && m.from.c === selected.c);
  }, [legalMoves, selected]);

  const handleSquareClick = async (r: number, c: number) => {
    if (!activePlayer) {
      if (mode === 'practice' && !practiceWinner) {
        showWaitNotice(t('lobby.waitOpponentMove', { name: t('lobby.botName') }));
      } else if (mode === 'multiplayer' && session?.status === 'active') {
        const oppName =
          session.current_turn_user_id === session.player1_id
            ? (session.player1?.full_name ?? 'Player')
            : (session.player2?.full_name ?? 'Player');
        showWaitNotice(t('lobby.waitOpponentMove', { name: oppName }));
      }
      return;
    }
    if (busyMove) return;

    const targetMove = selectedTargets.find((m) => m.to.r === r && m.to.c === c);
    if (targetMove) {
      if (mode === 'practice') {
        const res = applyCheckerMove(practiceBoard, targetMove);
        setPracticeBoard(res.nextBoard);
        setPracticeMovesCount((cnt) => cnt + 1);
        setSelected(null);

        if (res.canContinueJump && res.nextMustJumpFrom) {
          setPracticeMustJump(res.nextMustJumpFrom);
          setSelected(res.nextMustJumpFrom);
        } else {
          setPracticeMustJump(null);
          const winner = checkCheckersWinner(res.nextBoard, 'p2');
          if (winner) {
            setPracticeWinner(winner);
            setPracticeEndTime(Date.now());
          } else {
            setPracticeTurn('p2');
          }
        }
        return;
      }

      if (!session || !session.player2_id) return;
      const res = applyCheckerMove(mpBoard, targetMove);
      const nextPlayerRole: CheckerPlayer = myMpRole === 'p1' ? 'p2' : 'p1';
      const nextTurnUserId = res.canContinueJump
        ? user!.id
        : myMpRole === 'p1'
          ? session.player2_id
          : session.player1_id;
      const winnerRole = res.canContinueJump
        ? null
        : checkCheckersWinner(res.nextBoard, nextPlayerRole);
      const winnerId =
        winnerRole === 'p1'
          ? session.player1_id
          : winnerRole === 'p2'
            ? session.player2_id
            : null;

      setBusyMove(true);
      setErrorMsg(null);
      try {
        const updated = await submitCheckersMove({
          sessionId: session.id,
          nextBoard: res.nextBoard,
          nextTurnUserId,
          mustJumpFrom: res.nextMustJumpFrom,
          winnerId,
          isDraw: false,
          movesCount: mpMovesCount + 1,
        });
        setSession(updated);
        setSelected(res.nextMustJumpFrom);
        if (updated.status === 'completed') {
          void loadHistory();
          void refreshProfile();
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
      } finally {
        setBusyMove(false);
      }
      return;
    }

    // Select own piece that has at least one legal move
    if (getPieceOwner(activeBoard[r][c]) === activePlayer) {
      const hasMoves = legalMoves.some((m) => m.from.r === r && m.from.c === c);
      if (hasMoves) {
        setSelected({ r, c });
      }
    }
  };

  const handleCopyCode = async () => {
    if (!session?.room_code) return;
    await navigator.clipboard.writeText(session.room_code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const counts = useMemo(() => countPieces(activeBoard), [activeBoard]);
  const flipBoard = mode === 'multiplayer' && myMpRole === 'p2';
  const boardIndices = useMemo(
    () => (flipBoard ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]),
    [flipBoard]
  );
  const humanName = profile?.full_name ?? t('lobby.guestName');
  const turnPlayerName =
    session?.current_turn_user_id === session?.player1_id
      ? (session?.player1?.full_name ?? 'Player')
      : (session?.player2?.full_name ?? 'Player');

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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-fuchsia-600 text-white shadow-sm">
              <Gamepad2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                {t('games.catalog.checkers.title')}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t('games.catalog.checkers.rules')}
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
          gameSlug="checkers"
          onSessionJoined={(joined) => {
            setSelected(null);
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
                  <p className="text-xs font-semibold text-purple-600 dark:text-violet-300">
                    {t('checkers.purplePieces')}: {counts.p1}
                  </p>
                </div>
              </div>

              <div className="text-center">
                <span className="inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                  {activeMustJump
                    ? t('checkers.mustJump')
                    : mode === 'practice'
                      ? practiceTurn === 'p1'
                        ? t('checkers.yourTurn')
                        : t('checkers.opponentTurn', { name: t('lobby.botName') })
                      : session?.status === 'completed'
                        ? t('matchResult.title')
                        : isMyTurnMp
                          ? t('checkers.yourTurn')
                          : t('checkers.opponentTurn', { name: turnPlayerName })}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 text-right">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? t('lobby.botName') : session?.player2?.full_name}
                  </p>
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-300">
                    {t('checkers.bluePieces')}: {counts.p2}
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

          {(mode === 'practice' || session?.status === 'active' || session?.status === 'completed') && (
            <div className="flex flex-col items-center gap-4">
              <TurnWaitBanner message={waitNotice} />
              <div className="w-full max-w-md overflow-hidden rounded-2xl border-4 border-navy-700 shadow-glow">
                <div className="grid grid-cols-8">
                  {boardIndices.map((r) =>
                    boardIndices.map((c) => {
                      const piece = activeBoard[r][c];
                      const isDark = (r + c) % 2 === 0;
                      const isSelected = selected?.r === r && selected?.c === c;
                      const isTarget = selectedTargets.some((m) => m.to.r === r && m.to.c === c);
                      const owner = getPieceOwner(piece);
                      const isMovableOrigin =
                        Boolean(activePlayer) &&
                        owner === activePlayer &&
                        legalMoves.some((m) => m.from.r === r && m.from.c === c);
                      const hasCaptureAvailable = legalMoves.some((m) => Boolean(m.captured));

                      return (
                        <button
                          key={`${r}-${c}`}
                          type="button"
                          disabled={!isDark}
                          onClick={() => void handleSquareClick(r, c)}
                          className={cn(
                            'relative flex aspect-square items-center justify-center transition-colors',
                            isDark ? 'bg-navy-800' : 'bg-slate-200 dark:bg-slate-600',
                            isSelected && 'ring-2 ring-inset ring-amber-400',
                            isTarget && 'bg-emerald-700/70'
                          )}
                        >
                          {isTarget && (
                            <span className="h-3.5 w-3.5 rounded-full bg-emerald-300/90" />
                          )}
                          {piece && (
                            <span
                              className={cn(
                                'flex h-[74%] w-[74%] items-center justify-center rounded-full border-2 shadow-md transition-transform',
                                owner === 'p1'
                                  ? 'border-purple-200 bg-gradient-to-br from-purple-500 to-violet-700 text-white'
                                  : 'border-blue-100 bg-gradient-to-br from-blue-400 to-cyan-600 text-white',
                                isMovableOrigin &&
                                  (hasCaptureAvailable
                                    ? 'ring-2 ring-amber-400 hover:scale-105'
                                    : 'ring-2 ring-purple-300/60 hover:scale-105')
                              )}
                            >
                              {isKingPiece(piece) && <Crown className="h-4 w-4 text-amber-300" />}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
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

          {mode === 'practice' && practiceWinner && (
            <MatchResultPanel
              player1={{
                id: user?.id ?? 'human',
                fullName: humanName,
                username: profile?.username,
                avatarUrl: profile?.avatar_url,
                statLabel: t('checkers.piecesLeft'),
                statValue: `${counts.p1}`,
              }}
              player2={{
                id: 'bot',
                fullName: t('lobby.botName'),
                statLabel: t('checkers.piecesLeft'),
                statValue: `${counts.p2}`,
              }}
              winnerId={practiceWinner === 'p1' ? (user?.id ?? 'human') : 'bot'}
              isDraw={false}
              matchDateIso={new Date().toISOString()}
              durationSeconds={
                practiceEndTime ? Math.round((practiceEndTime - practiceStartTime) / 1000) : 0
              }
              detailsSummary={`${t('xo.movesStat')}: ${practiceMovesCount}`}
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
                statLabel: t('checkers.piecesLeft'),
                statValue: `${counts.p1}`,
              }}
              player2={{
                id: session.player2.id,
                fullName: session.player2.full_name,
                username: session.player2.username,
                avatarUrl: session.player2.avatar_url,
                statLabel: t('checkers.piecesLeft'),
                statValue: `${counts.p2}`,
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
              detailsSummary={`${t('xo.movesStat')}: ${mpMovesCount}`}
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
                    setSelected(null);
                    setSession(nextSess);
                  }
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
