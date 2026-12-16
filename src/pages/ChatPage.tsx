import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Ban,
  Check,
  Flag,
  Gamepad2,
  ImagePlus,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { GAME_CATALOG } from '@/games/catalog';
import { useAuth } from '@/hooks/useAuth';
import { submitReport } from '@/services/adminService';
import {
  blockUser,
  deleteOwnMessage,
  fetchConversationMessages,
  fetchConversationsForUser,
  fetchFriendshipsAndBlocks,
  getOrCreateDmConversation,
  inviteFriendToGame,
  markConversationRead,
  removeFriendship,
  respondToFriendRequest,
  searchUsersByUsername,
  sendChatMessage,
  sendFriendRequest,
  subscribeToChatRoom,
  unblockUser,
} from '@/services/chatService';
import type {
  ChatConversationSummary,
  ChatMessage,
  FriendshipItem,
  GameSlug,
  UserProfile,
} from '@/types';
import { cn } from '@/utils/cn';

const QUICK_EMOJIS = ['😊', '😂', '🔥', '🎮', '👏', '👍', '🎉', '☕'];

export function ChatPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'chat' | 'friends'>('chat');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [discoveredPlayers, setDiscoveredPlayers] = useState<UserProfile[]>([]);
  const [friends, setFriends] = useState<FriendshipItem[]>([]);
  const [incoming, setIncoming] = useState<FriendshipItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendshipItem[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);

  const [conversations, setConversations] = useState<ChatConversationSummary[]>([]);
  const [activeConv, setActiveConv] = useState<ChatConversationSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [msgText, setMsgText] = useState('');
  const [msgImage, setMsgImage] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [inviteGameSlug, setInviteGameSlug] = useState<GameSlug>('tic-tac-toe');
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const sendTypingRef = useRef<(() => void) | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadAll = useCallback(async () => {
    if (!user) return;
    const [fs, convs, players] = await Promise.all([
      fetchFriendshipsAndBlocks(user.id),
      fetchConversationsForUser(user.id),
      searchUsersByUsername('', user.id),
    ]);
    setFriends(fs.friends);
    setIncoming(fs.incomingRequests);
    setOutgoing(fs.outgoingRequests);
    setBlockedIds(fs.blockedIds);
    setConversations(convs);
    setDiscoveredPlayers(players);
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!user || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void searchUsersByUsername(searchQuery, user.id).then(setSearchResults);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery, user]);

  useEffect(() => {
    if (!activeConv || !user) return;
    void fetchConversationMessages(activeConv.conversation_id).then((msgs) => {
      setMessages(msgs);
      void markConversationRead(activeConv.conversation_id, user.id);
    });

    const room = subscribeToChatRoom(activeConv.conversation_id, user.id, {
      onMessage: (msg) => {
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === msg.id);
          if (idx !== -1) {
            const copy = [...prev];
            copy[idx] = msg;
            return copy;
          }
          return [...prev, msg];
        });
        void markConversationRead(activeConv.conversation_id, user.id);
      },
      onTyping: () => {
        setPeerTyping(true);
        if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = window.setTimeout(() => setPeerTyping(false), 2000);
      },
    });

    sendTypingRef.current = room.sendTyping;
    return () => {
      room.cleanup();
      sendTypingRef.current = null;
    };
  }, [activeConv, user]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  if (!user) return null;

  const startChatWith = async (targetUser: UserProfile) => {
    setErrorMsg(null);
    try {
      const convId = await getOrCreateDmConversation(targetUser.id);
      const updatedConvs = await fetchConversationsForUser(user.id);
      setConversations(updatedConvs);
      const found = updatedConvs.find((c) => c.conversation_id === convId) ?? {
        conversation_id: convId,
        other_user: targetUser,
        unread_count: 0,
        last_message: null,
      };
      setActiveConv(found);
      setTab('chat');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeConv || sending) return;
    if (!msgText.trim() && !msgImage) return;

    setSending(true);
    setErrorMsg(null);
    try {
      const sent = await sendChatMessage({
        conversationId: activeConv.conversation_id,
        senderId: user.id,
        content: msgText,
        imageFile: msgImage,
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setMsgText('');
      setMsgImage(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      void fetchConversationsForUser(user.id).then(setConversations);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setSending(false);
    }
  };

  const handleInviteFriend = async (friend: UserProfile) => {
    setErrorMsg(null);
    try {
      const sess = await inviteFriendToGame(friend.id, inviteGameSlug);
      setBannerMsg(t('friends.inviteSent', { name: friend.full_name }));
      navigate(`/games/${inviteGameSlug}?session=${sess.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    }
  };

  const handleReport = async (targetUserId: string) => {
    const reason = window.prompt(t('chat.reportPrompt'));
    if (!reason || reason.trim().length < 3) return;
    setErrorMsg(null);
    try {
      await submitReport({
        reporterId: user.id,
        targetUserId,
        targetType: 'message',
        reason,
      });
      setBannerMsg(t('chat.reportSent'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    }
  };

  const isOutgoingPending = (uid: string) => outgoing.some((f) => f.other_user?.id === uid);
  const isFriendOrPending = (uid: string) =>
    friends.some((f) => f.other_user?.id === uid) ||
    incoming.some((f) => f.other_user?.id === uid) ||
    outgoing.some((f) => f.other_user?.id === uid);
  const displayedPlayers = searchQuery.trim() ? searchResults : discoveredPlayers;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 dark:border-navy-700 md:flex-row md:items-end">
        <div className="space-y-1.5">
          <BackButton fallbackTo="/" />
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('chat.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t('chat.subtitle')}</p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold',
              tab === 'chat'
                ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                : 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
            )}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>{t('chat.conversations')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('friends')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold',
              tab === 'friends'
                ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                : 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
            )}
          >
            <Users className="h-3.5 w-3.5" />
            <span>
              {t('friends.title')} ({friends.length})
            </span>
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          {bannerMsg}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* FRIENDS & DISCOVERY TAB */}
      {tab === 'friends' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <section className="uni-card space-y-4 p-5">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t('friends.title')}
              </h2>
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('friends.searchPlaceholder')}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                />
              </label>

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t('friends.discoverAll')}
                </p>
                {displayedPlayers.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('friends.noResults')}</p>
                ) : (
                  displayedPlayers.map((p) => {
                    const isBlocked = blockedIds.includes(p.id);
                    const sentPending = isOutgoingPending(p.id);
                    return (
                      <div
                        key={p.id}
                        className="uni-surface flex flex-wrap items-center justify-between gap-2 p-3"
                      >
                        <Link to={`/players/${p.username}`} className="flex items-center gap-2.5">
                          <UserAvatar name={p.full_name} avatarUrl={p.avatar_url} size="sm" />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-xs font-bold">{p.full_name}</p>
                              <RoleBadge role={p.role} />
                            </div>
                            <p className="text-[11px] text-purple-600 dark:text-violet-400">
                              @{p.username}
                            </p>
                          </div>
                        </Link>
                        <div className="flex flex-wrap gap-1.5">
                          {!isBlocked && !isFriendOrPending(p.id) && (
                            <button
                              type="button"
                              onClick={() =>
                                void sendFriendRequest(user.id, p.id)
                                  .then(loadAll)
                                  .catch((err) =>
                                    setErrorMsg(
                                      err instanceof Error ? err.message : t('auth.errors.unknown')
                                    )
                                  )
                              }
                              className="uni-btn-primary px-3 py-1 text-[11px]"
                            >
                              <UserPlus className="h-3 w-3" />
                              <span>{t('friends.addFriend')}</span>
                            </button>
                          )}
                          {sentPending && (
                            <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-navy-700 dark:text-slate-200">
                              {t('friends.requested')}
                            </span>
                          )}
                          {!isBlocked && (
                            <button
                              type="button"
                              onClick={() => void startChatWith(p)}
                              className="uni-btn-secondary px-3 py-1 text-[11px]"
                            >
                              {t('friends.message')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void (isBlocked
                                ? unblockUser(user.id, p.id)
                                : blockUser(user.id, p.id)
                              )
                                .then(loadAll)
                                .catch((err) =>
                                  setErrorMsg(
                                    err instanceof Error ? err.message : t('auth.errors.unknown')
                                  )
                                )
                            }
                            className="uni-btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            {isBlocked ? t('friends.unblock') : t('friends.block')}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {outgoing.length > 0 && (
              <section className="uni-card space-y-3 p-5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('friends.outgoing')}
                </h2>
                {outgoing.map((req) => (
                  <div
                    key={req.id}
                    className="uni-surface flex items-center justify-between gap-2 p-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <UserAvatar
                        name={req.other_user?.full_name ?? 'User'}
                        avatarUrl={req.other_user?.avatar_url}
                        size="sm"
                      />
                      <div>
                        <p className="text-xs font-bold">{req.other_user?.full_name}</p>
                        <p className="text-[11px] text-slate-500">
                          @{req.other_user?.username}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeFriendship(req.id).then(loadAll)}
                      className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                    >
                      {t('friends.remove')}
                    </button>
                  </div>
                ))}
              </section>
            )}

            {incoming.length > 0 && (
              <section className="uni-card space-y-3 p-5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('friends.incoming')}
                </h2>
                {incoming.map((req) => (
                  <div
                    key={req.id}
                    className="uni-surface flex items-center justify-between gap-2 p-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <UserAvatar
                        name={req.other_user?.full_name ?? 'User'}
                        avatarUrl={req.other_user?.avatar_url}
                        size="sm"
                      />
                      <div>
                        <p className="text-xs font-bold">{req.other_user?.full_name}</p>
                        <p className="text-[11px] text-slate-500">
                          @{req.other_user?.username}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void respondToFriendRequest(req.id, 'accepted').then(loadAll)
                        }
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void respondToFriendRequest(req.id, 'rejected').then(loadAll)
                        }
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}
          </div>

          {/* My Friends */}
          <section className="uni-card space-y-4 p-5 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t('friends.myFriends')}
              </h2>
              <select
                value={inviteGameSlug}
                onChange={(e) => setInviteGameSlug(e.target.value as GameSlug)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-navy-700 dark:bg-navy-800 dark:text-white"
              >
                {GAME_CATALOG.map((g) => (
                  <option key={g.slug} value={g.slug}>
                    {t(g.titleKey)}
                  </option>
                ))}
              </select>
            </div>

            {friends.length === 0 ? (
              <p className="uni-surface p-6 text-center text-xs text-slate-500">
                {t('friends.noFriends')}
              </p>
            ) : (
              <div className="space-y-2.5">
                {friends.map((f) => {
                  const friend = f.other_user;
                  if (!friend) return null;
                  return (
                    <div
                      key={f.id}
                      className="uni-surface flex flex-wrap items-center justify-between gap-2 p-3"
                    >
                      <Link to={`/players/${friend.username}`} className="flex items-center gap-2.5">
                        <UserAvatar
                          name={friend.full_name}
                          avatarUrl={friend.avatar_url}
                          size="sm"
                        />
                        <div>
                          <p className="text-xs font-bold">{friend.full_name}</p>
                          <p className="text-[11px] text-purple-600 dark:text-violet-400">
                            @{friend.username}
                          </p>
                        </div>
                      </Link>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => void startChatWith(friend)}
                          className="uni-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          {t('friends.message')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleInviteFriend(friend)}
                          className="uni-btn-primary px-2.5 py-1 text-[11px]"
                        >
                          <Gamepad2 className="h-3 w-3" />
                          <span>{t('friends.inviteGame')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeFriendship(f.id).then(loadAll)}
                          className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                        >
                          {t('friends.remove')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* REALTIME CHAT TAB */}
      {tab === 'chat' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Conversation List */}
          <aside className="uni-card space-y-3 p-4 lg:col-span-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('chat.conversations')}
            </h2>
            {conversations.length === 0 ? (
              <div className="space-y-3">
                <p className="uni-surface p-4 text-center text-xs text-slate-500">
                  {t('chat.noConversations')}
                </p>
                {discoveredPlayers.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {t('chat.quickPlayers')}
                    </p>
                    {discoveredPlayers
                      .filter((p) => !blockedIds.includes(p.id))
                      .slice(0, 6)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => void startChatWith(p)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200/80 p-2.5 text-left transition-colors hover:border-purple-300 hover:bg-purple-50/50 dark:border-navy-700 dark:hover:bg-navy-800"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <UserAvatar name={p.full_name} avatarUrl={p.avatar_url} size="sm" />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                {p.full_name}
                              </p>
                              <p className="truncate text-[11px] text-purple-600 dark:text-violet-400">
                                @{p.username}
                              </p>
                            </div>
                          </div>
                          <span className="rounded-lg bg-purple-100 px-2 py-1 text-[10px] font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-300">
                            {t('friends.message')}
                          </span>
                        </button>
                      ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setTab('friends')}
                  className="uni-btn-primary w-full justify-center py-2 text-xs"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>{t('chat.findPlayersBtn')}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {conversations.map((conv) => (
                  <button
                    key={conv.conversation_id}
                    type="button"
                    onClick={() => setActiveConv(conv)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-xl p-3 text-left transition-colors',
                      activeConv?.conversation_id === conv.conversation_id
                        ? 'bg-purple-50 ring-1 ring-purple-300 dark:bg-violet-500/15 dark:ring-violet-500/40'
                        : 'hover:bg-slate-50 dark:hover:bg-navy-800'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar
                        name={conv.other_user.full_name}
                        avatarUrl={conv.other_user.avatar_url}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                            {conv.other_user.full_name}
                          </p>
                          <RoleBadge role={conv.other_user.role} />
                        </div>
                        <p className="truncate text-[11px] text-slate-500">
                          {conv.last_message?.content ?? `@${conv.other_user.username}`}
                        </p>
                      </div>
                    </div>
                    {conv.unread_count > 0 && (
                      <span className="rounded-full bg-purple-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                        {conv.unread_count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </aside>

          {/* Active Chat Room */}
          <section className="uni-card flex h-[540px] flex-col lg:col-span-8">
            {!activeConv ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                <MessageSquare className="h-10 w-10 text-purple-500/60 dark:text-violet-400/60" />
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t('chat.selectChat')}
                </p>
                <button
                  type="button"
                  onClick={() => setTab('friends')}
                  className="uni-btn-secondary text-xs"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>{t('chat.findPlayersBtn')}</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-navy-700 sm:px-5">
                  <div className="flex items-center gap-2.5">
                    <BackButton
                      onClick={() => setActiveConv(null)}
                      className="lg:hidden"
                    />
                    <Link
                      to={`/players/${activeConv.other_user.username}`}
                      className="flex items-center gap-2.5"
                    >
                      <UserAvatar
                        name={activeConv.other_user.full_name}
                        avatarUrl={activeConv.other_user.avatar_url}
                        size="sm"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {activeConv.other_user.full_name}
                          </p>
                          <RoleBadge role={activeConv.other_user.role} />
                        </div>
                        <p className="text-[11px] text-purple-600 dark:text-violet-400">
                          {peerTyping ? t('chat.typing') : `@${activeConv.other_user.username}`}
                        </p>
                      </div>
                    </Link>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleReport(activeConv.other_user.id)}
                      className="uni-btn-secondary px-2.5 py-1.5 text-[11px]"
                    >
                      <Flag className="h-3 w-3" />
                      <span>{t('chat.reportUser')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void blockUser(user.id, activeConv.other_user.id).then(() => {
                          setActiveConv(null);
                          void loadAll();
                        })
                      }
                      className="uni-btn-secondary px-2.5 py-1.5 text-[11px] text-rose-600 dark:text-rose-400"
                    >
                      <Ban className="h-3 w-3" />
                      <span>{t('friends.block')}</span>
                    </button>
                  </div>
                </div>

                {/* Message List */}
                <div className="flex-1 space-y-3 overflow-y-auto p-5">
                  {messages.map((m) => {
                    const isMine = m.sender_id === user.id;
                    return (
                      <div
                        key={m.id}
                        className={cn('flex flex-col', isMine ? 'items-end' : 'items-start')}
                      >
                        <div
                          className={cn(
                            'max-w-[78%] rounded-2xl px-4 py-2.5 text-sm',
                            isMine
                              ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white'
                              : 'bg-slate-100 text-slate-900 dark:bg-navy-800 dark:text-slate-100'
                          )}
                        >
                          {m.is_deleted ? (
                            <span className="italic opacity-70">{t('chat.deletedMessage')}</span>
                          ) : (
                            <>
                              {m.image_url && (
                                <img
                                  src={m.image_url}
                                  alt="Attachment"
                                  className="mb-2 max-h-52 rounded-xl object-cover"
                                />
                              )}
                              {m.content && <p className="whitespace-pre-wrap">{m.content}</p>}
                            </>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                          <span>{new Date(m.created_at).toLocaleTimeString()}</span>
                          {isMine && !m.is_deleted && (
                            <button
                              type="button"
                              onClick={() => void deleteOwnMessage(m.id)}
                              className="hover:text-rose-500"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                {/* Composer */}
                <form
                  onSubmit={handleSend}
                  className="space-y-2 border-t border-slate-200 p-3 dark:border-navy-700"
                >
                  <div className="flex flex-wrap gap-1">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setMsgText((prev) => prev + em)}
                        className="rounded-lg px-2 py-0.5 text-sm hover:bg-slate-100 dark:hover:bg-navy-800"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  {msgImage && (
                    <div className="flex items-center justify-between rounded-xl border border-purple-200 bg-purple-50/70 px-3 py-1.5 text-xs text-purple-800 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
                      <span className="truncate font-semibold">
                        {t('chat.imageAttached')}: {msgImage.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMsgImage(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="ml-2 text-rose-600 hover:text-rose-700 dark:text-rose-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        setMsgImage(e.target.files?.[0] ?? null)
                      }
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title={t('chat.attachImage')}
                      className="uni-btn-secondary px-3 py-2.5"
                    >
                      <ImagePlus className="h-4 w-4" />
                    </button>
                    <input
                      type="text"
                      value={msgText}
                      onChange={(e) => {
                        setMsgText(e.target.value);
                        sendTypingRef.current?.();
                      }}
                      placeholder={t('chat.messagePlaceholder')}
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                    />
                    <button type="submit" disabled={sending} className="uni-btn-primary px-4 py-2.5">
                      {sending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
