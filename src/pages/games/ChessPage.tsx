import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { ArrowLeft, Check, Copy, Crown, Flag, History, Loader2 } from 'lucide-react';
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
  submitChessMove,
  subscribeToGameSession,
} from '@/services/gameService';
import type { GameResultItem, GameSession } from '@/types';
import { cn } from '@/utils/cn';

type Mode = 'lobby' | 'multiplayer' | 'practice';

const UNICODE_PIECES: Record<string, string> = {
  wp: '♙',
  wn: '♘',
  wb: '♗',
  wr: '♖',
  wq: '♕',
  wk: '♔',
  bp: '♟',
  bn: '♞',
  bb: '♝',
  br: '♜',
  bq: '♛',
  bk: '♚',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

function getChessEndInfo(chess: Chess): {
  isOver: boolean;
  winnerColor: 'w' | 'b' | null;
  isDraw: boolean;
  reason: string | null;
} {
  if (chess.isCheckmate()) {
    return {
      isOver: true,
      winnerColor: chess.turn() === 'w' ? 'b' : 'w',
      isDraw: false,
      reason: 'checkmate',
    };
  }
  if (chess.isStalemate()) {
    return { isOver: true, winnerColor: null, isDraw: true, reason: 'stalemate' };
  }
  if (chess.isThreefoldRepetition()) {
    return { isOver: true, winnerColor: null, isDraw: true, reason: 'threefold repetition' };
  }
  if (chess.isInsufficientMaterial()) {
    return { isOver: true, winnerColor: null, isDraw: true, reason: 'insufficient material' };
  }
  if (chess.isDraw()) {
    return { isOver: true, winnerColor: null, isDraw: true, reason: '50-move rule' };
  }
  return { isOver: false, winnerColor: null, isDraw: false, reason: null };
}

export function ChessPage() {
  const { t } = useTranslation();
  const { user, profile, refreshProfile } = useAuth();

  const [mode, setMode] = useState<Mode>('lobby');
  const [session, setSession] = useState<GameSession | null>(null);
  const [history, setHistory] = useState<GameResultItem[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(
    null
  );
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyMove, setBusyMove] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Practice state
  const [practiceFen, setPracticeFen] = useState(() => new Chess().fen());
  const [practiceMoves, setPracticeMoves] = useState<string[]>([]);
  const [practiceLastMove, setPracticeLastMove] = useState<{ from: string; to: string } | null>(
    null
  );
  const [practiceResigned, setPracticeResigned] = useState(false);
  const [practiceStartTime, setPracticeStartTime] = useState(Date.now());
  const [practiceEndTime, setPracticeEndTime] = useState<number | null>(null);

  const loadHistory = useCallback(async () => {
    const items = await fetchGameMatchHistory('chess', user?.id, 6);
    setHistory(items);
  }, [user?.id]);

  const handleQueryJoined = useCallback((joined: GameSession) => {
    setSelectedSquare(null);
    setPendingPromotion(null);
    setSession(joined);
    setMode('multiplayer');
  }, []);
  useSessionQueryJoin('chess', handleQueryJoined);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (mode !== 'multiplayer' || !session?.id) return;
    const unsubscribe = subscribeToGameSession(session.id, (updated) => {
      setSession(updated);
      setSelectedSquare(null);
      setPendingPromotion(null);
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

  const practiceChess = useMemo(() => new Chess(practiceFen), [practiceFen]);
  const practiceEndInfo = useMemo(() => getChessEndInfo(practiceChess), [practiceChess]);

  // Bot turn (Black) in Practice mode
  useEffect(() => {
    if (mode !== 'practice' || practiceResigned || practiceEndInfo.isOver) return;
    if (practiceChess.turn() !== 'b') return;

    const timer = window.setTimeout(() => {
      const game = new Chess(practiceFen);
      const moves = game.moves({ verbose: true });
      if (moves.length === 0) return;

      // Prefer checking or capturing moves for a natural opponent
      const preferred = moves.filter((m) => Boolean(m.captured) || m.san.includes('+'));
      const chosen =
        preferred.length > 0
          ? preferred[Math.floor(Math.random() * preferred.length)]
          : moves[Math.floor(Math.random() * moves.length)];

      const result = game.move({
        from: chosen.from,
        to: chosen.to,
        promotion: chosen.promotion ?? 'q',
      });
      setPracticeFen(game.fen());
      setPracticeMoves((prev) => [...prev, result.san]);
      setPracticeLastMove({ from: result.from, to: result.to });
      if (getChessEndInfo(game).isOver) {
        setPracticeEndTime(Date.now());
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [mode, practiceChess, practiceEndInfo.isOver, practiceFen, practiceResigned]);

  const startPractice = () => {
    setErrorMsg(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setPracticeFen(new Chess().fen());
    setPracticeMoves([]);
    setPracticeLastMove(null);
    setPracticeResigned(false);
    setPracticeStartTime(Date.now());
    setPracticeEndTime(null);
    setMode('practice');
  };

  const mpFen =
    (session?.state?.fen as string | undefined) ??
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const mpMoves = (session?.state?.moves as string[] | undefined) ?? [];
  const mpLastMove = (session?.state?.last_move as { from: string; to: string } | null | undefined) ?? null;

  const activeFen = mode === 'practice' ? practiceFen : mpFen;
  const activeChess = useMemo(() => new Chess(activeFen), [activeFen]);
  const boardMatrix = activeChess.board();
  const isMyColor: 'w' | 'b' =
    mode === 'practice' ? 'w' : session?.player1_id === user?.id ? 'w' : 'b';
  const canInteract =
    mode === 'practice'
      ? !practiceResigned && !practiceEndInfo.isOver && activeChess.turn() === 'w'
      : session?.status === 'active' &&
        session.current_turn_user_id === user?.id &&
        activeChess.turn() === isMyColor &&
        !busyMove;

  const { waitNotice, showWaitNotice } = useTurnWaitNotice(canInteract);

  const legalTargets = useMemo(() => {
    if (!selectedSquare || !canInteract) return new Set<string>();
    const moves = activeChess.moves({ square: selectedSquare, verbose: true });
    return new Set(moves.map((m) => m.to));
  }, [activeChess, canInteract, selectedSquare]);

  const commitMove = async (from: Square, to: Square, promotion?: PieceSymbol) => {
    const game = new Chess(activeFen);
    const moveObj = game.move({ from, to, promotion });
    if (!moveObj) return;

    setSelectedSquare(null);
    setPendingPromotion(null);

    if (mode === 'practice') {
      setPracticeFen(game.fen());
      setPracticeMoves((prev) => [...prev, moveObj.san]);
      setPracticeLastMove({ from: moveObj.from, to: moveObj.to });
      if (getChessEndInfo(game).isOver) {
        setPracticeEndTime(Date.now());
      }
      return;
    }

    if (!session || !session.player2_id) return;
    const endInfo = getChessEndInfo(game);
    const winnerId =
      endInfo.winnerColor === 'w'
        ? session.player1_id
        : endInfo.winnerColor === 'b'
          ? session.player2_id
          : null;

    setBusyMove(true);
    setErrorMsg(null);
    try {
      const updated = await submitChessMove({
        sessionId: session.id,
        fen: game.fen(),
        san: moveObj.san,
        from: moveObj.from,
        to: moveObj.to,
        inCheck: game.inCheck(),
        winnerId,
        isDraw: endInfo.isDraw,
        endReason: endInfo.reason,
      });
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

  const handleSquareClick = (sq: Square) => {
    if (!canInteract) {
      if (mode === 'practice' && !practiceResigned && !practiceEndInfo.isOver) {
        showWaitNotice(t('lobby.waitOpponentMove', { name: t('lobby.botName') }));
      } else if (mode === 'multiplayer' && session?.status === 'active' && !busyMove) {
        const oppName =
          session.current_turn_user_id === session.player1_id
            ? (session.player1?.full_name ?? 'Player')
            : (session.player2?.full_name ?? 'Player');
        showWaitNotice(t('lobby.waitOpponentMove', { name: oppName }));
      }
      return;
    }

    if (selectedSquare && legalTargets.has(sq)) {
      const candidateMoves = activeChess
        .moves({ square: selectedSquare, verbose: true })
        .filter((m) => m.to === sq);
      if (candidateMoves.some((m) => Boolean(m.promotion))) {
        setPendingPromotion({ from: selectedSquare, to: sq });
        return;
      }
      void commitMove(selectedSquare, sq);
      return;
    }

    const piece = activeChess.get(sq);
    if (piece && piece.color === isMyColor) {
      setSelectedSquare(sq);
    } else {
      setSelectedSquare(null);
    }
  };

  const handleCopyCode = async () => {
    if (!session?.room_code) return;
    await navigator.clipboard.writeText(session.room_code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const rankOrder = isMyColor === 'b' ? [...RANKS].reverse() : RANKS;
  const fileOrder = isMyColor === 'b' ? [...FILES].reverse() : FILES;
  const humanName = profile?.full_name ?? t('lobby.guestName');
  const activeMovesList = mode === 'practice' ? practiceMoves : mpMoves;
  const activeLastMove = mode === 'practice' ? practiceLastMove : mpLastMove;

  const turnPlayerName =
    session?.current_turn_user_id === session?.player1_id
      ? (session?.player1?.full_name ?? 'Player')
      : (session?.player2?.full_name ?? 'Player');

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-700 text-white shadow-sm">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                {t('games.catalog.chess.title')}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t('games.catalog.chess.rules')}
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
          gameSlug="chess"
          onSessionJoined={(joined) => {
            setSelectedSquare(null);
            setPendingPromotion(null);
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
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                    ♔ {t('chess.white')}
                  </p>
                </div>
              </div>

              <div className="text-center">
                <span
                  className={cn(
                    'inline-block rounded-full px-3 py-1 text-xs font-bold',
                    activeChess.inCheck()
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-navy-800 dark:text-slate-200'
                  )}
                >
                  {activeChess.inCheck() ? `${t('chess.inCheck')} · ` : ''}
                  {mode === 'practice'
                    ? practiceEndInfo.isOver || practiceResigned
                      ? t('matchResult.title')
                      : activeChess.turn() === 'w'
                        ? t('chess.yourTurn', { color: t('chess.white') })
                        : t('chess.opponentTurn', {
                            name: t('lobby.botName'),
                            color: t('chess.black'),
                          })
                    : session?.status === 'completed'
                      ? t('matchResult.title')
                      : canInteract
                        ? t('chess.yourTurn', {
                            color: isMyColor === 'w' ? t('chess.white') : t('chess.black'),
                          })
                        : t('chess.opponentTurn', {
                            name: turnPlayerName,
                            color: activeChess.turn() === 'w' ? t('chess.white') : t('chess.black'),
                          })}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 text-right">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? t('lobby.botName') : session?.player2?.full_name}
                  </p>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-300">
                    ♚ {t('chess.black')}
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
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Board */}
              <div className="flex flex-col items-center gap-4 lg:col-span-8">
                <TurnWaitBanner message={waitNotice} />
                {pendingPromotion && (
                  <div className="uni-card flex flex-wrap items-center gap-2 p-3">
                    <span className="text-xs font-bold">{t('chess.choosePromotion')}</span>
                    {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                      <button
                        key={promo}
                        type="button"
                        onClick={() =>
                          void commitMove(pendingPromotion.from, pendingPromotion.to, promo)
                        }
                        className="rounded-xl border border-purple-300 bg-purple-50 px-3 py-1.5 text-xl hover:bg-purple-100 dark:border-violet-500/40 dark:bg-navy-800"
                      >
                        {UNICODE_PIECES[`${isMyColor}${promo}`]}
                      </button>
                    ))}
                  </div>
                )}

                <div className="w-full max-w-lg overflow-hidden rounded-2xl border-4 border-navy-700 shadow-glow">
                  <div className="grid grid-cols-8">
                    {rankOrder.map((rank) =>
                      fileOrder.map((file) => {
                        const sq = `${file}${rank}` as Square;
                        const rowIdx = RANKS.indexOf(rank);
                        const colIdx = FILES.indexOf(file);
                        const isLight = (rowIdx + colIdx) % 2 === 0;
                        const piece = boardMatrix[rowIdx]?.[colIdx] ?? null;
                        const isSelected = selectedSquare === sq;
                        const isTarget = legalTargets.has(sq);
                        const isLast =
                          activeLastMove?.from === sq || activeLastMove?.to === sq;

                        return (
                          <button
                            key={sq}
                            type="button"
                            onClick={() => handleSquareClick(sq)}
                            aria-label={sq}
                            className={cn(
                              'relative flex aspect-square items-center justify-center text-2xl transition-colors sm:text-4xl',
                              isLight
                                ? 'bg-slate-100 text-slate-900'
                                : 'bg-indigo-900/90 text-white',
                              isLast && 'ring-2 ring-inset ring-purple-400/80',
                              isSelected && 'bg-amber-300/80 dark:bg-amber-400/70',
                              isTarget && 'bg-emerald-400/55'
                            )}
                          >
                            {isTarget && !piece && (
                              <span className="h-3 w-3 rounded-full bg-emerald-600/80" />
                            )}
                            {piece && (
                              <span
                                className={cn(
                                  'select-none leading-none drop-shadow-sm',
                                  piece.color === 'w'
                                    ? 'text-slate-900 drop-shadow-[0_1px_1px_rgba(255,255,255,0.9)]'
                                    : 'text-slate-950 dark:text-black'
                                )}
                              >
                                {UNICODE_PIECES[`${piece.color}${piece.type}`]}
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {((mode === 'practice' && !practiceResigned && !practiceEndInfo.isOver) ||
                  (mode === 'multiplayer' && session?.status === 'active')) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (mode === 'practice') {
                        setPracticeResigned(true);
                        setPracticeEndTime(Date.now());
                      } else if (session) {
                        void forfeitMatch(session.id).then(setSession);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{t('chess.resign')}</span>
                  </button>
                )}
              </div>

              {/* Move History */}
              <div className="uni-card p-5 lg:col-span-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('chess.moveHistory')} ({activeMovesList.length})
                </h2>
                <div className="mt-3 grid max-h-80 grid-cols-2 gap-1.5 overflow-y-auto text-xs">
                  {activeMovesList.map((san, idx) => (
                    <div key={`${san}-${idx}`} className="uni-surface px-2.5 py-1.5 font-mono">
                      <span className="mr-1.5 text-slate-400">
                        {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.` : '...'}
                      </span>
                      <span className="font-bold">{san}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* PRACTICE RESULT */}
          {mode === 'practice' && (practiceEndInfo.isOver || practiceResigned) && (
            <MatchResultPanel
              player1={{
                id: user?.id ?? 'human',
                fullName: humanName,
                username: profile?.username,
                avatarUrl: profile?.avatar_url,
                statLabel: t('chess.colorLabel'),
                statValue: t('chess.white'),
              }}
              player2={{
                id: 'bot',
                fullName: t('lobby.botName'),
                statLabel: t('chess.colorLabel'),
                statValue: t('chess.black'),
              }}
              winnerId={
                practiceResigned
                  ? 'bot'
                  : practiceEndInfo.winnerColor === 'w'
                    ? (user?.id ?? 'human')
                    : practiceEndInfo.winnerColor === 'b'
                      ? 'bot'
                      : null
              }
              isDraw={!practiceResigned && practiceEndInfo.isDraw}
              matchDateIso={new Date().toISOString()}
              durationSeconds={
                practiceEndTime ? Math.round((practiceEndTime - practiceStartTime) / 1000) : 0
              }
              detailsSummary={
                practiceResigned
                  ? t('chess.resign')
                  : practiceEndInfo.reason === 'checkmate'
                    ? t('chess.checkmate')
                    : t('chess.drawReason', { reason: practiceEndInfo.reason ?? '' })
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
                statLabel: t('chess.colorLabel'),
                statValue: t('chess.white'),
              }}
              player2={{
                id: session.player2.id,
                fullName: session.player2.full_name,
                username: session.player2.username,
                avatarUrl: session.player2.avatar_url,
                statLabel: t('chess.colorLabel'),
                statValue: t('chess.black'),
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
              detailsSummary={`${t('chess.moveHistory')}: ${mpMoves.length}${
                session.state?.end_reason ? ` · ${String(session.state.end_reason)}` : ''
              }`}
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
                    setSelectedSquare(null);
                    setPendingPromotion(null);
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
