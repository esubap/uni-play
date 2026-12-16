import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Dices,
  Flag,
  History,
  Loader2,
  Star,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { InGameChat } from '@/components/games/InGameChat';
import { MatchCancelledCard } from '@/components/games/MatchCancelledCard';
import { MatchResultPanel } from '@/components/games/MatchResultPanel';
import { MultiplayerLobby } from '@/components/games/MultiplayerLobby';
import { TurnWaitBanner, useTurnWaitNotice } from '@/components/games/TurnWaitBanner';
import {
  applyPracticeDiceRoll,
  applyPracticeLudoMove,
  createInitialLudoState,
  getLegalLudoTokenIndices,
  getTokenCoord,
  OUTER_TRACK,
  P1_HOME_COL,
  P1_YARD_SPOTS,
  P2_HOME_COL,
  P2_YARD_SPOTS,
  pickBotLudoToken,
  SAFE_TRACK_INDICES,
  type LudoPlayer,
  type LudoState,
} from '@/games/ludoLogic';
import { useAuth } from '@/hooks/useAuth';
import { useSessionQueryJoin } from '@/hooks/useSessionQueryJoin';
import {
  fetchGameMatchHistory,
  fetchSessionById,
  forfeitMatch,
  requestMatchRematch,
  rollLudoDice,
  submitLudoMove,
  subscribeToGameSession,
} from '@/services/gameService';
import type { GameResultItem, GameSession } from '@/types';
import { cn } from '@/utils/cn';

type Mode = 'lobby' | 'multiplayer' | 'practice';

const PIP_POSITIONS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DiceFace({ value, rolling }: { value: number | null; rolling?: boolean }) {
  const pips = value ? (PIP_POSITIONS[value] ?? []) : [];
  return (
    <div
      className={cn(
        'grid h-14 w-14 grid-cols-3 grid-rows-3 gap-1 rounded-2xl border-2 border-purple-300 bg-white p-2.5 shadow-md transition-transform dark:border-violet-400/50 dark:bg-navy-800',
        rolling && 'animate-spin'
      )}
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <span key={idx} className="flex items-center justify-center">
          {pips.includes(idx) && (
            <span className="h-2 w-2 rounded-full bg-purple-600 dark:bg-violet-300" />
          )}
        </span>
      ))}
    </div>
  );
}

function parseLudoState(raw: Record<string, unknown> | undefined): LudoState {
  const fallback = createInitialLudoState();
  if (!raw) return fallback;
  const p1 = Array.isArray(raw.p1_tokens) ? (raw.p1_tokens as number[]) : fallback.p1_tokens;
  const p2 = Array.isArray(raw.p2_tokens) ? (raw.p2_tokens as number[]) : fallback.p2_tokens;
  return {
    p1_tokens: p1.length === 4 ? p1 : fallback.p1_tokens,
    p2_tokens: p2.length === 4 ? p2 : fallback.p2_tokens,
    dice: typeof raw.dice === 'number' ? raw.dice : null,
    phase: raw.phase === 'move' ? 'move' : 'roll',
    consecutive_sixes:
      typeof raw.consecutive_sixes === 'number' ? raw.consecutive_sixes : 0,
    last_event:
      typeof raw.last_event === 'string'
        ? (raw.last_event as LudoState['last_event'])
        : 'start',
    p1_captures: typeof raw.p1_captures === 'number' ? raw.p1_captures : 0,
    p2_captures: typeof raw.p2_captures === 'number' ? raw.p2_captures : 0,
    rolls_count: typeof raw.rolls_count === 'number' ? raw.rolls_count : 0,
  };
}

function formatTokenStatus(pos: number, t: (k: string, o?: Record<string, unknown>) => string): string {
  if (pos === -1) return t('ludo.tokenInYard');
  if (pos === 56) return t('ludo.tokenHome');
  if (pos >= 51) return t('ludo.tokenHomeStretch', { step: pos - 50 });
  return t('ludo.tokenStep', { step: pos + 1 });
}

