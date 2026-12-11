import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, CheckCheck, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { parseGameInviteLink, type ParsedGameInviteLink } from '@/components/common/GameInviteBanner';
import { useAuth } from '@/hooks/useAuth';
import {
  declineGameInvite,
  joinGameSessionById,
  requestMatchRematch,
} from '@/services/gameService';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToUserNotifications,
} from '@/services/socialService';
import type { NotificationItem } from '@/types';
import { cn } from '@/utils/cn';

export function NotificationsBell() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    if (!user) {
      setItems([]);
      return;
    }
    try {
      const data = await fetchNotifications(user.id);
      setItems(data);
    } catch {
      // Keep current items on transient failure
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }

    let active = true;
    void loadList();

    const unsubscribe = subscribeToUserNotifications(user.id, (incoming) => {
      if (active) {
        setItems((prev) => {
          if (prev.some((n) => n.id === incoming.id)) return prev;
          return [incoming, ...prev].slice(0, 25);
        });
      }
    });

    const pollTimer = window.setInterval(() => {
      if (active) void loadList();
    }, 6000);

    const onSync = () => {
      if (active) void loadList();
    };
    window.addEventListener('uniplay:notifications-changed', onSync);

    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(pollTimer);
      window.removeEventListener('uniplay:notifications-changed', onSync);
    };
  }, [loadList, user]);

  if (!user) return null;

  const unreadCount = items.filter((i) => !i.is_read).length;

  const handleAcceptInvite = async (
    item: NotificationItem,
    parsed: ParsedGameInviteLink
  ) => {
    setBusyId(item.id);
    try {
      let targetSessionId: string;
      if (parsed.kind === 'rematch') {
        const updated = await requestMatchRematch(parsed.sessionId);
        targetSessionId = updated.rematch_session_id ?? updated.id;
      } else {
        const joined = await joinGameSessionById(parsed.sessionId, user.id);
        targetSessionId = joined.id;
      }
      await markNotificationRead(item.id);
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
      setOpen(false);
      navigate(`/games/${parsed.gameSlug}?session=${targetSessionId}`);
    } catch {
      await markNotificationRead(item.id);
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectInvite = async (
    item: NotificationItem,
    parsed: ParsedGameInviteLink
  ) => {
    setBusyId(item.id);
    try {
      if (parsed.kind === 'session') {
        await declineGameInvite(parsed.sessionId);
      }
      await markNotificationRead(item.id);
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleItemClick = async (item: NotificationItem) => {
    const parsedInvite = item.type === 'game_invite' ? parseGameInviteLink(item.link) : null;
    if (parsedInvite && !item.is_read) {
      await handleAcceptInvite(item, parsedInvite);
      return;
    }

    if (!item.is_read) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      await markNotificationRead(item.id);
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
    }
    setOpen(false);
    if (item.link) {
      navigate(item.link);
    }
  };

  const handleMarkAll = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await markAllNotificationsRead(user.id);
    window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('notifications.title')}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-100/90 text-slate-700 transition-colors hover:bg-slate-200 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-navy-700 dark:bg-navy-900 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-navy-700">
            <span className="text-xs font-extrabold text-slate-900 dark:text-white">
              {t('notifications.title')}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAll()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-600 hover:underline dark:text-violet-400"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>{t('notifications.markAllRead')}</span>
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-navy-700/70">
            {items.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {t('notifications.empty')}
              </p>
            ) : (
              items.map((item) => {
                const parsedInvite =
                  item.type === 'game_invite' && !item.is_read
                    ? parseGameInviteLink(item.link)
                    : null;

                return (
                  <div
                    key={item.id}
                    className={cn(
                      'px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-navy-800',
                      !item.is_read && 'bg-purple-50/60 dark:bg-violet-500/10'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => void handleItemClick(item)}
                      className="w-full text-left"
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {item.body}
                      </p>
                      <p className="mt-1 text-[10px] text-slate-400">
                        {new Date(item.created_at).toLocaleString()}
                      </p>
                    </button>

                    {parsedInvite && (
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleAcceptInvite(item, parsedInvite)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <Check className="h-3 w-3" />
                          <span>{t('notifications.acceptAndPlay')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleRejectInvite(item, parsedInvite)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-500/10"
                        >
                          <X className="h-3 w-3" />
                          <span>{t('notifications.rejectInvite')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
