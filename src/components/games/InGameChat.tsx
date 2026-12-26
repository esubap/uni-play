import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  Check,
  CheckCheck,
  FileText,
  Loader2,
  MessageSquare,
  Mic,
  Send,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import {
  fetchConversationMessages,
  getOrCreateDmConversation,
  markConversationRead,
  sendChatMessage,
  subscribeToChatRoom,
} from '@/services/chatService';
import type { ChatMessage, GameSession } from '@/types';
import { cn } from '@/utils/cn';
import { setActiveChatConversationId } from '@/utils/pwaNotifications';

interface InGameChatProps {
  session: GameSession | null;
}

const QUICK_REPLIES = ['GG!', 'Good move!', 'Your turn!', 'Play again?'];

export function InGameChat({ session }: InGameChatProps) {
  const { t } = useTranslation();
  const { user } = useAuth();

  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showDownArrow, setShowDownArrow] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [opponentTyping, setOpponentTyping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openRef = useRef(open);
  openRef.current = open;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const isNearBottomRef = useRef(true);
  const sendTypingRef = useRef<(() => void) | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const opponent = useMemo(() => {
    if (!session || !user) return null;
    if (session.player1_id === user.id) return session.player2 ?? null;
    if (session.player2_id === user.id) return session.player1 ?? null;
    return null;
  }, [session, user]);

  const opponentId = opponent?.id ?? null;

  const isAtBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= 40;
  }, []);

  const syncRead = useCallback(
    async (cid: string) => {
      if (!user) return;
      setUnreadCount(0);
      setMessages((prev) =>
        prev.map((m) =>
          m.sender_id !== user.id && !m.is_read ? { ...m, is_read: true } : m
        )
      );
      await markConversationRead(cid, user.id);
    },
    [user]
  );

  // Initialize DM conversation for the current multiplayer opponent
  useEffect(() => {
    if (!user || !opponentId) {
      setConversationId(null);
      setMessages([]);
      setUnreadCount(0);
      return;
    }

    let active = true;
    setLoadingChat(true);
    setErrorMsg(null);

    void getOrCreateDmConversation(opponentId)
      .then(async (cid) => {
        if (!active) return;
        setConversationId(cid);
        const history = await fetchConversationMessages(cid, 60);
        if (!active) return;
        const visible = history.filter(
          (m) => !m.is_deleted && !(m.deleted_for ?? []).includes(user.id)
        );
        setMessages(visible);
        const initialUnread = visible.filter(
          (m) => m.sender_id !== user.id && !m.is_read && !m.is_deleted
        ).length;
        setUnreadCount(openRef.current ? 0 : initialUnread);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
        }
      })
      .finally(() => {
        if (active) setLoadingChat(false);
      });

    return () => {
      active = false;
    };
  }, [opponentId, t, user]);

  // Subscribe to realtime messages + typing + lightweight fallback polling
  useEffect(() => {
    if (!conversationId || !user) return;

    let active = true;
    const room = subscribeToChatRoom(conversationId, user.id, {
      onMessage: (incoming) => {
        if (!active) return;
        if (incoming.is_deleted || (incoming.deleted_for ?? []).includes(user.id)) {
          setMessages((prev) => prev.filter((m) => m.id !== incoming.id));
          return;
        }
        let isNew = false;
        setMessages((prev) => {
          const exists = prev.some((m) => m.id === incoming.id);
          if (exists) {
            return prev.map((m) => (m.id === incoming.id ? incoming : m));
          }
          isNew = true;
          return [...prev, incoming];
        });

        if (isNew && incoming.sender_id !== user.id && !incoming.is_deleted) {
          if (openRef.current && isNearBottomRef.current) {
            window.requestAnimationFrame(() => {
              const el = scrollContainerRef.current;
              if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
            });
            void syncRead(conversationId);
          } else {
            setUnreadCount((c) => c + 1);
            if (openRef.current) setShowDownArrow(true);
          }
        }
      },
      onTyping: () => {
        if (!active) return;
        setOpponentTyping(true);
        if (typingTimerRef.current !== null) {
          window.clearTimeout(typingTimerRef.current);
        }
        typingTimerRef.current = window.setTimeout(() => {
          setOpponentTyping(false);
        }, 2000);
      },
    });
    sendTypingRef.current = room.sendTyping;

    const pollTimer = window.setInterval(() => {
      void fetchConversationMessages(conversationId, 60).then((latest) => {
        if (!active) return;
        const visible = latest.filter(
          (m) => !m.is_deleted && !(m.deleted_for ?? []).includes(user.id)
        );
        setMessages((prev) => {
          const prevIds = new Set(prev.map((m) => m.id));
          const newIncoming = visible.filter(
            (m) => !prevIds.has(m.id) && m.sender_id !== user.id && !m.is_deleted
          );
          if (newIncoming.length > 0) {
            if (openRef.current && isNearBottomRef.current) {
              window.requestAnimationFrame(() => {
                const el = scrollContainerRef.current;
                if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
              });
              void syncRead(conversationId);
            } else {
              setUnreadCount((c) => c + newIncoming.length);
              if (openRef.current) setShowDownArrow(true);
            }
          }
          return visible;
        });
      });
    }, 3500);

    return () => {
      active = false;
      sendTypingRef.current = null;
      window.clearInterval(pollTimer);
      if (typingTimerRef.current !== null) {
        window.clearTimeout(typingTimerRef.current);
      }
      room.cleanup();
    };
  }, [conversationId, syncRead, user]);

  // When opening chat, jump straight to bottom and mark read
  useEffect(() => {
    setActiveChatConversationId(open && conversationId ? conversationId : null);
    return () => {
      setActiveChatConversationId(null);
    };
  }, [conversationId, open]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
  }, [inputText]);

  useEffect(() => {
    if (!open || !conversationId) return;
    window.requestAnimationFrame(() => {
      const el = scrollContainerRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      isNearBottomRef.current = true;
      setShowDownArrow(false);
      void syncRead(conversationId);
    });
  }, [conversationId, open, syncRead]);

  const handleScroll = () => {
    const atBottom = isAtBottom();
    isNearBottomRef.current = atBottom;
    setShowDownArrow(!atBottom);
    if (atBottom && conversationId && unreadCount > 0) {
      void syncRead(conversationId);
    }
  };

  const scrollToBottom = () => {
    const el = scrollContainerRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    isNearBottomRef.current = true;
    setShowDownArrow(false);
    if (conversationId) void syncRead(conversationId);
  };

  const sendMessageText = useCallback(
    async (text: string) => {
      if (!conversationId || !user || !text.trim() || sending) return;
      setSending(true);
      setErrorMsg(null);
      try {
        const created = await sendChatMessage({
          conversationId,
          senderId: user.id,
          content: text,
        });
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created]
        );
        setInputText('');
        window.requestAnimationFrame(() => {
          const el = scrollContainerRef.current;
          if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
      } finally {
        setSending(false);
      }
    },
    [conversationId, sending, t, user]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessageText(inputText);
  };

  if (!user || !session || !opponent) return null;

  const latestFromOpponent = [...messages]
    .reverse()
    .find((m) => m.sender_id === opponent.id && !m.is_deleted && m.content);

  return (
    <div className="fixed bottom-16 right-4 z-50 md:bottom-5 md:right-6">
      {open ? (
        <div className="flex h-[26rem] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-purple-300 bg-white shadow-2xl dark:border-violet-500/40 dark:bg-navy-900">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-gradient-to-r from-purple-600 to-blue-600 px-3.5 py-2.5 text-white dark:border-navy-700">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar
                name={opponent.full_name}
                avatarUrl={opponent.avatar_url}
                size="sm"
                className="h-8 w-8 rounded-full border border-white/40"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-xs font-extrabold">{opponent.full_name}</p>
                  <RoleBadge role={opponent.role} />
                </div>
                <p className="text-[10px] text-purple-100">
                  {opponentTyping ? t('chat.typing') : t('lobby.inGameChatTitle')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t('nav.closeMenu')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 text-white transition-colors hover:bg-white/25"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="relative flex-1 overflow-hidden">
            <div
              ref={scrollContainerRef}
              onScroll={handleScroll}
              className="h-full space-y-2 overflow-y-auto p-3"
            >
              {loadingChat ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  <span>{t('lobby.loadingChat')}</span>
                </div>
              ) : messages.length === 0 ? (
                <p className="pt-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t('lobby.inGameChatEmpty')}
                </p>
              ) : (
                messages
                  .filter((msg) => !msg.is_deleted)
                  .map((msg) => {
                  const isMine = msg.sender_id === user.id;
                  const mType = msg.message_type ?? (msg.image_url ? 'image' : 'text');
                  const mediaSrc = msg.media_url ?? msg.image_url;

                  return (
                    <div
                      key={msg.id}
                      className={cn('flex flex-col', isMine ? 'items-end' : 'items-start')}
                    >
                      <div
                        className={cn(
                          'max-w-[82%] rounded-2xl px-3 py-2 text-xs',
                          isMine
                            ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white'
                            : 'bg-slate-100 text-slate-900 dark:bg-navy-800 dark:text-slate-100'
                        )}
                      >
                        <>
                          {mType === 'image' && mediaSrc && (
                            <img
                              src={mediaSrc}
                              alt="Chat attachment"
                              className="mb-1 max-h-32 rounded-lg object-cover"
                            />
                          )}
                          {mType === 'voice' && mediaSrc && (
                            <div className="mb-1 flex items-center gap-1.5">
                              <Mic className="h-3.5 w-3.5 shrink-0" />
                              <audio controls src={mediaSrc} className="h-7 w-44" />
                            </div>
                          )}
                          {mType === 'video' && mediaSrc && (
                            <video
                              controls
                              playsInline
                              src={mediaSrc}
                              className="mb-1 max-h-32 rounded-lg bg-black"
                            />
                          )}
                          {mType === 'document' && mediaSrc && (
                            <a
                              href={mediaSrc}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mb-1 inline-flex items-center gap-1.5 underline"
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{msg.file_name || t('chat.documentLabel')}</span>
                            </a>
                          )}
                          {msg.content && (
                            <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                          )}
                        </>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 px-1 text-[9px] text-slate-400">
                        {msg.edited_at && !msg.is_deleted && (
                          <span className="italic">{t('chat.editedLabel')}</span>
                        )}
                        <span>
                          {new Date(msg.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {isMine && !msg.is_deleted && (
                          msg.is_read ? (
                            <CheckCheck className="h-3 w-3 text-sky-500 dark:text-sky-400" />
                          ) : (
                            <Check className="h-3 w-3 text-slate-400" />
                          )
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {(showDownArrow || (unreadCount > 0 && open)) && (
              <button
                type="button"
                onClick={scrollToBottom}
                aria-label={t('chat.scrollToBottom')}
                className="absolute bottom-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-md dark:border-navy-600 dark:bg-navy-800 dark:text-white"
              >
                <ArrowDown className="h-3.5 w-3.5" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[9px] font-extrabold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}
          </div>

          {errorMsg && (
            <p className="border-t border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {errorMsg}
            </p>
          )}

          {/* Quick One-Tap Replies */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 px-3 py-1.5 dark:border-navy-800">
            {QUICK_REPLIES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                disabled={sending || !conversationId}
                onClick={() => void sendMessageText(phrase)}
                className="shrink-0 rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700 transition-colors hover:bg-purple-100 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200"
              >
                {phrase}
              </button>
            ))}
          </div>

          {/* Input Form */}
          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 border-t border-slate-200 p-2.5 dark:border-navy-700"
          >
            <textarea
              ref={composerRef}
              rows={1}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                sendTypingRef.current?.();
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
              }}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  typeof window !== 'undefined' &&
                  !window.matchMedia('(pointer: coarse)').matches
                ) {
                  e.preventDefault();
                  void handleSubmit(e as unknown as FormEvent);
                }
              }}
              placeholder={t('chat.messagePlaceholder')}
              className="min-h-[38px] max-h-[108px] min-w-0 flex-1 resize-none overflow-y-auto rounded-2xl border border-slate-300 bg-white px-3 py-2 text-[16px] leading-5 text-slate-900 outline-none focus:border-purple-600 dark:border-navy-700 dark:bg-navy-800 dark:text-white sm:text-xs sm:leading-4"
            />
            <button
              type="submit"
              disabled={sending || !inputText.trim() || !conversationId}
              aria-label={t('chat.send')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-sm disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
        </div>
      ) : (
        <div className="flex flex-col items-end gap-2">
          {unreadCount > 0 && latestFromOpponent?.content && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="max-w-56 truncate rounded-xl border border-purple-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-lg dark:border-violet-500/40 dark:bg-navy-800 dark:text-slate-100"
            >
              <span className="font-extrabold text-purple-600 dark:text-violet-300">
                {opponent.full_name}:{' '}
              </span>
              {latestFromOpponent.content}
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="relative inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-purple-600 to-blue-600 px-4 py-3 text-xs font-extrabold text-white shadow-xl transition-transform hover:scale-105"
          >
            <MessageSquare className="h-4 w-4" />
            <span>{t('nav.chat')}</span>
            {unreadCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 text-[10px] font-extrabold text-white ring-2 ring-white dark:ring-navy-900">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
