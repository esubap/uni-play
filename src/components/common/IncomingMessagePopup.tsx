import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, CheckCheck, Loader2, MessageSquare, Reply, Send, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/hooks/useAuth';
import { markConversationRead, sendChatMessage } from '@/services/chatService';
import { markNotificationRead } from '@/services/socialService';
import type { NotificationItem } from '@/types';
import {
  getActiveChatConversationId,
  INCOMING_CHAT_POPUP_EVENT,
  parseConversationIdFromLink,
} from '@/utils/pwaNotifications';

interface PopupPayload {
  notification: NotificationItem;
  conversationId: string | null;
}

export function IncomingMessagePopup() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const [item, setItem] = useState<PopupPayload | null>(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [sentFeedback, setSentFeedback] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);

  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

  const clearDismissTimer = () => {
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!user) {
      setItem(null);
      return;
    }

    const onIncoming = (event: Event) => {
      const custom = event as CustomEvent<PopupPayload>;
      const detail = custom.detail;
      if (!detail?.notification) return;

      const convId =
        detail.conversationId ?? parseConversationIdFromLink(detail.notification.link);

      // Do not interrupt if the user is already inside this exact conversation
      if (
        convId &&
        getActiveChatConversationId() === convId &&
        (pathname === '/chat' || pathname.startsWith('/games/'))
      ) {
        return;
      }

      clearDismissTimer();
      setItem({ notification: detail.notification, conversationId: convId });
      setReplyOpen(false);
      setReplyText('');
      setSentFeedback(false);

      dismissTimerRef.current = window.setTimeout(() => {
        setItem(null);
      }, 10000);
    };

    window.addEventListener(INCOMING_CHAT_POPUP_EVENT, onIncoming);
    return () => {
      clearDismissTimer();
      window.removeEventListener(INCOMING_CHAT_POPUP_EVENT, onIncoming);
    };
  }, [pathname, user]);

  // If the user navigates into that exact conversation, hide its popup automatically
  useEffect(() => {
    if (!item?.conversationId) return;
    if (pathname === '/chat' && getActiveChatConversationId() === item.conversationId) {
      clearDismissTimer();
      setItem(null);
    }
  }, [item, pathname]);

  if (!user || !item) return null;

  const closePopup = () => {
    clearDismissTimer();
    setItem(null);
    setReplyOpen(false);
    setReplyText('');
  };

  const handleMarkAsRead = async () => {
    if (markingRead) return;
    setMarkingRead(true);
    try {
      if (item.conversationId) {
        await markConversationRead(item.conversationId, user.id);
      } else {
        await markNotificationRead(item.notification.id);
      }
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
      closePopup();
    } finally {
      setMarkingRead(false);
    }
  };

  const handleOpenChat = async () => {
    const link = item.notification.link || '/chat';
    closePopup();
    navigate(link);
  };

  const handleOpenReply = () => {
    clearDismissTimer();
    if (!item.conversationId) {
      void handleOpenChat();
      return;
    }
    setReplyOpen((prev) => !prev);
    window.setTimeout(() => replyTextareaRef.current?.focus(), 60);
  };

  const handleSendQuickReply = async (e: FormEvent) => {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean || !item.conversationId || sending) return;
    setSending(true);
    try {
      await sendChatMessage({
        conversationId: item.conversationId,
        senderId: user.id,
        content: clean,
      });
      await markConversationRead(item.conversationId, user.id);
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
      setSentFeedback(true);
      setReplyText('');
      window.setTimeout(() => {
        setItem(null);
      }, 900);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 top-16 z-50 mx-auto max-w-md animate-fade-up rounded-2xl border border-purple-300/80 bg-white/95 p-3 shadow-2xl backdrop-blur-md dark:border-violet-500/40 dark:bg-navy-850/95 sm:left-auto sm:right-4 sm:mx-0 sm:w-96"
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => void handleOpenChat()}
          className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
        >
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-blue-600 text-white shadow-sm">
            <MessageSquare className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-purple-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-purple-700 dark:bg-violet-500/20 dark:text-violet-300">
                {t('pwaNotifications.newMessageLabel')}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs font-extrabold text-slate-900 dark:text-white">
              {item.notification.title}
            </p>
            <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
              {item.notification.body}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={closePopup}
          aria-label={t('common.cancel')}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-navy-700 dark:hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {sentFeedback ? (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          <Check className="h-3.5 w-3.5" />
          <span>{t('pwaNotifications.replySent')}</span>
        </div>
      ) : (
        <>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenReply}
              className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-purple-600 to-blue-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm hover:brightness-110"
            >
              <Reply className="h-3 w-3" />
              <span>{t('pwaNotifications.replyBtn')}</span>
            </button>

            <button
              type="button"
              disabled={markingRead}
              onClick={() => void handleMarkAsRead()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 transition-colors hover:bg-slate-200 disabled:opacity-60 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700"
            >
              {markingRead ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <CheckCheck className="h-3 w-3 text-sky-500" />
              )}
              <span>{t('pwaNotifications.markReadBtn')}</span>
            </button>
          </div>

          {replyOpen && (
            <form
              onSubmit={(e) => void handleSendQuickReply(e)}
              className="mt-2 flex items-end gap-1.5 border-t border-slate-200/80 pt-2 dark:border-navy-700"
            >
              <textarea
                ref={replyTextareaRef}
                rows={1}
                value={replyText}
                onChange={(e) => {
                  setReplyText(e.target.value);
                  const el = e.currentTarget;
                  el.style.height = 'auto';
                  el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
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
                    void handleSendQuickReply(e as unknown as FormEvent);
                  }
                }}
                placeholder={t('pwaNotifications.replyPlaceholder')}
                className="min-h-[36px] max-h-[96px] min-w-0 flex-1 resize-none overflow-y-auto rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-[16px] leading-5 text-slate-900 outline-none focus:border-purple-600 dark:border-navy-700 dark:bg-navy-900 dark:text-white sm:text-xs sm:leading-4"
              />
              <button
                type="submit"
                disabled={sending || !replyText.trim()}
                aria-label={t('chat.send')}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-sm disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
