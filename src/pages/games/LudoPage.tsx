import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Check,
  Copy,
  Dices,
  Flag,
  History,
  Loader2,
  Play,
  Search,
  Send,
  Star,
  UserPlus,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RoleBadge } from '@/components/common/RoleBadge';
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
  displayToLogicalCoord,
  getActiveSeatsForCount,
  getLegalLudoTokenIndices,
  getTokenCoord,
  LUDO_SEATS,
  OUTER_TRACK,
  pickBotLudoToken,
  SAFE_TRACK_INDICES,
  type LudoSeat,
  type LudoState,
} from '@/games/ludoLogic';
import { useAuth } from '@/hooks/useAuth';
import { useSessionQueryJoin } from '@/hooks/useSessionQueryJoin';
import { searchUsersByUsername } from '@/services/chatService';
import {
  fetchGameMatchHistory,
  fetchSessionById,
  forfeitMatch,
  inviteToLudoRoom,
  requestMatchRematch,
  rollLudoDice,
  startLudoMatch,
  submitLudoMove,
  subscribeToGameSession,
} from '@/services/gameService';
import type { GameResultItem, GameSession, UserProfile } from '@/types';
import { cn } from '@/utils/cn';

type Mode = 'lobby' | 'multiplayer' | 'practice';

const SEAT_STYLES: Record<
  LudoSeat,
  {
    bgSolid: string;
    bgLight: string;
    ring: string;
    text: string;
    fillHex: string;
    darkHex: string;
    lightHex: string;
  }
> = {
  0: {
    bgSolid: 'bg-sky-500',
    bgLight: 'bg-sky-100 dark:bg-sky-900/50',
    ring: 'ring-sky-400',
    text: 'text-sky-600 dark:text-sky-300',
    fillHex: '#0ea5e9',
    darkHex: '#0369a1',
    lightHex: '#7dd3fc',
  },
  1: {
    bgSolid: 'bg-red-500',
    bgLight: 'bg-red-100 dark:bg-red-900/50',
    ring: 'ring-red-400',
    text: 'text-red-600 dark:text-red-300',
    fillHex: '#ef4444',
    darkHex: '#b91c1c',
    lightHex: '#fca5a5',
  },
  2: {
    bgSolid: 'bg-emerald-500',
    bgLight: 'bg-emerald-100 dark:bg-emerald-900/50',
    ring: 'ring-emerald-400',
    text: 'text-emerald-600 dark:text-emerald-300',
    fillHex: '#22c55e',
    darkHex: '#15803d',
    lightHex: '#86efac',
  },
  3: {
    bgSolid: 'bg-amber-400',
    bgLight: 'bg-amber-100 dark:bg-amber-900/50',
    ring: 'ring-amber-400',
    text: 'text-amber-600 dark:text-amber-300',
    fillHex: '#eab308',
    darkHex: '#a16207',
    lightHex: '#fde047',
  },
};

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
        'grid h-14 w-14 grid-cols-3 grid-rows-3 gap-1 rounded-2xl border-2 border-slate-300 bg-white p-2.5 shadow-md transition-transform dark:border-navy-600 dark:bg-navy-800',
        rolling && 'animate-spin'
      )}
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <span key={idx} className="flex items-center justify-center">
          {pips.includes(idx) && (
            <span className="h-2.5 w-2.5 rounded-full bg-slate-900 dark:bg-white" />
          )}
        </span>
      ))}
    </div>
  );
}

/** Glossy classic Ludo pawn/teardrop pin piece without numbers */
function LudoPawn({
  seat,
  bouncing,
  highlight,
  small,
}: {
  seat: LudoSeat;
  bouncing?: boolean;
  highlight?: boolean;
  small?: boolean;
}) {
  const st = SEAT_STYLES[seat];
  return (
    <svg
      viewBox="0 0 36 42"
      className={cn(
        'drop-shadow-[0_2px_2px_rgba(0,0,0,0.45)] transition-transform',
        small ? 'h-4 w-4 sm:h-5 sm:w-5' : 'h-[82%] w-[82%]',
        bouncing && 'animate-bounce',
        highlight && 'scale-110'
      )}
      aria-hidden="true"
    >
      {/* Outer base ring */}
      <ellipse cx="18" cy="36" rx="12" ry="4.5" fill={st.darkHex} stroke="#ffffff" strokeWidth="1.5" />
      {/* Pawn teardrop body */}
      <path
        d="M18 4 C23.5 4 27 8.5 27 13.5 C27 18.5 23 23 26.5 31.5 C27.5 34 23.5 36.5 18 36.5 C12.5 36.5 8.5 34 9.5 31.5 C13 23 9 18.5 9 13.5 C9 8.5 12.5 4 18 4 Z"
        fill={st.fillHex}
        stroke="#ffffff"
        strokeWidth="2"
      />
      {/* Top glossy sphere */}
      <circle cx="18" cy="13" r="6" fill={st.fillHex} stroke="#ffffff" strokeWidth="1.5" />
      <circle cx="16" cy="11" r="2.1" fill={st.lightHex} opacity="0.9" />
      {highlight && (
        <circle
          cx="18"
          cy="21"
          r="15"
          fill="none"
          stroke="#facc15"
          strokeWidth="2.5"
        />
      )}
    </svg>
  );
}

