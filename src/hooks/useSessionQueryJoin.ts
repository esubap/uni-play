import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  fetchSessionById,
  joinMultiplayerSession,
  requestMatchRematch,
} from '@/services/gameService';
import type { GameSession, GameSlug } from '@/types';

/**
 * Automatically opens (and joins, if invited to a waiting room or rematch) a multiplayer
 * session when ?session=<id> or ?rematch=<id> is present in the URL.
 */
export function useSessionQueryJoin(
  expectedSlug: GameSlug,
  onJoined: (session: GameSession) => void
) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const sessionParam = searchParams.get('session');
  const rematchParam = searchParams.get('rematch');

  useEffect(() => {
    if (!sessionParam && !rematchParam) return;
    let active = true;

    const resolveSession = async () => {
      if (rematchParam) {
        try {
          const updated = await requestMatchRematch(rematchParam);
          const nextId = updated.rematch_session_id ?? updated.id;
          const target = await fetchSessionById(nextId);
          if (!active || !target || target.game_slug !== expectedSlug) return;
          onJoined(target);
          setSearchParams({}, { replace: true });
        } catch {
          // Ignore invalid rematch URL
        }
        return;
      }

      if (!sessionParam) return;
      const found = await fetchSessionById(sessionParam);
      if (!active || !found || found.game_slug !== expectedSlug) return;

      let targetSession = found;
      if (
        found.status === 'waiting' &&
        !found.player2_id &&
        user &&
        found.player1_id !== user.id
      ) {
        try {
          targetSession = await joinMultiplayerSession(found.room_code);
        } catch {
          // If joining fails (e.g. room already closed), keep fetched session state
        }
      }

      if (!active) return;
      onJoined(targetSession);
      setSearchParams({}, { replace: true });
    };

    void resolveSession();
    return () => {
      active = false;
    };
  }, [expectedSlug, onJoined, rematchParam, sessionParam, setSearchParams, user]);
}
