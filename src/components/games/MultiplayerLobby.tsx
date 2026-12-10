import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Bot, Coffee, Loader2, Plus, RefreshCw, Send, Shuffle, Users, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import {
  cancelRandomMatchmaking,
  fetchFriendshipsAndBlocks,
  inviteFriendToGame,
  joinRandomMatchmaking,
  subscribeToMatchmakingQueue,
} from '@/services/chatService';
import {
  createMultiplayerSession,
  fetchOpenRooms,
  fetchSessionById,
  joinMultiplayerSession,
} from '@/services/gameService';
import { isSupabaseConfigured } from '@/services/supabase';
import type { FriendshipItem, GameSession, GameSlug } from '@/types';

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
  const [openRooms, setOpenRooms] = useState<GameSession[]>([]);
  const [friends, setFriends] = useState<FriendshipItem[]>([]);
  const [selectedFriendId, setSelectedFriendId] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchingQueueId, setSearchingQueueId] = useState<string | null>(null);
  const [friendlyTreat, setFriendlyTreat] = useState<string>('fun');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRoomsAndFriends = async () => {
    if (!isSupabaseConfigured || !user) return;
    setLoadingRooms(true);
    try {
      const [rooms, fsData] = await Promise.all([
        fetchOpenRooms(gameSlug),
        fetchFriendshipsAndBlocks(user.id),
      ]);
      setOpenRooms(rooms);
      setFriends(fsData.friends);
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    void loadRoomsAndFriends();
  }, [gameSlug, user?.id]);

  useEffect(() => {
    if (!searchingQueueId) return;
    return subscribeToMatchmakingQueue(searchingQueueId, (sessionId) => {
      setSearchingQueueId(null);
      void fetchSessionById(sessionId).then((sess) => {
        if (sess) onSessionJoined(sess);
      });
    });
  }, [onSessionJoined, searchingQueueId]);

  const handleCreate = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const session = await createMultiplayerSession(gameSlug, {
        ...config,
        friendlyTreat,
      });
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

  const handleInviteFriend = async () => {
    if (!selectedFriendId) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const sess = await inviteFriendToGame(selectedFriendId, gameSlug);
      onSessionJoined(sess);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusy(false);
    }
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
      {/* Left: Create / Random Matchmaking / Invite Friend / Join / Practice */}
      <div className="uni-card space-y-5 p-6 lg:col-span-6">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-purple-600 dark:text-violet-400" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {t('lobby.multiplayerTitle')}
          </h2>
        </div>

        {extraConfigUi}

        <div className="space-y-1.5 rounded-xl border border-amber-200/70 bg-amber-50/60 p-3 dark:border-amber-500/25 dark:bg-amber-500/10">
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200">
            <Coffee className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>{t('games.lobbyTreatLabel')}</span>
          </label>
          <select
            value={friendlyTreat}
            onChange={(e) => setFriendlyTreat(e.target.value)}
            className="w-full rounded-lg border border-amber-300/80 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:border-navy-700 dark:bg-navy-800 dark:text-white"
          >
            <option value="fun">{t('games.treatJustFun')}</option>
            <option value="coffee">{t('social.invites.categories.coffee')}</option>
            <option value="tea">{t('social.invites.categories.tea')}</option>
            <option value="snacks">{t('social.invites.categories.snacks')}</option>
            <option value="food">{t('social.invites.categories.food')}</option>
            <option value="juice">{t('social.invites.categories.juice')}</option>
          </select>
          <p className="text-[11px] leading-snug text-amber-800/90 dark:text-amber-200/80">
            {t('games.cardScenario')}
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        {user && isSupabaseConfigured ? (
          <div className="space-y-4">
            {/* Random Matchmaking */}
            {searchingQueueId ? (
              <div className="flex items-center justify-between rounded-xl border border-purple-300 bg-purple-50/80 px-4 py-3 text-xs font-bold text-purple-800 dark:border-violet-500/40 dark:bg-violet-500/10 dark:text-violet-200">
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
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRandomMatchmaking()}
                  className="uni-btn-primary py-2.5 text-xs"
                >
                  <Shuffle className="h-4 w-4" />
                  <span>{t('matchmaking.findOpponent')}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreate}
                  className="uni-btn-secondary py-2.5 text-xs"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  <span>{t('lobby.createRoom')}</span>
                </button>
              </div>
            )}

            {/* Invite a Friend */}
            {friends.length > 0 && (
              <div className="flex gap-2">
                <select
                  value={selectedFriendId}
                  onChange={(e) => setSelectedFriendId(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                >
                  <option value="">{t('matchmaking.inviteFriend')}...</option>
                  {friends.map((f) => (
                    <option key={f.id} value={f.other_user?.id ?? ''}>
                      {f.other_user?.full_name} (@{f.other_user?.username})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !selectedFriendId}
                  onClick={() => void handleInviteFriend()}
                  className="uni-btn-secondary px-3 py-2 text-xs"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t('matchmaking.inviteFriend')}</span>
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
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold uppercase tracking-widest dark:border-navy-700 dark:bg-navy-800 dark:text-white"
              />
              <button
                type="submit"
                disabled={busy || roomCodeInput.trim().length < 4}
                className="uni-btn-secondary"
              >
                {t('lobby.joinByCode')}
              </button>
            </form>
          </div>
        ) : (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            {t('lobby.signInForMultiplayer')}
          </p>
        )}

        <div className="border-t border-slate-200 pt-4 dark:border-navy-700">
          <button
            type="button"
            onClick={onStartPractice}
            className="uni-btn-secondary w-full justify-center py-2.5"
          >
            <Bot className="h-4 w-4 text-purple-600 dark:text-violet-400" />
            <span>{t('lobby.playPractice')}</span>
          </button>
        </div>
      </div>

      {/* Right: Open Rooms */}
      <div className="uni-card space-y-4 p-6 lg:col-span-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {t('lobby.openRooms')}
          </h2>
          <button
            type="button"
            onClick={() => void loadRoomsAndFriends()}
            className="uni-btn-secondary px-3 py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
            <span>{t('lobby.refresh')}</span>
          </button>
        </div>

        {openRooms.length === 0 ? (
          <p className="uni-surface p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {t('lobby.noOpenRooms')}
          </p>
        ) : (
          <div className="space-y-2.5">
            {openRooms.map((room) => (
              <div
                key={room.id}
                className="uni-surface flex items-center justify-between gap-3 p-3.5"
              >
                <div className="flex items-center gap-3">
                  <UserAvatar
                    name={room.player1?.full_name ?? 'Player'}
                    avatarUrl={room.player1?.avatar_url}
                    size="sm"
                  />
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {room.player1?.full_name ?? 'Member'}
                    </p>
                    <p className="text-[11px] font-mono font-semibold text-purple-600 dark:text-violet-400">
                      #{room.room_code}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void joinMultiplayerSession(room.room_code)
                      .then(onSessionJoined)
                      .catch((err) =>
                        setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'))
                      )
                  }
                  className="uni-btn-primary px-3.5 py-1.5 text-xs"
                >
                  {room.player1_id === user?.id ? t('lobby.rejoin') : t('lobby.join')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