function parseLudoState(raw: Record<string, unknown> | undefined): LudoState {
  const fallback = createInitialLudoState(2);
  if (!raw) return fallback;

  // Support both new multi-seat format and legacy p1_tokens/p2_tokens format
  if (raw.tokens && typeof raw.tokens === 'object') {
    const activeSeats = Array.isArray(raw.active_seats)
      ? (raw.active_seats.map(Number) as LudoSeat[])
      : fallback.active_seats;
    const rawTokens = raw.tokens as Record<string, unknown>;
    const tokens: Record<string, number[]> = {};
    for (const s of activeSeats) {
      const arr = rawTokens[String(s)];
      tokens[String(s)] =
        Array.isArray(arr) && arr.length === 4 ? arr.map(Number) : [-1, -1, -1, -1];
    }
    return {
      tokens,
      active_seats: activeSeats,
      seat_users:
        raw.seat_users && typeof raw.seat_users === 'object'
          ? (raw.seat_users as Record<string, string>)
          : {},
      captures:
        raw.captures && typeof raw.captures === 'object'
          ? (raw.captures as Record<string, number>)
          : { '0': 0, '1': 0, '2': 0, '3': 0 },
      dice: typeof raw.dice === 'number' ? raw.dice : null,
      phase: raw.phase === 'move' ? 'move' : 'roll',
      consecutive_sixes:
        typeof raw.consecutive_sixes === 'number' ? raw.consecutive_sixes : 0,
      last_event:
        typeof raw.last_event === 'string'
          ? (raw.last_event as LudoState['last_event'])
          : 'start',
      rolls_count: typeof raw.rolls_count === 'number' ? raw.rolls_count : 0,
    };
  }

  return {
    tokens: {
      '0': Array.isArray(raw.p1_tokens) ? (raw.p1_tokens as number[]) : [-1, -1, -1, -1],
      '2': Array.isArray(raw.p2_tokens) ? (raw.p2_tokens as number[]) : [-1, -1, -1, -1],
    },
    active_seats: [0, 2],
    seat_users: {},
    captures: {
      '0': typeof raw.p1_captures === 'number' ? raw.p1_captures : 0,
      '2': typeof raw.p2_captures === 'number' ? raw.p2_captures : 0,
    },
    dice: typeof raw.dice === 'number' ? raw.dice : null,
    phase: raw.phase === 'move' ? 'move' : 'roll',
    consecutive_sixes:
      typeof raw.consecutive_sixes === 'number' ? raw.consecutive_sixes : 0,
    last_event:
      typeof raw.last_event === 'string'
        ? (raw.last_event as LudoState['last_event'])
        : 'start',
    rolls_count: typeof raw.rolls_count === 'number' ? raw.rolls_count : 0,
  };
}

function getCornerSeat(r: number, c: number): LudoSeat | null {
  if (r >= 9 && c <= 5) return 0; // Blue BL
  if (r <= 5 && c <= 5) return 1; // Red TL
  if (r <= 5 && c >= 9) return 2; // Green TR
  if (r >= 9 && c >= 9) return 3; // Yellow BR
  return null;
}

