import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchSessionById } from '@/services/gameService';
import type { GameSession, GameSlug } from '@/types';

/**
 * Automatically opens a multiplayer session when ?session=<id> is present in the URL.
 */
export function useSessionQueryJoin(
  expectedSlug: GameSlug,
  onJoined: (session: GameSession) => void
) {
  const [searchParams, setSearchParams] = useSearchParams();
  const sessionParam = searchParams.get('session');

  useEffect(() => {
    if (!sessionParam) return;
    let active = true;
    void fetchSessionById(sessionParam).then((found) => {
      if (!active || !found || found.game_slug !== expectedSlug) return;
      onJoined(found);
      setSearchParams({}, { replace: true });
    });
    return () => {
      active = false;
    };
  }, [expectedSlug, onJoined, sessionParam, setSearchParams]);
}