export function LudoPage() {
  const { t } = useTranslation();
  const { user, profile, refreshProfile } = useAuth();

  const [mode, setMode] = useState<Mode>('lobby');
  const [session, setSession] = useState<GameSession | null>(null);
  const [history, setHistory] = useState<GameResultItem[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Practice mode state
  const [practiceState, setPracticeState] = useState<LudoState>(() => createInitialLudoState());
  const [practiceTurn, setPracticeTurn] = useState<LudoPlayer>('p1');
  const [practiceWinner, setPracticeWinner] = useState<LudoPlayer | null>(null);
  const [practiceStartTime, setPracticeStartTime] = useState(Date.now());
  const [practiceEndTime, setPracticeEndTime] = useState<number | null>(null);

  const isMyTurnMp =
    mode === 'multiplayer' &&
    session?.status === 'active' &&
    Boolean(user?.id) &&
    session.current_turn_user_id === user?.id;

  const canHumanAct =
    mode === 'practice'
      ? practiceTurn === 'p1' && !practiceWinner
      : isMyTurnMp;

  const { waitNotice, showWaitNotice } = useTurnWaitNotice(canHumanAct);

  const loadHistory = useCallback(async () => {
    const items = await fetchGameMatchHistory('ludo', user?.id, 6);
    setHistory(items);
  }, [user?.id]);

  const handleQueryJoined = useCallback((joined: GameSession) => {
    setSession(joined);
    setMode('multiplayer');
  }, []);
  useSessionQueryJoin('ludo', handleQueryJoined);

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

  const startPractice = () => {
    setErrorMsg(null);
    setPracticeState(createInitialLudoState());
    setPracticeTurn('p1');
    setPracticeWinner(null);
    setPracticeStartTime(Date.now());
    setPracticeEndTime(null);
    setMode('practice');
  };

  // Practice bot auto-turn
  useEffect(() => {
    if (mode !== 'practice' || practiceTurn !== 'p2' || practiceWinner) return;

    const timer = window.setTimeout(() => {
      if (practiceState.phase === 'roll') {
        const { nextState, nextTurn } = applyPracticeDiceRoll(practiceState, 'p2');
        setPracticeState(nextState);
        setPracticeTurn(nextTurn);
      } else {
        const chosen = pickBotLudoToken(practiceState);
        if (chosen >= 0) {
          const { nextState, nextTurn, winner } = applyPracticeLudoMove(
            practiceState,
            'p2',
            chosen
          );
          setPracticeState(nextState);
          setPracticeTurn(nextTurn);
          if (winner) {
            setPracticeWinner(winner);
            setPracticeEndTime(Date.now());
          }
        } else {
          setPracticeTurn('p1');
        }
      }
    }, 620);

    return () => window.clearTimeout(timer);
  }, [mode, practiceState, practiceTurn, practiceWinner]);

  const activeState = useMemo(
    () =>
      mode === 'practice'
        ? practiceState
        : parseLudoState(session?.state as Record<string, unknown> | undefined),
    [mode, practiceState, session?.state]
  );

  const myMpRole: LudoPlayer | null =
    mode === 'multiplayer' && session && user
      ? session.player1_id === user.id
        ? 'p1'
        : session.player2_id === user.id
          ? 'p2'
          : null
      : null;

  const activeTurnPlayer: LudoPlayer | null =
    mode === 'practice'
      ? practiceWinner
        ? null
        : practiceTurn
      : session?.status === 'active'
        ? session.current_turn_user_id === session.player1_id
          ? 'p1'
          : 'p2'
        : null;

  const myRole: LudoPlayer = mode === 'practice' ? 'p1' : (myMpRole ?? 'p1');
  const myTokens = myRole === 'p1' ? activeState.p1_tokens : activeState.p2_tokens;

  const legalTokenIndices = useMemo(() => {
    if (!canHumanAct || activeState.phase !== 'move') return [];
    return getLegalLudoTokenIndices(myTokens, activeState.dice);
  }, [activeState.dice, activeState.phase, canHumanAct, myTokens]);

  const turnPlayerName =
    session?.current_turn_user_id === session?.player1_id
      ? (session?.player1?.full_name ?? 'Player')
      : (session?.player2?.full_name ?? 'Player');

  const handleRollDice = async () => {
    if (busyAction) return;
    if (!canHumanAct) {
      showWaitNotice(
        t('lobby.waitOpponentMove', {
          name: mode === 'practice' ? t('lobby.botName') : turnPlayerName,
        })
      );
      return;
    }
    if (activeState.phase !== 'roll') return;

    if (mode === 'practice') {
      const { nextState, nextTurn } = applyPracticeDiceRoll(practiceState, 'p1');
      setPracticeState(nextState);
      setPracticeTurn(nextTurn);
      return;
    }

    if (!session) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const updated = await rollLudoDice(session.id);
      setSession(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleMoveToken = async (tokenIndex: number) => {
    if (busyAction) return;
    if (!canHumanAct) {
      showWaitNotice(
        t('lobby.waitOpponentMove', {
          name: mode === 'practice' ? t('lobby.botName') : turnPlayerName,
        })
      );
      return;
    }
    if (activeState.phase !== 'move' || !legalTokenIndices.includes(tokenIndex)) return;

    if (mode === 'practice') {
      const { nextState, nextTurn, winner } = applyPracticeLudoMove(
        practiceState,
        'p1',
        tokenIndex
      );
      setPracticeState(nextState);
      setPracticeTurn(nextTurn);
      if (winner) {
        setPracticeWinner(winner);
        setPracticeEndTime(Date.now());
      }
      return;
    }

    if (!session) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const updated = await submitLudoMove(session.id, tokenIndex);
      setSession(updated);
      if (updated.status === 'completed') {
        void loadHistory();
        void refreshProfile();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyCode = async () => {
    if (!session?.room_code) return;
    await navigator.clipboard.writeText(session.room_code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  // Flip board 180 deg for Player 2 so both players have their yard at bottom-left
  const flipBoard = mode === 'multiplayer' && myMpRole === 'p2';
  const gridIndices = useMemo(
    () =>
      flipBoard
        ? [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
        : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    [flipBoard]
  );

  // Map every (r, c) cell to tokens currently standing there
  const tokensByCell = useMemo(() => {
    const map = new Map<string, Array<{ player: LudoPlayer; index: number }>>();
    (['p1', 'p2'] as LudoPlayer[]).forEach((pl) => {
      const arr = pl === 'p1' ? activeState.p1_tokens : activeState.p2_tokens;
      arr.forEach((pos, idx) => {
        const coord = getTokenCoord(pl, idx, pos);
        if (!coord) return;
        const key = `${coord.r}-${coord.c}`;
        const list = map.get(key) ?? [];
        list.push({ player: pl, index: idx });
        map.set(key, list);
      });
    });
    return map;
  }, [activeState.p1_tokens, activeState.p2_tokens]);

  const trackCoordSet = useMemo(() => {
    const m = new Map<string, number>();
    OUTER_TRACK.forEach((pt, idx) => m.set(`${pt.r}-${pt.c}`, idx));
    return m;
  }, []);

  const p1HomeCount = activeState.p1_tokens.filter((p) => p === 56).length;
  const p2HomeCount = activeState.p2_tokens.filter((p) => p === 56).length;
  const humanName = profile?.full_name ?? t('lobby.guestName');

  const eventText = useMemo(() => {
    if (activeState.last_event === 'three_sixes') return t('ludo.events.threeSixes');
    if (activeState.last_event === 'no_moves') return t('ludo.events.noMoves', { dice: activeState.dice });
    if (activeState.last_event === 'captured') return t('ludo.events.captured');
    if (activeState.last_event === 'home') return t('ludo.events.home');
    if (activeState.last_event === 'left_yard') return t('ludo.events.leftYard');
    if (activeState.last_event === 'rolled' && activeState.phase === 'move') {
      return t('ludo.events.pickToken', { dice: activeState.dice });
    }
    return t('ludo.events.rollPrompt');
  }, [activeState.dice, activeState.last_event, activeState.phase, t]);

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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 via-purple-600 to-cyan-600 text-white shadow-sm">
              <Dices className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                {t('games.catalog.ludo.title')}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t('games.catalog.ludo.rules')}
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
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('lobby.backToLobby')}</span>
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
          gameSlug="ludo"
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

          {/* Player Header Strip */}
          {(mode === 'practice' || (session && session.player2 && session.status !== 'abandoned')) && (
            <div className="uni-card grid grid-cols-3 items-center gap-3 p-4">
              <div
                className={cn(
                  'flex items-center gap-3 rounded-xl p-2 transition-all',
                  activeTurnPlayer === 'p1' &&
                    'bg-purple-50 ring-1 ring-purple-300 dark:bg-violet-500/15 dark:ring-violet-500/40'
                )}
              >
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
                    {t('ludo.homeCount', { count: p1HomeCount })}
                  </p>
                </div>
              </div>

              <div className="text-center">
                <span className="inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                  {mode === 'practice'
                    ? practiceWinner
                      ? t('matchResult.title')
                      : practiceTurn === 'p1'
                        ? t('checkers.yourTurn')
                        : t('checkers.opponentTurn', { name: t('lobby.botName') })
                    : session?.status === 'completed'
                      ? t('matchResult.title')
                      : isMyTurnMp
                        ? t('checkers.yourTurn')
                        : t('checkers.opponentTurn', { name: turnPlayerName })}
                </span>
              </div>

              <div
                className={cn(
                  'flex items-center justify-end gap-3 rounded-xl p-2 text-right transition-all',
                  activeTurnPlayer === 'p2' &&
                    'bg-blue-50 ring-1 ring-blue-300 dark:bg-blue-500/15 dark:ring-blue-500/40'
                )}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? t('lobby.botName') : session?.player2?.full_name}
                  </p>
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-300">
                    {t('ludo.homeCount', { count: p2HomeCount })}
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

          {/* Active Board & Dice Controls */}
          {(mode === 'practice' || session?.status === 'active' || session?.status === 'completed') && (
            <div className="grid items-start gap-6 lg:grid-cols-12">
              <div className="flex flex-col items-center gap-3 lg:col-span-7">
                <TurnWaitBanner message={waitNotice} />

                <div className="w-full max-w-[520px] overflow-hidden rounded-2xl border-4 border-slate-300 bg-slate-200 shadow-glow dark:border-navy-700 dark:bg-navy-800">
                  <div className="grid grid-cols-[repeat(15,minmax(0,1fr))]">
                    {gridIndices.map((r) =>
                      gridIndices.map((c) => {
                        const key = `${r}-${c}`;
                        const trackIdx = trackCoordSet.get(key);
                        const isSafe = trackIdx !== undefined && SAFE_TRACK_INDICES.has(trackIdx);
                        const isP1Start = trackIdx === 40;
                        const isP2Start = trackIdx === 14;
                        const isP1HomeCol = P1_HOME_COL.some((pt) => pt.r === r && pt.c === c);
                        const isP2HomeCol = P2_HOME_COL.some((pt) => pt.r === r && pt.c === c);
                        const isCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
                        const isP1Yard = r >= 9 && c <= 5;
                        const isP2Yard = r <= 5 && c >= 9;
                        const isDecoTopLeft = r <= 5 && c <= 5;
                        const isDecoBottomRight = r >= 9 && c >= 9;
                        const isP1Spot = P1_YARD_SPOTS.some((pt) => pt.r === r && pt.c === c);
                        const isP2Spot = P2_YARD_SPOTS.some((pt) => pt.r === r && pt.c === c);

                        const cellTokens = tokensByCell.get(key) ?? [];
                        const clickableMyToken = cellTokens.find(
                          (tk) => tk.player === myRole && legalTokenIndices.includes(tk.index)
                        );

                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={!clickableMyToken}
                            onClick={() => {
                              if (clickableMyToken) void handleMoveToken(clickableMyToken.index);
                            }}
                            className={cn(
                              'relative flex aspect-square items-center justify-center border-[0.5px] border-slate-300/60 text-[10px] dark:border-navy-700/70',
                              isP1Yard && 'border-transparent bg-purple-600/20 dark:bg-purple-900/40',
                              isP2Yard && 'border-transparent bg-blue-600/20 dark:bg-blue-900/40',
                              isDecoTopLeft && 'border-transparent bg-amber-500/15 dark:bg-amber-900/20',
                              isDecoBottomRight && 'border-transparent bg-emerald-500/15 dark:bg-emerald-900/20',
                              isCenter && 'border-purple-300/50 bg-gradient-to-br from-purple-500/30 via-violet-500/25 to-blue-500/30 dark:border-violet-500/30',
                              (isP1Start || isP1HomeCol) && 'bg-purple-500/35 dark:bg-purple-700/45',
                              (isP2Start || isP2HomeCol) && 'bg-blue-500/35 dark:bg-blue-700/45',
                              !isP1Yard &&
                                !isP2Yard &&
                                !isDecoTopLeft &&
                                !isDecoBottomRight &&
                                !isCenter &&
                                !isP1Start &&
                                !isP2Start &&
                                !isP1HomeCol &&
                                !isP2HomeCol &&
                                'bg-white dark:bg-navy-850',
                              (isP1Spot || isP2Spot) && 'rounded-full ring-2 ring-inset ring-white/70 dark:ring-white/20',
                              clickableMyToken &&
                                'z-10 cursor-pointer ring-2 ring-amber-400 hover:scale-105'
                            )}
                          >
                            {r === 7 && c === 7 && cellTokens.length === 0 && (
                              <Crown className="h-3.5 w-3.5 text-amber-500" />
                            )}
                            {isSafe && cellTokens.length === 0 && (
                              <Star className="h-2.5 w-2.5 text-amber-500/80 dark:text-amber-300/80" />
                            )}

                            {cellTokens.length > 0 && (
                              <div className="flex flex-wrap items-center justify-center gap-0.5">
                                {cellTokens.slice(0, 2).map((tk) => {
                                  const isLegal =
                                    tk.player === myRole && legalTokenIndices.includes(tk.index);
                                  return (
                                    <span
                                      key={`${tk.player}-${tk.index}`}
                                      className={cn(
                                        'flex h-4 w-4 items-center justify-center rounded-full border text-[8px] font-extrabold text-white shadow-sm sm:h-5 sm:w-5',
                                        tk.player === 'p1'
                                          ? 'border-purple-200 bg-gradient-to-br from-purple-500 to-violet-700'
                                          : 'border-blue-100 bg-gradient-to-br from-blue-400 to-cyan-600',
                                        isLegal && 'animate-pulse ring-2 ring-amber-300'
                                      )}
                                    >
                                      {tk.index + 1}
                                    </span>
                                  );
                                })}
                                {cellTokens.length > 2 && (
                                  <span className="rounded bg-slate-900/80 px-0.5 text-[7px] font-bold text-white">
                                    +{cellTokens.length - 2}
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Dice Control + Quick Token Buttons */}
              <div className="space-y-4 lg:col-span-5">
                <div className="uni-card space-y-4 p-5">
                  <div className="flex items-center justify-between gap-4">
                    <DiceFace value={activeState.dice} rolling={busyAction} />
                    <div className="flex-1 space-y-1">
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {activeState.dice
                          ? t('ludo.rolledValue', { value: activeState.dice })
                          : t('ludo.readyToRoll')}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{eventText}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyAction || !canHumanAct || activeState.phase !== 'roll'}
                    onClick={() => void handleRollDice()}
                    className="uni-btn-primary w-full py-3 text-sm disabled:opacity-50"
                  >
                    {busyAction ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Dices className="h-4 w-4" />
                    )}
                    <span>{t('ludo.rollDice')}</span>
                  </button>

                  {/* Tap-friendly Token Buttons (especially helpful on mobile!) */}
                  <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-navy-700">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {t('ludo.yourTokensLabel')}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {myTokens.map((pos, idx) => {
                        const isLegal = legalTokenIndices.includes(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={!isLegal || busyAction}
                            onClick={() => void handleMoveToken(idx)}
                            className={cn(
                              'flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-all',
                              isLegal
                                ? 'border-amber-400 bg-amber-50 font-bold text-slate-900 shadow-sm hover:-translate-y-0.5 dark:bg-amber-500/15 dark:text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-500 opacity-75 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-400'
                            )}
                          >
                            <span className="font-bold">#{idx + 1}</span>
                            <span className="text-[11px]">{formatTokenStatus(pos, t)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {mode === 'multiplayer' && session?.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => void forfeitMatch(session.id).then(setSession)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{t('lobby.forfeitMatch')}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {mode === 'practice' && practiceWinner && (
            <MatchResultPanel
              player1={{
                id: user?.id ?? 'human',
                fullName: humanName,
                username: profile?.username,
                avatarUrl: profile?.avatar_url,
                statLabel: t('ludo.tokensHomeLabel'),
                statValue: `${p1HomeCount} / 4`,
              }}
              player2={{
                id: 'bot',
                fullName: t('lobby.botName'),
                statLabel: t('ludo.tokensHomeLabel'),
                statValue: `${p2HomeCount} / 4`,
              }}
              winnerId={practiceWinner === 'p1' ? (user?.id ?? 'human') : 'bot'}
              isDraw={false}
              matchDateIso={new Date().toISOString()}
              durationSeconds={
                practiceEndTime ? Math.round((practiceEndTime - practiceStartTime) / 1000) : 0
              }
              detailsSummary={`${t('ludo.capturesLabel')}: ${activeState.p1_captures} · ${activeState.p2_captures}`}
              onPlayAgain={startPractice}
              onRematch={startPractice}
            />
          )}

          {mode === 'multiplayer' &&
            session?.status === 'completed' &&
            session.player1 &&
            session.player2 && (
              <MatchResultPanel
                isMultiplayer
                player1={{
                  id: session.player1.id,
                  fullName: session.player1.full_name,
                  username: session.player1.username,
                  avatarUrl: session.player1.avatar_url,
                  statLabel: t('ludo.tokensHomeLabel'),
                  statValue: `${p1HomeCount} / 4`,
                }}
                player2={{
                  id: session.player2.id,
                  fullName: session.player2.full_name,
                  username: session.player2.username,
                  avatarUrl: session.player2.avatar_url,
                  statLabel: t('ludo.tokensHomeLabel'),
                  statValue: `${p2HomeCount} / 4`,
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
                detailsSummary={`${t('ludo.capturesLabel')}: ${activeState.p1_captures} · ${activeState.p2_captures}`}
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
