import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bell, BellRing, Check, CheckCheck, Gamepad2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { parseGameInviteLink, type ParsedGameInviteLink } from '@/components/common/GameInviteBanner';
import { GAME_CATALOG } from '@/games/catalog';
import { useAuth } from '@/hooks/useAuth';
import {
  declineGameInvite,
  fetchMyActiveSessions,
  joinGameSessionById,
  requestMatchRematch,
} from '@/services/gameService';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToUserNotifications,
} from '@/services/socialService';
import type { GameSession, NotificationItem } from '@/types';
import { cn } from '@/utils/cn';
import {
  DEVICE_NOTIF_EVENT,
  getActiveChatConversationId,
  getDeviceNotificationPermission,
  INCOMING_CHAT_POPUP_EVENT,
  isDeviceNotificationsEnabled,
  parseConversationIdFromLink,
  requestDeviceNotificationPermission,
  showDeviceNotification,
} from '@/utils/pwaNotifications';

export function NotificationsBell() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [activeMatches, setActiveMatches] = useState<GameSession[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [devicePerm, setDevicePerm] = useState(() => getDeviceNotificationPermission());
  const [deviceEnabled, setDeviceEnabled] = useState(() => isDeviceNotificationsEnabled());
  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  useEffect(() => {
    const syncPref = () => {
      setDevicePerm(getDeviceNotificationPermission());
      setDeviceEnabled(isDeviceNotificationsEnabled());
    };
    window.addEventListener(DEVICE_NOTIF_EVENT, syncPref);
    return () => window.removeEventListener(DEVICE_NOTIF_EVENT, syncPref);
  }, []);

  const maybeAlertDevice = useCallback(
    (item: NotificationItem) => {
      if (item.is_read) return;
      if (notifiedIdsRef.current.has(item.id)) return;
      notifiedIdsRef.current.add(item.id);

      const convId =
        item.type === 'message' ? parseConversationIdFromLink(item.link) : null;
      const isViewingThisConv =
        Boolean(convId) &&
        getActiveChatConversationId() === convId &&
        (window.location.pathname === '/chat' ||
          window.location.pathname.startsWith('/games/'));
      const isTabVisible =
        typeof document !== 'undefined' && document.visibilityState === 'visible';

      if (item.type === 'message' && !isViewingThisConv && isTabVisible) {
        window.dispatchEvent(
          new CustomEvent(INCOMING_CHAT_POPUP_EVENT, {
            detail: { notification: item, conversationId: convId },
          })
        );
      }

      if (!isDeviceNotificationsEnabled()) return;
      if (isViewingThisConv && isTabVisible) return;

      const actions =
        item.type === 'message'
          ? [
              {
                action: 'reply',
                title: t('pwaNotifications.replyBtn'),
                type: 'text' as const,
                placeholder: t('pwaNotifications.replyPlaceholder'),
              },
              {
                action: 'mark_read',
                title: t('pwaNotifications.markReadBtn'),
              },
            ]
          : undefined;

      void showDeviceNotification({
        title: item.title,
        body: item.body,
        url: item.link || '/',
        tag: convId ? `uniplay-conv-${convId}` : `uniplay-${item.id}`,
        conversationId: convId,
        notificationId: item.id,
        actions,
      });
    },
    [t]
  );

  const loadList = useCallback(async () => {
    if (!user) {
      setItems([]);
      setActiveMatches([]);
      initializedRef.current = false;
      notifiedIdsRef.current.clear();
      return;
    }
    try {
      const [data, matches] = await Promise.all([
        fetchNotifications(user.id),
        fetchMyActiveSessions(user.id),
      ]);
      if (!initializedRef.current) {
        for (const n of data) {
          notifiedIdsRef.current.add(n.id);
        }
        initializedRef.current = true;
      } else {
        for (const n of data) {
          if (!notifiedIdsRef.current.has(n.id)) {
            maybeAlertDevice(n);
          }
        }
      }
      setItems(data);
      setActiveMatches(matches);
    } catch {
      // Keep current items on transient failure
    }
  }, [maybeAlertDevice, user]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      initializedRef.current = false;
      notifiedIdsRef.current.clear();
      return;
    }

    let active = true;
    void loadList();

    const unsubscribe = subscribeToUserNotifications(
      user.id,
      (incoming) => {
        if (active) {
          maybeAlertDevice(incoming);
          setItems((prev) => {
            if (prev.some((n) => n.id === incoming.id)) return prev;
            return [incoming, ...prev].slice(0, 25);
          });
        }
      },
      (eventType, item) => {
        if (!active) return;
        if (eventType === 'UPDATE') {
          setItems((prev) => prev.map((n) => (n.id === item.id ? item : n)));
        } else if (eventType === 'DELETE') {
          setItems((prev) => prev.filter((n) => n.id !== item.id));
        }
      }
    );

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
  }, [loadList, maybeAlertDevice, user]);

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
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5 dark:border-navy-700">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t('common.back')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                {t('notifications.title')}
              </span>
            </div>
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

          {devicePerm === 'default' && !deviceEnabled && (
            <div className="flex items-center justify-between gap-2 border-b border-purple-200/70 bg-purple-50/70 px-3 py-2 dark:border-violet-500/20 dark:bg-violet-500/10">
              <p className="text-[11px] font-semibold text-purple-800 dark:text-violet-200">
                {t('pwaNotifications.bellBanner')}
              </p>
              <button
                type="button"
                onClick={() => {
                  void requestDeviceNotificationPermission().then((perm) => {
                    if (perm === 'granted') {
                      void showDeviceNotification({
                        title: t('pwaNotifications.testTitle'),
                        body: t('pwaNotifications.testBody'),
                        url: '/',
                        tag: 'uniplay-welcome',
                      });
                    }
                  });
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-purple-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-purple-700"
              >
                <BellRing className="h-3 w-3" />
                <span>{t('pwaNotifications.enableBtn')}</span>
              </button>
            </div>
          )}

          {activeMatches.length > 0 && (
            <div className="space-y-2 border-b border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-500/20 dark:bg-emerald-500/10">
              {activeMatches.map((match) => {
                const gameDef = GAME_CATALOG.find((g) => g.slug === match.game_slug);
                const gameTitle = gameDef ? t(gameDef.titleKey) : match.game_slug;
                const opponent =
                  match.player1_id === user.id ? match.player2 : match.player1;
                const opponentName = opponent?.full_name ?? t('lobby.opponentFallback');
                const waitingMyMove =
                  !match.current_turn_user_id || match.current_turn_user_id === user.id;

                return (
                  <div
                    key={match.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 dark:border-emerald-500/30 dark:bg-navy-800"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                        <Gamepad2 className="h-3 w-3 shrink-0" />
                        <span className="truncate">{gameTitle} · vs {opponentName}</span>
                      </p>
                      <p className="truncate text-[10px] text-slate-600 dark:text-slate-300">
                        {waitingMyMove
                          ? t('lobby.waitingYourMove', { name: opponentName })
                          : t('lobby.waitingTheirMove', { name: opponentName })}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate(`/games/${match.game_slug}?session=${match.id}`);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <span>{t('lobby.returnToGame')}</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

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
