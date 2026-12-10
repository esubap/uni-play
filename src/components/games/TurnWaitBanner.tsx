import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';

/**
 * Displays a temporary non-blocking notice when a player taps while waiting for the opponent.
 * Automatically clears when it becomes the player's turn or after 2.6 seconds.
 */
export function useTurnWaitNotice(isMyTurn: boolean) {
  const [waitNotice, setWaitNotice] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearWaitNotice = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setWaitNotice(null);
  }, []);

  const showWaitNotice = useCallback((message: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setWaitNotice(message);
    timerRef.current = window.setTimeout(() => {
      setWaitNotice(null);
      timerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    if (isMyTurn) {
      clearWaitNotice();
    }
  }, [clearWaitNotice, isMyTurn]);

  useEffect(() => clearWaitNotice, [clearWaitNotice]);

  return { waitNotice, showWaitNotice, clearWaitNotice };
}

export function TurnWaitBanner({ message }: { message: string | null }) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex max-w-md items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-center text-xs font-extrabold text-amber-900 shadow-sm animate-fade-up dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
    >
      <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
      <span>{message}</span>
    </div>
  );
}
