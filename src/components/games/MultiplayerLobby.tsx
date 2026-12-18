import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowRight,
  Bot,
  Coffee,
  Gamepad2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shuffle,
  Users,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import {
  cancelRandomMatchmaking,
  inviteFriendToGame,
  joinRandomMatchmaking,
  searchUsersByUsername,
  subscribeToMatchmakingQueue,
} from '@/services/chatService';
import {
  createMultiplayerSession,
  fetchMyActiveSessions,
  fetchOpenRooms,
  fetchSessionById,
  forfeitMatch,
  joinMultiplayerSession,
} from '@/services/gameService';
import { isSupabaseConfigured } from '@/services/supabase';
import type { GameSession, GameSlug, UserProfile } from '@/types';

interface MultiplayerLobbyProps {
  gameSlug: GameSlug;
  config?: Record<string, unknown>;
  extraConfigUi?: ReactNode;
  onSessionJoined: (session: GameSession) => void;
  onStartPractice: () => void;
}

export function MultiplayerLobby({
  gameSlug,
  config = {},
  extraConfigUi,
  onSessionJoined,
  onStartPractice,
}: MultiplayerLobbyProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [activeMatches, setActiveMatches] = useState<GameSession[]>([]);
  const [openRooms, setOpenRooms] = useState<GameSession[]>([]);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [studentQuery, setStudentQuery] = useState('');
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [loadingLobby, setLoadingLobby] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchingQueueId, setSearchingQueueId] = useState<string | null>(null);
  const [friendlyTreat, setFriendlyTreat] = useState<string>('fun');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLobbyData = useCallback(async () => {
    if (!isSupabaseConfigured || !user) return;
    setLoadingLobby(true);
    try {
      const [activeList, rooms, studentList] = await Promise.all([
        fetchMyActiveSessions(user.id, gameSlug),
        fetchOpenRooms(gameSlug),
        searchUsersByUsername('', user.id),
      ]);
      setActiveMatches(activeList);
      setOpenRooms(rooms);
      setStudents(studentList);
    } finally {
      setLoadingLobby(false);
    }
  }, [gameSlug, user]);

  useEffect(() => {
    void loadLobbyData();
  }, [loadLobbyData]);

  useEffect(() => {
    if (!searchingQueueId) return;
    return subscribeToMatchmakingQueue(searchingQueueId, (sessionId) => {
      setSearchingQueueId(null);
      void fetchSessionById(sessionId).then((sess) => {
        if (sess) onSessionJoined(sess);
      });
    });
  }, [onSessionJoined, searchingQueueId]);

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase().replace(/^@/, '');
    if (!q) return students;
    return students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.university.toLowerCase().includes(q)
    );
  }, [studentQuery, students]);

  const handleInviteStudent = async (studentId: string) => {
    setErrorMsg(null);
    setInvitingId(studentId);
    try {
      const sess = await inviteFriendToGame(studentId, gameSlug);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      onSessionJoined(sess);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setInvitingId(null);
    }
  };

  const handleCreate = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const session = await createMultiplayerSession(gameSlug, {
        ...config,
        friendlyTreat,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      onSessionJoined(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusy(false);
    }
  };

  const handleRandomMatchmaking = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await joinRandomMatchmaking(gameSlug);
      if (res.status === 'matched' && res.session_id) {
        const sess = await fetchSessionById(res.session_id);
        if (sess) onSessionJoined(sess);
      } else {
        setSearchingQueueId(res.queue_id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusy(false);
    }
  };

  const handleCancelMatchmaking = async () => {
    await cancelRandomMatchmaking(gameSlug);
    setSearchingQueueId(null);
  };

  const handleJoinCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomCodeInput.trim()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const session = await joinMultiplayerSession(roomCodeInput);
      onSessionJoined(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Registered Students Invite (Primary Simple Flow) */}
      <div className="uni-card space-y-4 p-5 sm:p-6 lg:col-span-7">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-purple-600 dark:text-violet-400" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white sm:text-lg">
              {t('lobby.registeredStudentsTitle')}
            </h2>
          </div>
          {user && isSupabaseConfigured && (
            <button
              type="button"
              onClick={() => void loadLobbyData()}
              className="uni-btn-secondary px-3 py-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingLobby ? 'animate-spin' : ''}`} />
              <span>{t('lobby.refresh')}</span>
            </button>
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300">
          {t('lobby.registeredStudentsSubtitle')}
        </p>

        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        {user && isSupabaseConfigured ? (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder={t('friends.searchPlaceholder')}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-xs font-medium text-slate-900 dark:border-navy-700 dark:bg-navy-800 dark:text-white"
              />
            </div>

            {loadingLobby && students.length === 0 ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                <span>{t('lobby.loadingStudents')}</span>
              </div>
            ) : filteredStudents.length === 0 ? (
              <p className="uni-surface p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {t('friends.noResults')}
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {filteredStudents.map((student) => (
                  <div
                    key={student.id}
                    className="uni-surface flex items-center justify-between gap-3 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        name={student.full_name}
                        avatarUrl={student.avatar_url}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {student.full_name}
                          </p>
                          <RoleBadge role={student.role} />
                        </div>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          @{student.username} · {student.department}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={invitingId !== null || busy}
                      onClick={() => void handleInviteStudent(student.id)}
                      className="uni-btn-primary shrink-0 px-3.5 py-2 text-xs"
                    >
                      {invitingId === student.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      <span>{t('lobby.inviteToPlay')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            {t('lobby.signInForMultiplayer')}
          </p>
        )}

        {/* Solo Practice always easy to tap */}
        <div className="border-t border-slate-200 pt-3 dark:border-navy-700">
          <button
            type="button"
            onClick={onStartPractice}
            className="uni-btn-secondary w-full justify-center py-2.5 text-xs"
          >
            <Bot className="h-4 w-4 text-purple-600 dark:text-violet-400" />
            <span>{t('lobby.playPractice')}</span>
          </button>
        </div>
      </div>

      {/* Right: Active Matches + Open Rooms + Quick Match / Room Code */}
      <div className="space-y-5 lg:col-span-5">
        {user && isSupabaseConfigured && activeMatches.length > 0 && (
          <div className="uni-card space-y-3 border-emerald-300/80 p-5 dark:border-emerald-500/30 sm:p-6">
            <div className="flex items-center gap-2">
              <Gamepad2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {t('lobby.activeMatchesTitle')}
              </h2>
            </div>

            <div className="space-y-2">
              {activeMatches.map((match) => {
                const opponent =
                  match.player1_id === user.id ? match.player2 : match.player1;
                const opponentName = opponent?.full_name ?? t('lobby.opponentFallback');
                const waitingMyMove =
                  !match.current_turn_user_id || match.current_turn_user_id === user.id;

                return (
                  <div
                    key={match.id}
                    className="uni-surface flex items-center justify-between gap-2 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar
                        name={opponentName}
                        avatarUrl={opponent?.avatar_url}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          vs {opponentName}
                        </p>
                        <p className="truncate text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                          {waitingMyMove
                            ? t('lobby.waitingYourMove', { name: opponentName })
                            : t('lobby.waitingTheirMove', { name: opponentName })}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSessionJoined(match)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <span>{t('lobby.returnToGame')}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void forfeitMatch(match.id).then(() => loadLobbyData())
                        }
                        aria-label={t('lobby.cancelMatchBtn')}
                        className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-navy-700 dark:text-slate-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {user && isSupabaseConfigured && (
          <div className="uni-card space-y-4 p-5 sm:p-6">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {t('lobby.openRooms')}
            </h2>

            {openRooms.length === 0 ? (
              <p className="uni-surface p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {t('lobby.noOpenRooms')}
              </p>
            ) : (
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {openRooms.map((room) => (
                  <div
                    key={room.id}
                    className="uni-surface flex items-center justify-between gap-3 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar
                        name={room.player1?.full_name ?? 'Player'}
                        avatarUrl={room.player1?.avatar_url}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {room.player1?.full_name ?? 'Member'}
                        </p>
                        <p className="text-[11px] font-mono font-semibold text-purple-600 dark:text-violet-400">
                          #{room.room_code}
                          {gameSlug === 'ludo' &&
                            ` · ${[room.player1_id, room.player2_id, room.player3_id, room.player4_id].filter(Boolean).length}/4`}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void joinMultiplayerSession(room.room_code)
                            .then(onSessionJoined)
                            .catch((err) =>
                              setErrorMsg(
                                err instanceof Error ? err.message : t('auth.errors.unknown')
                              )
                            )
                        }
                        className="uni-btn-primary px-3 py-1.5 text-xs"
                      >
                        {[
                          room.player1_id,
                          room.player2_id,
                          room.player3_id,
                          room.player4_id,
                        ].includes(user?.id ?? '')
                          ? t('lobby.rejoin')
                          : t('lobby.join')}
                      </button>
                      {room.player1_id === user?.id && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void forfeitMatch(room.id).then(() => loadLobbyData())
                          }
                          aria-label={t('lobby.cancelRoom')}
                          className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-navy-700 dark:text-slate-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {user && isSupabaseConfigured && (
          <div className="uni-card space-y-4 p-5 sm:p-6">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              {t('lobby.multiplayerTitle')}
            </h3>

            {extraConfigUi}

            {searchingQueueId ? (
              <div className="flex items-center justify-between rounded-xl border border-purple-300 bg-purple-50/80 px-3.5 py-2.5 text-xs font-bold text-purple-800 dark:border-violet-500/40 dark:bg-violet-500/10 dark:text-violet-200">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t('matchmaking.searching')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleCancelMatchmaking()}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-white hover:bg-rose-700"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{t('matchmaking.cancelSearch')}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRandomMatchmaking()}
                  className="uni-btn-primary py-2 text-xs"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>{t('matchmaking.findOpponent')}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreate}
                  className="uni-btn-secondary py-2 text-xs"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>{t('lobby.createRoom')}</span>
                </button>
              </div>
            )}

            <form onSubmit={handleJoinCode} className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                placeholder={t('lobby.codePlaceholder')}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold uppercase tracking-widest dark:border-navy-700 dark:bg-navy-800 dark:text-white"
              />
              <button
                type="submit"
                disabled={busy || roomCodeInput.trim().length < 4}
                className="uni-btn-secondary px-3 py-2 text-xs"
              >
                {t('lobby.joinByCode')}
              </button>
            </form>

            <div className="flex items-center gap-2 rounded-xl border border-amber-200/70 bg-amber-50/60 px-3 py-2 dark:border-amber-500/25 dark:bg-amber-500/10">
              <Coffee className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <select
                aria-label={t('games.lobbyTreatLabel')}
                value={friendlyTreat}
                onChange={(e) => setFriendlyTreat(e.target.value)}
                className="w-full bg-transparent text-xs font-semibold text-slate-800 outline-none dark:text-white"
              >
                <option value="fun">{t('games.treatJustFun')}</option>
                <option value="coffee">{t('social.invites.categories.coffee')}</option>
                <option value="tea">{t('social.invites.categories.tea')}</option>
                <option value="snacks">{t('social.invites.categories.snacks')}</option>
                <option value="food">{t('social.invites.categories.food')}</option>
                <option value="juice">{t('social.invites.categories.juice')}</option>
              </select>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
