import { useCallback, useEffect, useState } from 'react';
import { Check, Gamepad2, Loader2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GAME_CATALOG } from '@/games/catalog';
import { useAuth } from '@/hooks/useAuth';
import {
  declineGameInvite,
  fetchSessionById,
  joinGameSessionById,
  requestMatchRematch,
} from '@/services/gameService';
import {
  fetchNotifications,
  markNotificationRead,
  subscribeToUserNotifications,
} from '@/services/socialService';
import type { NotificationItem } from '@/types';

export interface ParsedGameInviteLink {
  kind: 'session' | 'rematch';
  gameSlug: string;
  sessionId: string;
}

export function parseGameInviteLink(link: string | null): ParsedGameInviteLink | null {
  if (!link) return null;
  const sessionMatch = link.match(/^\/games\/([a-z0-9-]+)\?session=([a-zA-Z0-9-]+)$/);
  if (sessionMatch) {
    return { kind: 'session', gameSlug: sessionMatch[1], sessionId: sessionMatch[2] };
  }
  const rematchMatch = link.match(/^\/games\/([a-z0-9-]+)\?rematch=([a-zA-Z0-9-]+)$/);
  if (rematchMatch) {
    return { kind: 'rematch', gameSlug: rematchMatch[1], sessionId: rematchMatch[2] };
  }
  return null;
}

export function GameInviteBanner() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [invite, setInvite] = useState<{
    notification: NotificationItem;
    parsed: ParsedGameInviteLink;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<'accept' | 'reject' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPendingInvite = useCallback(async () => {
    if (!user) {
      setInvite(null);
      return;
    }

    try {
      const list = await fetchNotifications(user.id);
      const unreadInvites = list.filter(
        (item) =>
          !item.is_read &&
          item.type === 'game_invite' &&
          parseGameInviteLink(item.link) !== null
      );

      for (const notif of unreadInvites) {
        const parsed = parseGameInviteLink(notif.link);
        if (!parsed) continue;
        const sess = await fetchSessionById(parsed.sessionId);

        const alreadyInSession = [
          sess?.player1_id,
          sess?.player2_id,
          sess?.player3_id,
          sess?.player4_id,
        ].includes(user.id);

        if (
          parsed.kind === 'session' &&
          sess &&
          sess.status === 'waiting' &&
          !alreadyInSession &&
          (sess.game_slug === 'ludo' ? !sess.player4_id : !sess.player2_id)
        ) {
          setInvite({ notification: notif, parsed });
          return;
        }

        if (
          parsed.kind === 'rematch' &&
          sess &&
          sess.status === 'completed' &&
          !sess.rematch_session_id &&
          (sess.player1_id === user.id || sess.player2_id === user.id)
        ) {
          const iAlreadyAccepted =
            (sess.player1_id === user.id && sess.rematch_p1_accepted) ||
            (sess.player2_id === user.id && sess.rematch_p2_accepted);
          if (!iAlreadyAccepted) {
            setInvite({ notification: notif, parsed });
            return;
          }
        }

        await markNotificationRead(notif.id);
      }

      setInvite(null);
    } catch {
      // Ignore transient network errors
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setInvite(null);
      return;
    }

    void loadPendingInvite();

    const unsubscribe = subscribeToUserNotifications(user.id, (incoming) => {
      if (incoming.type === 'game_invite' && parseGameInviteLink(incoming.link)) {
        void loadPendingInvite();
      }
    });

    const pollTimer = window.setInterval(() => {
      void loadPendingInvite();
    }, 4000);

    const onSync = () => {
      void loadPendingInvite();
    };
    window.addEventListener('uniplay:notifications-changed', onSync);

    return () => {
      unsubscribe();
      window.clearInterval(pollTimer);
      window.removeEventListener('uniplay:notifications-changed', onSync);
    };
  }, [loadPendingInvite, user]);

  if (!user || !invite) return null;

  const { parsed } = invite;
  const gameDef = GAME_CATALOG.find((g) => g.slug === parsed.gameSlug);
  const gameTitle = gameDef ? t(gameDef.titleKey) : parsed.gameSlug;

  const handleAccept = async () => {
    setBusyAction('accept');
    setErrorMsg(null);
    try {
      let targetSessionId: string;
      if (parsed.kind === 'rematch') {
        const updated = await requestMatchRematch(parsed.sessionId);
        targetSessionId = updated.rematch_session_id ?? updated.id;
      } else {
        const joined = await joinGameSessionById(parsed.sessionId, user.id);
        targetSessionId = joined.id;
      }
      await markNotificationRead(invite.notification.id);
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
      const slug = parsed.gameSlug;
      setInvite(null);
      navigate(`/games/${slug}?session=${targetSessionId}`);
    } catch (err) {
      await markNotificationRead(invite.notification.id);
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
      setInvite(null);
    } finally {
      setBusyAction(null);
    }
  };

  const handleReject = async () => {
    setBusyAction('reject');
    setErrorMsg(null);
    try {
      if (parsed.kind === 'session') {
        await declineGameInvite(parsed.sessionId);
      }
      await markNotificationRead(invite.notification.id);
      window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
      setInvite(null);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="border-b border-purple-300/80 bg-gradient-to-r from-purple-600/15 via-violet-600/15 to-blue-600/15 px-4 py-3 dark:border-violet-500/40 dark:from-purple-900/50 dark:via-violet-900/40 dark:to-navy-850">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-blue-600 text-white shadow-sm">
            <Gamepad2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-purple-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                {t('notifications.gameInviteBadge')}
              </span>
              <span className="text-xs font-bold text-purple-700 dark:text-violet-300">
                {gameTitle}
              </span>
            </div>
            <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white">
              {invite.notification.title}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {invite.notification.body}
            </p>
            {errorMsg && (
              <p className="mt-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
                {errorMsg}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleAccept()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-60 sm:flex-initial"
          >
            {busyAction === 'accept' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            <span>{t('notifications.acceptAndPlay')}</span>
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleReject()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/40 dark:bg-navy-800 dark:text-rose-300 dark:hover:bg-rose-500/15 sm:flex-initial"
          >
            {busyAction === 'reject' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <X className="h-4 w-4" />
            )}
            <span>{t('notifications.rejectInvite')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