function isCornerWhiteInner(r: number, c: number): boolean {
  const localR = r >= 9 ? r - 9 : r;
  const localC = c >= 9 ? c - 9 : c;
  return localR >= 1 && localR <= 4 && localC >= 1 && localC <= 4;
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
  const [inviteSuccessMsg, setInviteSuccessMsg] = useState<string | null>(null);

  // Room multi-invite directory state (up to 4 players)
  const [practicePlayersCount, setPracticePlayersCount] = useState<2 | 3 | 4>(2);
  const [roomStudents, setRoomStudents] = useState<UserProfile[]>([]);
  const [roomStudentQuery, setRoomStudentQuery] = useState('');
  const [invitingStudentId, setInvitingStudentId] = useState<string | null>(null);

  // Practice mode state
  const [practiceState, setPracticeState] = useState<LudoState>(() =>
    createInitialLudoState(2)
  );
  const [practiceTurnSeat, setPracticeTurnSeat] = useState<LudoSeat>(0);
  const [practiceWinnerSeat, setPracticeWinnerSeat] = useState<LudoSeat | null>(null);
  const [practiceStartTime, setPracticeStartTime] = useState(Date.now());
  const [practiceEndTime, setPracticeEndTime] = useState<number | null>(null);

  const isMyTurnMp =
    mode === 'multiplayer' &&
    session?.status === 'active' &&
    Boolean(user?.id) &&
    session.current_turn_user_id === user?.id;

  const canHumanAct =
    mode === 'practice'
      ? practiceTurnSeat === 0 && practiceWinnerSeat === null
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

  // Load candidate students inside waiting Ludo room so 1/2/3 joined players can invite up to 4
  useEffect(() => {
    if (mode !== 'multiplayer' || session?.status !== 'waiting' || !user) return;
    void searchUsersByUsername('', user.id).then(setRoomStudents);
  }, [mode, session?.status, user]);

  const startPractice = (count: 2 | 3 | 4 = practicePlayersCount) => {
    setErrorMsg(null);
    setPracticePlayersCount(count);
    setPracticeState(createInitialLudoState(count));
    setPracticeTurnSeat(0);
    setPracticeWinnerSeat(null);
    setPracticeStartTime(Date.now());
    setPracticeEndTime(null);
    setMode('practice');
  };

  // Practice bot auto-turn (for seats !== 0)
  useEffect(() => {
    if (mode !== 'practice' || practiceTurnSeat === 0 || practiceWinnerSeat !== null) return;

    const timer = window.setTimeout(() => {
      if (practiceState.phase === 'roll') {
        const { nextState, nextTurnSeat } = applyPracticeDiceRoll(
          practiceState,
          practiceTurnSeat
        );
        setPracticeState(nextState);
        setPracticeTurnSeat(nextTurnSeat);
      } else {
        const chosen = pickBotLudoToken(practiceState, practiceTurnSeat);
        if (chosen >= 0) {
          const { nextState, nextTurnSeat, winnerSeat } = applyPracticeLudoMove(
            practiceState,
            practiceTurnSeat,
            chosen
          );
          setPracticeState(nextState);
          setPracticeTurnSeat(nextTurnSeat);
          if (winnerSeat !== null) {
            setPracticeWinnerSeat(winnerSeat);
            setPracticeEndTime(Date.now());
          }
        } else {
          setPracticeTurnSeat(0);
        }
      }
    }, 620);

    return () => window.clearTimeout(timer);
  }, [mode, practiceState, practiceTurnSeat, practiceWinnerSeat]);

  const activeState = useMemo(
    () =>
      mode === 'practice'
        ? practiceState
        : parseLudoState(session?.state as Record<string, unknown> | undefined),
    [mode, practiceState, session?.state]
  );

  // Map each active seat (0=Blue, 1=Red, 2=Green, 3=Yellow) to player info
  const seatProfiles = useMemo(() => {
    const map = new Map<
      LudoSeat,
      { id: string; name: string; avatarUrl?: string | null; role?: UserProfile['role']; isBot?: boolean }
    >();

    if (mode === 'practice') {
      const humanName = profile?.full_name ?? t('lobby.guestName');
      map.set(0, {
        id: user?.id ?? 'human',
        name: humanName,
        avatarUrl: profile?.avatar_url,
        role: profile?.role,
      });
      const active = getActiveSeatsForCount(practicePlayersCount);
      active.forEach((seat, idx) => {
        if (seat === 0) return;
        map.set(seat, {
          id: `bot-${idx}`,
          name: practicePlayersCount === 2 ? t('lobby.botName') : `${t('lobby.botName')} ${idx}`,
          isBot: true,
        });
      });
      return map;
    }

    const joined = [
      session?.player1,
      session?.player2,
      session?.player3,
      session?.player4,
    ].filter(Boolean) as UserProfile[];

    const activeSeats =
      joined.length >= 4
        ? ([0, 1, 2, 3] as LudoSeat[])
        : joined.length === 3
          ? ([0, 1, 2] as LudoSeat[])
          : ([0, 2] as LudoSeat[]);

    joined.forEach((p, idx) => {
      const seat = activeSeats[idx];
      if (seat !== undefined) {
        map.set(seat, {
          id: p.id,
          name: p.full_name,
          avatarUrl: p.avatar_url,
          role: p.role,
        });
      }
    });
    return map;
  }, [
    mode,
    practicePlayersCount,
    profile?.avatar_url,
    profile?.full_name,
    profile?.role,
    session?.player1,
    session?.player2,
    session?.player3,
    session?.player4,
    t,
    user?.id,
  ]);

  const mySeat: LudoSeat = useMemo(() => {
    if (mode === 'practice' || !user) return 0;
    for (const [seat, info] of seatProfiles.entries()) {
      if (info.id === user.id) return seat;
    }
    return 0;
  }, [mode, seatProfiles, user]);

  const activeTurnSeat: LudoSeat | null = useMemo(() => {
    if (mode === 'practice') {
      return practiceWinnerSeat !== null ? null : practiceTurnSeat;
    }
    if (session?.status !== 'active' || !session.current_turn_user_id) return null;
    for (const [seat, info] of seatProfiles.entries()) {
      if (info.id === session.current_turn_user_id) return seat;
    }
    return 0;
  }, [mode, practiceTurnSeat, practiceWinnerSeat, seatProfiles, session?.current_turn_user_id, session?.status]);

  const myTokens = activeState.tokens[String(mySeat)] ?? [-1, -1, -1, -1];

  const legalTokenIndices = useMemo(() => {
    if (!canHumanAct || activeState.phase !== 'move') return [];
    return getLegalLudoTokenIndices(myTokens, activeState.dice);
  }, [activeState.dice, activeState.phase, canHumanAct, myTokens]);

  const currentTurnInfo = activeTurnSeat !== null ? seatProfiles.get(activeTurnSeat) : null;

  const handleRollDice = async () => {
    if (busyAction) return;
    if (!canHumanAct) {
      showWaitNotice(
        t('lobby.waitOpponentMove', {
          name: currentTurnInfo?.name ?? t('lobby.opponentFallback'),
        })
      );
      return;
    }
    if (activeState.phase !== 'roll') return;

    if (mode === 'practice') {
      const { nextState, nextTurnSeat } = applyPracticeDiceRoll(practiceState, 0);
      setPracticeState(nextState);
      setPracticeTurnSeat(nextTurnSeat);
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
          name: currentTurnInfo?.name ?? t('lobby.opponentFallback'),
        })
      );
      return;
    }
    if (activeState.phase !== 'move' || !legalTokenIndices.includes(tokenIndex)) return;

    if (mode === 'practice') {
      const { nextState, nextTurnSeat, winnerSeat } = applyPracticeLudoMove(
        practiceState,
        0,
        tokenIndex
      );
      setPracticeState(nextState);
      setPracticeTurnSeat(nextTurnSeat);
      if (winnerSeat !== null) {
        setPracticeWinnerSeat(winnerSeat);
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

  const handleInviteIntoRoom = async (student: UserProfile) => {
    if (!session) return;
    setErrorMsg(null);
    setInviteSuccessMsg(null);

    if (session.player4_id) {
      setErrorMsg(t('ludo.maxPlayersReached'));
      return;
    }

    setInvitingStudentId(student.id);
    try {
      await inviteToLudoRoom(session.id, student.id);
      setInviteSuccessMsg(t('ludo.inviteSentTo', { name: student.full_name }));
      window.setTimeout(() => setInviteSuccessMsg(null), 2600);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setInvitingStudentId(null);
    }
  };

  const handleStartMultiplayerMatch = async () => {
    if (!session) return;
    setErrorMsg(null);
    setBusyAction(true);
    try {
      const updated = await startLudoMatch(session.id);
      setSession(updated);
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

  // Map every logical cell (r, c) to tokens currently standing there
  const tokensByLogicalCell = useMemo(() => {
    const map = new Map<string, Array<{ seat: LudoSeat; index: number }>>();
    for (const seat of activeState.active_seats) {
      const arr = activeState.tokens[String(seat)] ?? [];
      arr.forEach((pos, idx) => {
        const coord = getTokenCoord(seat, idx, pos);
        if (!coord) return;
        const key = `${coord.r}-${coord.c}`;
        const list = map.get(key) ?? [];
        list.push({ seat, index: idx });
        map.set(key, list);
      });
    }
    return map;
  }, [activeState.active_seats, activeState.tokens]);

  const trackCoordSet = useMemo(() => {
    const m = new Map<string, number>();
    OUTER_TRACK.forEach((pt, idx) => m.set(`${pt.r}-${pt.c}`, idx));
    return m;
  }, []);

  const eventText = useMemo(() => {
    if (activeState.last_event === 'three_sixes') return t('ludo.events.threeSixes');
    if (activeState.last_event === 'no_moves')
      return t('ludo.events.noMoves', { dice: activeState.dice });
    if (activeState.last_event === 'captured') return t('ludo.events.captured');
    if (activeState.last_event === 'home') return t('ludo.events.home');
    if (activeState.last_event === 'left_yard') return t('ludo.events.leftYard');
    if (activeState.last_event === 'rolled' && activeState.phase === 'move') {
      return t('ludo.events.pickToken', { dice: activeState.dice });
    }
    return t('ludo.events.rollPrompt');
  }, [activeState.dice, activeState.last_event, activeState.phase, t]);

  const joinedMembers = useMemo(() => {
    if (!session) return [];
    return [session.player1, session.player2, session.player3, session.player4].filter(
      Boolean
    ) as UserProfile[];
  }, [session]);

  const joinedIds = useMemo(() => new Set(joinedMembers.map((m) => m.id)), [joinedMembers]);

  const filteredRoomStudents = useMemo(() => {
    const q = roomStudentQuery.trim().toLowerCase().replace(/^@/, '');
    return roomStudents.filter((s) => {
      if (joinedIds.has(s.id)) return false;
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q)
      );
    });
  }, [joinedIds, roomStudentQuery, roomStudents]);

  // Center triangle SVG colors rotated by viewerSeat (0=BL Blue, 1=TL Red, 2=TR Green, 3=BR Yellow)
  const centerTriangleColors = useMemo(() => {
    // Visual positions in display coordinates: [Bottom, Left, Top, Right]
    const order: LudoSeat[] = [
      mySeat,
      ((mySeat + 1) % 4) as LudoSeat,
      ((mySeat + 2) % 4) as LudoSeat,
      ((mySeat + 3) % 4) as LudoSeat,
    ];
    return {
      bottom: SEAT_STYLES[order[0]].fillHex,
      left: SEAT_STYLES[order[1]].fillHex,
      top: SEAT_STYLES[order[2]].fillHex,
      right: SEAT_STYLES[order[3]].fillHex,
    };
  }, [mySeat]);

  const humanName = profile?.full_name ?? t('lobby.guestName');
  const myHomeCount = myTokens.filter((p) => p === 56).length;

  // Pick second participant for MatchResultPanel summary
  const secondaryResultSeat: LudoSeat =
    activeState.active_seats.find((s) => s !== 0) ?? 2;
  const secondaryInfo = seatProfiles.get(secondaryResultSeat);
  const secondaryHomeCount = (activeState.tokens[String(secondaryResultSeat)] ?? []).filter(
    (p) => p === 56
  ).length;
  const seat0HomeCount = (activeState.tokens['0'] ?? []).filter((p) => p === 56).length;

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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 via-emerald-500 to-amber-500 text-white shadow-sm">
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
          extraConfigUi={
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t('ludo.practiceCountLabel')}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {([2, 3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPracticePlayersCount(cnt)}
                    className={cn(
                      'rounded-xl border py-2 text-xs font-bold transition-colors',
                      practicePlayersCount === cnt
                        ? 'border-purple-600 bg-purple-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
                    )}
                  >
                    {t('ludo.playersOption', { count: cnt })}
                  </button>
                ))}
              </div>
            </div>
          }
          onSessionJoined={(joined) => {
            setSession(joined);
            setMode('multiplayer');
          }}
          onStartPractice={() => startPractice(practicePlayersCount)}
        />
      )}

      {mode !== 'lobby' && (
        <div className="space-y-6">
          {/* MULTIPLAYER WAITING / MULTI-INVITE STAGING ROOM (UP TO 4 PLAYERS) */}
          {mode === 'multiplayer' && session?.status === 'waiting' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="uni-card space-y-5 p-5 sm:p-6 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-2 text-sm font-extrabold text-purple-700 dark:text-violet-300">
                      <Users className="h-4 w-4" />
                      <span>
                        {t('ludo.roomSeatsTitle', { count: joinedMembers.length })}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {t('lobby.roomCodeLabel')}:{' '}
                      <span className="font-mono text-sm font-extrabold tracking-widest text-slate-900 dark:text-white">
                        {session.room_code}
                      </span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      className="uni-btn-secondary px-3 py-1.5 text-xs"
                    >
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
                      className="uni-btn-secondary px-3 py-1.5 text-xs text-rose-600 dark:text-rose-300"
                    >
                      {t('lobby.cancelRoom')}
                    </button>
                  </div>
                </div>

                {/* 4 Color Seats Status */}
                <div className="grid grid-cols-2 gap-2.5">
                  {([0, 1, 2, 3] as LudoSeat[]).map((seat) => {
                    const seatOrder =
                      joinedMembers.length >= 4
                        ? [0, 1, 2, 3]
                        : joinedMembers.length === 3
                          ? [0, 1, 2]
                          : [0, 2];
                    const slotIdx = seatOrder.indexOf(seat);
                    const member = slotIdx >= 0 ? joinedMembers[slotIdx] : undefined;
                    const st = SEAT_STYLES[seat];

                    return (
                      <div
                        key={seat}
                        className="uni-surface flex items-center gap-2.5 p-3"
                      >
                        <span
                          className={cn(
                            'h-4 w-4 shrink-0 rounded-full ring-2 ring-white/80',
                            st.bgSolid
                          )}
                        />
                        {member ? (
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                {member.full_name}
                              </p>
                              <RoleBadge role={member.role} />
                            </div>
                            <p className="truncate text-[10px] text-slate-500">
                              @{member.username}
                            </p>
                          </div>
                        ) : (
                          <p className="text-[11px] font-medium text-slate-400">
                            {t('ludo.seatOpenOrClosed')}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {joinedMembers.length >= 2 ? (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleStartMultiplayerMatch()}
                    className="uni-btn-primary w-full py-3 text-sm"
                  >
                    {busyAction ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    <span>
                      {t('ludo.startMatchNow', { count: joinedMembers.length })}
                    </span>
                  </button>
                ) : (
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-purple-200 bg-purple-50/70 px-4 py-3 text-xs font-semibold text-purple-700 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{t('ludo.waitingMinPlayers')}</span>
                  </div>
                )}
              </div>

              {/* Invite More Players (Up to 4 — visible to ALL joined players!) */}
              <div className="uni-card space-y-4 p-5 sm:p-6 lg:col-span-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-purple-600 dark:text-violet-400" />
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {t('ludo.inviteMoreTitle')}
                    </h2>
                  </div>
                  <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
                    {joinedMembers.length} / 4
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {t('ludo.inviteMoreSubtitle')}
                </p>

                {inviteSuccessMsg && (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
                    {inviteSuccessMsg}
                  </div>
                )}

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={roomStudentQuery}
                    onChange={(e) => setRoomStudentQuery(e.target.value)}
                    placeholder={t('friends.searchPlaceholder')}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs font-medium text-slate-900 dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                  />
                </div>

                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {filteredRoomStudents.map((student) => (
                    <div
                      key={student.id}
                      className="uni-surface flex items-center justify-between gap-2 p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar
                          name={student.full_name}
                          avatarUrl={student.avatar_url}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                              {student.full_name}
                            </p>
                            <RoleBadge role={student.role} />
                          </div>
                          <p className="truncate text-[10px] text-slate-500">
                            @{student.username}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={invitingStudentId === student.id || joinedMembers.length >= 4}
                        onClick={() => void handleInviteIntoRoom(student)}
                        className="uni-btn-primary shrink-0 px-3 py-1.5 text-xs"
                      >
                        {invitingStudentId === student.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>{t('lobby.inviteToPlay')}</span>
                      </button>
                    </div>
                  ))}
                </div>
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

          {/* Active Players Header Strip (2, 3, or 4 Players — active player bounces!) */}
          {(mode === 'practice' ||
            (session && session.status !== 'waiting' && session.status !== 'abandoned')) && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {activeState.active_seats.map((seat) => {
                const info = seatProfiles.get(seat);
                const st = SEAT_STYLES[seat];
                const isTurn = activeTurnSeat === seat;
                const homeCnt = (activeState.tokens[String(seat)] ?? []).filter(
                  (p) => p === 56
                ).length;

                return (
                  <div
                    key={seat}
                    className={cn(
                      'uni-card flex items-center gap-2.5 p-3 transition-transform',
                      isTurn && cn('ring-2', st.ring, 'animate-pulse')
                    )}
                  >
                    <div className={cn('relative shrink-0', isTurn && 'animate-bounce')}>
                      <UserAvatar
                        name={info?.name ?? 'Player'}
                        avatarUrl={info?.avatarUrl}
                        size="sm"
                      />
                      <span
                        className={cn(
                          'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-navy-900',
                          st.bgSolid
                        )}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <p className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
                          {info?.isBot ? (
                            <span className="inline-flex items-center gap-1">
                              <Bot className="h-3 w-3" />
                              {info.name}
                            </span>
                          ) : (
                            (info?.name ?? 'Player')
                          )}
                        </p>
                      </div>
                      <p className={cn('text-[11px] font-bold', st.text)}>
                        {t('ludo.homeCount', { count: homeCnt })}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Classic Ludo King Style Board + Controls */}
          {(mode === 'practice' ||
            session?.status === 'active' ||
            session?.status === 'completed') && (
            <div className="grid items-start gap-6 lg:grid-cols-12">
              <div className="flex flex-col items-center gap-3 lg:col-span-7">
                <TurnWaitBanner message={waitNotice} />

                <div className="relative w-full max-w-[540px] overflow-hidden rounded-2xl border-4 border-slate-700 bg-white shadow-glow dark:border-navy-700">
                  <div className="grid grid-cols-[repeat(15,minmax(0,1fr))]">
                    {Array.from({ length: 15 }).map((_, dr) =>
                      Array.from({ length: 15 }).map((__, dc) => {
                        const { r, c } = displayToLogicalCoord(dr, dc, mySeat);
                        const key = `${r}-${c}`;
                        const trackIdx = trackCoordSet.get(key);
                        const isSafe = trackIdx !== undefined && SAFE_TRACK_INDICES.has(trackIdx);

                        const cornerSeat = getCornerSeat(r, c);
                        const isInnerWhite = cornerSeat !== null && isCornerWhiteInner(r, c);
                        const isCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;

                        // Home column & Start squares per color
                        let laneSeat: LudoSeat | null = null;
                        let isStartCell = false;
                        let isArrowCell = false;
                        for (const s of [0, 1, 2, 3] as LudoSeat[]) {
                          const meta = LUDO_SEATS[s];
                          if (meta.startCoord.r === r && meta.startCoord.c === c) {
                            laneSeat = s;
                            isStartCell = true;
                          } else if (meta.homeCol.some((pt) => pt.r === r && pt.c === c)) {
                            laneSeat = s;
                          } else if (meta.arrowCoord.r === r && meta.arrowCoord.c === c) {
                            isArrowCell = true;
                          }
                        }

                        // Yard circle holder coordinates
                        let yardSpotSeat: LudoSeat | null = null;
                        for (const s of [0, 1, 2, 3] as LudoSeat[]) {
                          if (LUDO_SEATS[s].yardSpots.some((pt) => pt.r === r && pt.c === c)) {
                            yardSpotSeat = s;
                            break;
                          }
                        }

                        const cellTokens = tokensByLogicalCell.get(key) ?? [];
                        const clickableMyToken = cellTokens.find(
                          (tk) => tk.seat === mySeat && legalTokenIndices.includes(tk.index)
                        );

                        // Arrow direction in DISPLAY space based on (dr, dc)
                        const renderArrow = () => {
                          if (!isArrowCell) return null;
                          if (dr === 14 && dc === 7) return <ArrowUp className="h-3.5 w-3.5 text-sky-600" />;
                          if (dr === 7 && dc === 0) return <ArrowRight className="h-3.5 w-3.5 text-red-600" />;
                          if (dr === 0 && dc === 7) return <ArrowDown className="h-3.5 w-3.5 text-emerald-600" />;
                          if (dr === 7 && dc === 14) return <ArrowLeft className="h-3.5 w-3.5 text-amber-600" />;
                          return null;
                        };

                        return (
                          <button
                            key={`${dr}-${dc}`}
                            type="button"
                            disabled={!clickableMyToken}
                            onClick={() => {
                              if (clickableMyToken) void handleMoveToken(clickableMyToken.index);
                            }}
                            className={cn(
                              'relative flex aspect-square items-center justify-center border-[0.5px] border-slate-300/80',
                              cornerSeat !== null && !isInnerWhite && cn('border-transparent', SEAT_STYLES[cornerSeat].bgSolid),
                              isInnerWhite && 'border-transparent bg-white',
                              laneSeat !== null && SEAT_STYLES[laneSeat].bgSolid,
                              !cornerSeat && cornerSeat !== 0 && laneSeat === null && !isCenter && 'bg-white',
                              isCenter && 'border-transparent bg-transparent',
                              clickableMyToken && 'z-20 cursor-pointer ring-2 ring-amber-400'
                            )}
                          >
                            {/* Empty colored yard circle holder */}
                            {yardSpotSeat !== null && (
                              <span
                                className={cn(
                                  'h-[76%] w-[76%] rounded-full shadow-inner',
                                  SEAT_STYLES[yardSpotSeat].bgSolid,
                                  !activeState.active_seats.includes(yardSpotSeat) && 'opacity-80'
                                )}
                              />
                            )}

                            {renderArrow()}

                            {/* Safe Star marker */}
                            {isSafe && cellTokens.length === 0 && (
                              <Star
                                className={cn(
                                  'h-3 w-3 sm:h-3.5 sm:w-3.5',
                                  isStartCell ? 'fill-white text-white' : 'fill-slate-300 text-slate-400'
                                )}
                              />
                            )}

                            {/* Active pawn pieces (no numbers — bounce when it is that player's turn!) */}
                            {cellTokens.length > 0 && !isCenter && (
                              <div className="absolute inset-0 flex items-center justify-center">
                                {cellTokens.length === 1 ? (
                                  <LudoPawn
                                    seat={cellTokens[0].seat}
                                    bouncing={activeTurnSeat === cellTokens[0].seat}
                                    highlight={
                                      cellTokens[0].seat === mySeat &&
                                      legalTokenIndices.includes(cellTokens[0].index)
                                    }
                                  />
                                ) : (
                                  <div className="flex flex-wrap items-center justify-center -space-x-1">
                                    {cellTokens.slice(0, 3).map((tk) => (
                                      <LudoPawn
                                        key={`${tk.seat}-${tk.index}`}
                                        seat={tk.seat}
                                        small
                                        bouncing={activeTurnSeat === tk.seat}
                                        highlight={
                                          tk.seat === mySeat &&
                                          legalTokenIndices.includes(tk.index)
                                        }
                                      />
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Center 3x3 4-Triangle Finish Goal Overlay */}
                  <div className="pointer-events-none absolute left-[40%] top-[40%] h-[20%] w-[20%]">
                    <svg viewBox="0 0 100 100" className="h-full w-full">
                      <polygon points="0,0 100,0 50,50" fill={centerTriangleColors.top} />
                      <polygon points="100,0 100,100 50,50" fill={centerTriangleColors.right} />
                      <polygon points="0,100 100,100 50,50" fill={centerTriangleColors.bottom} />
                      <polygon points="0,0 0,100 50,50" fill={centerTriangleColors.left} />
                      <line x1="0" y1="0" x2="100" y2="100" stroke="#ffffff" strokeWidth="2" />
                      <line x1="100" y1="0" x2="0" y2="100" stroke="#ffffff" strokeWidth="2" />
                    </svg>
                  </div>
                </div>
              </div>

              {/* Right Column: Turn Dice Box (bounces when your turn) + Token Tap Helpers */}
              <div className="space-y-4 lg:col-span-5">
                <div
                  className={cn(
                    'uni-card space-y-4 p-5 transition-all',
                    canHumanAct && cn('ring-2', SEAT_STYLES[mySeat].ring)
                  )}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className={cn(canHumanAct && activeState.phase === 'roll' && 'animate-bounce')}>
                      <DiceFace value={activeState.dice} rolling={busyAction} />
                    </div>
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

                  {/* Quick-tap movable pawn buttons (great on small mobile screens) */}
                  {activeState.phase === 'move' && canHumanAct && (
                    <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-navy-700">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t('ludo.tapPieceToMove')}
                      </p>
                      <div className="grid grid-cols-4 gap-2">
                        {myTokens.map((pos, idx) => {
                          const isLegal = legalTokenIndices.includes(idx);
                          return (
                            <button
                              key={idx}
                              type="button"
                              disabled={!isLegal || busyAction}
                              onClick={() => void handleMoveToken(idx)}
                              className={cn(
                                'flex flex-col items-center justify-center gap-1 rounded-xl border p-2 transition-all',
                                isLegal
                                  ? 'border-amber-400 bg-amber-50 shadow-sm hover:-translate-y-0.5 dark:bg-amber-500/15'
                                  : 'border-slate-200 bg-slate-50 opacity-45 dark:border-navy-700 dark:bg-navy-800'
                              )}
                            >
                              <LudoPawn seat={mySeat} small bouncing={isLegal} highlight={isLegal} />
                              <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                {pos === -1
                                  ? t('ludo.tokenInYard')
                                  : pos === 56
                                    ? t('ludo.tokenHome')
                                    : `${pos + 1}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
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

          {mode === 'practice' && practiceWinnerSeat !== null && (
            <MatchResultPanel
              player1={{
                id: user?.id ?? 'human',
                fullName: humanName,
                username: profile?.username,
                avatarUrl: profile?.avatar_url,
                statLabel: t('ludo.tokensHomeLabel'),
                statValue: `${myHomeCount} / 4`,
              }}
              player2={{
                id: secondaryInfo?.id ?? 'bot',
                fullName: secondaryInfo?.name ?? t('lobby.botName'),
                statLabel: t('ludo.tokensHomeLabel'),
                statValue: `${secondaryHomeCount} / 4`,
              }}
              winnerId={
                practiceWinnerSeat === 0
                  ? (user?.id ?? 'human')
                  : (seatProfiles.get(practiceWinnerSeat)?.id ?? 'bot')
              }
              isDraw={false}
              matchDateIso={new Date().toISOString()}
              durationSeconds={
                practiceEndTime ? Math.round((practiceEndTime - practiceStartTime) / 1000) : 0
              }
              detailsSummary={`${t('ludo.capturesLabel')}: ${activeState.captures['0'] ?? 0}`}
              onPlayAgain={() => startPractice(practicePlayersCount)}
              onRematch={() => startPractice(practicePlayersCount)}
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
                  statValue: `${seat0HomeCount} / 4`,
                }}
                player2={{
                  id:
                    session.winner_id && session.winner_id !== session.player1.id
                      ? session.winner_id
                      : session.player2.id,
                  fullName:
                    session.winner_id && session.winner_id !== session.player1.id
                      ? (joinedMembers.find((m) => m.id === session.winner_id)?.full_name ??
                        session.player2.full_name)
                      : session.player2.full_name,
                  username:
                    session.winner_id && session.winner_id !== session.player1.id
                      ? (joinedMembers.find((m) => m.id === session.winner_id)?.username ??
                        session.player2.username)
                      : session.player2.username,
                  avatarUrl:
                    session.winner_id && session.winner_id !== session.player1.id
                      ? (joinedMembers.find((m) => m.id === session.winner_id)?.avatar_url ??
                        session.player2.avatar_url)
                      : session.player2.avatar_url,
                  statLabel: t('ludo.tokensHomeLabel'),
                  statValue: `${secondaryHomeCount} / 4`,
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
                detailsSummary={`${t('ludo.playersCountLabel')}: ${joinedMembers.length}`}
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
