import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Loader2, MessageSquare, Send, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [opponentTyping, setOpponentTyping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openRef = useRef(open);
  openRef.current = open;
  const endRef = useRef<HTMLDivElement | null>(null);
  const sendTypingRef = useRef<(() => void) | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const opponent = useMemo(() => {
    if (!session || !user) return null;
    if (session.player1_id === user.id) return session.player2 ?? null;
    if (session.player2_id === user.id) return session.player1 ?? null;
    return null;
  }, [session, user]);

  const opponentId = opponent?.id ?? null;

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
        const history = await fetchConversationMessages(cid, 50);
        if (!active) return;
        setMessages(history);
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
        setMessages((prev) => {
          const exists = prev.some((m) => m.id === incoming.id);
          if (exists) {
            return prev.map((m) => (m.id === incoming.id ? incoming : m));
          }
          if (!openRef.current && incoming.sender_id !== user.id) {
            setUnreadCount((c) => c + 1);
          }
          return [...prev, incoming];
        });
        if (openRef.current && incoming.sender_id !== user.id) {
          void markConversationRead(conversationId, user.id);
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
      void fetchConversationMessages(conversationId, 50).then((latest) => {
        if (!active) return;
        setMessages((prev) => {
          const prevIds = new Set(prev.map((m) => m.id));
          const newIncoming = latest.filter(
            (m) => !prevIds.has(m.id) && m.sender_id !== user.id
          );
          if (!openRef.current && newIncoming.length > 0) {
            setUnreadCount((c) => c + newIncoming.length);
          }
          if (
            prev.length === latest.length &&
            prev[prev.length - 1]?.id === latest[latest.length - 1]?.id
          ) {
            return prev;
          }
          return latest;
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
  }, [conversationId, user]);

  // Clear unread count and scroll to bottom when opening chat
  useEffect(() => {
    if (!open) return;
    setUnreadCount(0);
    if (conversationId && user) {
      void markConversationRead(conversationId, user.id);
    }
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversationId, messages.length, open, user]);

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
      {/* Open In-Game Chat Box */}
      {open ? (
        <div className="flex h-[26rem] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-purple-300 bg-white shadow-2xl dark:border-violet-500/40 dark:bg-navy-900">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-gradient-to-r from-purple-600 to-blue-600 px-3.5 py-2.5 text-white dark:border-navy-700">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar
                name={opponent.full_name}
                avatarUrl={opponent.avatar_url}
                size="sm"
                className="h-8 w-8 border border-white/40"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold">{opponent.full_name}</p>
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
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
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
              messages.map((msg) => {
                const isMine = msg.sender_id === user.id;
                return (
                  <div
                    key={msg.id}
                    className={cn('flex', isMine ? 'justify-end' : 'justify-start')}
                  >
                    <div
                      className={cn(
                        'max-w-[80%] rounded-2xl px-3 py-2 text-xs',
                        isMine
                          ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white'
                          : 'bg-slate-100 text-slate-900 dark:bg-navy-800 dark:text-slate-100'
                      )}
                    >
                      {msg.is_deleted ? (
                        <span className="italic opacity-70">{t('chat.deletedMessage')}</span>
                      ) : (
                        <>
                          {msg.image_url && (
                            <img
                              src={msg.image_url}
                              alt="Chat attachment"
                              className="mb-1 max-h-32 rounded-lg object-cover"
                            />
                          )}
                          {msg.content && <p className="break-words">{msg.content}</p>}
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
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
            className="flex items-center gap-2 border-t border-slate-200 p-2.5 dark:border-navy-700"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                sendTypingRef.current?.();
              }}
              placeholder={t('chat.messagePlaceholder')}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-purple-600 dark:border-navy-700 dark:bg-navy-800 dark:text-white"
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
        /* Floating Chat Button (shows unread count + live last message snippet) */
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
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-extrabold text-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
