import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Copy, Flag, HelpCircle, History, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { InGameChat } from '@/components/games/InGameChat';
import { MatchCancelledCard } from '@/components/games/MatchCancelledCard';
import { MatchResultPanel } from '@/components/games/MatchResultPanel';
import { MultiplayerLobby } from '@/components/games/MultiplayerLobby';
import { TurnWaitBanner, useTurnWaitNotice } from '@/components/games/TurnWaitBanner';
import {
  evaluateGuess,
  generateTwoDigitSecret,
  isValidTwoDigitGuess,
  pickBotTwoDigitGuess,
  type GuessHint,
} from '@/games/numberGuessLogic';
import { useAuth } from '@/hooks/useAuth';
import { useSessionQueryJoin } from '@/hooks/useSessionQueryJoin';
import {
  fetchGameMatchHistory,
  fetchSessionById,
  forfeitMatch,
  requestMatchRematch,
  submitNumberGuess,
  subscribeToGameSession,
} from '@/services/gameService';
import type { GameResultItem, GameSession } from '@/types';
import { cn } from '@/utils/cn';

type Mode = 'lobby' | 'multiplayer' | 'practice';

interface AttemptEntry {
  user_id: string;
  guess: number;
  hint: GuessHint;
}

export function NumberGuessingPage() {
  const { t } = useTranslation();
  const { user, profile, refreshProfile } = useAuth();

  const [mode, setMode] = useState<Mode>('lobby');
  const [session, setSession] = useState<GameSession | null>(null);
  const [history, setHistory] = useState<GameResultItem[]>([]);
  const [guessInput, setGuessInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyMove, setBusyMove] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Practice state (1..99 strictly 1-digit or 2-digit)
  const [practiceSecret, setPracticeSecret] = useState(generateTwoDigitSecret);
  const [practiceMin, setPracticeMin] = useState(1);
  const [practiceMax, setPracticeMax] = useState(99);
  const [practiceAttempts, setPracticeAttempts] = useState<AttemptEntry[]>([]);
  const [practiceTurn, setPracticeTurn] = useState<'human' | 'bot'>('human');
  const [practiceWinner, setPracticeWinner] = useState<'human' | 'bot' | 'draw' | null>(null);
  const [practiceStartTime, setPracticeStartTime] = useState(Date.now());
  const [practiceEndTime, setPracticeEndTime] = useState<number | null>(null);

  const handleQueryJoined = useCallback((joined: GameSession) => {
    setGuessInput('');
    setSession(joined);
    setMode('multiplayer');
  }, []);
  useSessionQueryJoin('number-guessing', handleQueryJoined);

  const loadHistory = useCallback(async () => {
    const items = await fetchGameMatchHistory('number-guessing', user?.id, 6);
    setHistory(items);
  }, [user?.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (mode !== 'multiplayer' || !session?.id) return;
    const unsubscribe = subscribeToGameSession(session.id, (updated) => {
      setSession(updated);
      if (updated.status === 'completed') {
        void loadHistory();
        void refreshProfile();
      }
      if (updated.rematch_session_id) {
        void fetchSessionById(updated.rematch_session_id).then((nextSess) => {
          if (nextSess) setSession(nextSess);
        });
      }
    });
    return unsubscribe;
  }, [loadHistory, mode, refreshProfile, session?.id]);

  // Bot turn in practice mode
  useEffect(() => {
    if (mode !== 'practice' || practiceTurn !== 'bot' || practiceWinner) return;

    const timer = window.setTimeout(() => {
      const botGuess = pickBotTwoDigitGuess(practiceMin, practiceMax);
      const hint = evaluateGuess(botGuess, practiceSecret);
      const nextAttempts: AttemptEntry[] = [
        ...practiceAttempts,
        { user_id: 'bot', guess: botGuess, hint },
      ];
      setPracticeAttempts(nextAttempts);

      if (hint === 'correct') {
        setPracticeWinner('bot');
        setPracticeEndTime(Date.now());
        return;
      }
      if (hint === 'too_low') {
        setPracticeMin((prev) => Math.max(prev, Math.min(99, botGuess + 1)));
      } else {
        setPracticeMax((prev) => Math.min(prev, Math.max(1, botGuess - 1)));
      }

      if (nextAttempts.length >= 14) {
        setPracticeWinner('draw');
        setPracticeEndTime(Date.now());
      } else {
        setPracticeTurn('human');
      }
    }, 500);

    return () => window.clearTimeout(timer);
  }, [mode, practiceAttempts, practiceMax, practiceMin, practiceSecret, practiceTurn, practiceWinner]);

  const startPractice = () => {
    setErrorMsg(null);
    setGuessInput('');
    setPracticeSecret(generateTwoDigitSecret());
    setPracticeMin(1);
    setPracticeMax(99);
    setPracticeAttempts([]);
    setPracticeTurn('human');
    setPracticeWinner(null);
    setPracticeStartTime(Date.now());
    setPracticeEndTime(null);
    setMode('practice');
  };

  const handleGuessSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsed = Number(guessInput.trim());

    if (!isValidTwoDigitGuess(parsed)) {
      setErrorMsg(t('guess.invalidNumber'));
      return;
    }

    if (mode === 'practice') {
      if (practiceTurn !== 'human' || practiceWinner) return;
      const hint = evaluateGuess(parsed, practiceSecret);
      const nextAttempts: AttemptEntry[] = [
        ...practiceAttempts,
        { user_id: user?.id ?? 'human', guess: parsed, hint },
      ];
      setPracticeAttempts(nextAttempts);
      setGuessInput('');

      if (hint === 'correct') {
        setPracticeWinner('human');
        setPracticeEndTime(Date.now());
        return;
      }
      if (hint === 'too_low') {
        setPracticeMin((prev) => Math.max(prev, Math.min(99, parsed + 1)));
      } else {
        setPracticeMax((prev) => Math.min(prev, Math.max(1, parsed - 1)));
      }

      if (nextAttempts.length >= 14) {
        setPracticeWinner('draw');
        setPracticeEndTime(Date.now());
      } else {
        setPracticeTurn('bot');
      }
      return;
    }

    if (!session || !user || busyMove) return;
    if (session.status !== 'active' || session.current_turn_user_id !== user.id) return;

    setBusyMove(true);
    try {
      const updated = await submitNumberGuess(session.id, parsed);
      setSession(updated);
      setGuessInput('');
      if (updated.status === 'completed') {
        void loadHistory();
        void refreshProfile();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusyMove(false);
    }
  };

  const handleCopyCode = async () => {
    if (!session?.room_code) return;
    await navigator.clipboard.writeText(session.room_code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const humanName = profile?.full_name ?? t('lobby.guestName');
  const mpMin = (session?.state?.min_hint as number | undefined) ?? 1;
  const mpMax = (session?.state?.max_hint as number | undefined) ?? 99;
  const mpMaxAttempts = (session?.state?.max_attempts as number | undefined) ?? 14;
  const mpAttempts = (session?.state?.attempts as AttemptEntry[] | undefined) ?? [];
  const mpRevealed = (session?.state?.revealed_secret as number | null | undefined) ?? null;

  const activeMin = mode === 'practice' ? practiceMin : mpMin;
  const activeMax = mode === 'practice' ? practiceMax : mpMax;
  const activeAttempts = mode === 'practice' ? practiceAttempts : mpAttempts;
  const maxAttempts = mode === 'practice' ? 14 : mpMaxAttempts;

  const isMyTurnMp =
    mode === 'multiplayer' &&
    session?.status === 'active' &&
    session.current_turn_user_id === user?.id;

  const turnPlayerName =
    session?.current_turn_user_id === session?.player1_id
      ? (session?.player1?.full_name ?? 'Player')
      : (session?.player2?.full_name ?? 'Player');

  const isUserTurn =
    mode === 'practice' ? !practiceWinner && practiceTurn === 'human' : isMyTurnMp;
  const { waitNotice, showWaitNotice } = useTurnWaitNotice(isUserTurn);

  const getAttemptPlayerName = (uid: string) => {
    if (mode === 'practice') {
      return uid === 'bot' ? t('lobby.botName') : humanName;
    }
    return uid === session?.player1_id
      ? (session?.player1?.full_name ?? 'Player 1')
      : (session?.player2?.full_name ?? 'Player 2');
  };

  const practiceHumanCount = practiceAttempts.filter((a) => a.user_id !== 'bot').length;
  const practiceBotCount = practiceAttempts.filter((a) => a.user_id === 'bot').length;

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/games"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 hover:underline dark:text-violet-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('matchResult.returnToCenter')}</span>
          </Link>
          <div className="mt-2 flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-600 text-white shadow-sm">
              <HelpCircle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                {t('games.catalog.numberGuessing.title')}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t('games.catalog.numberGuessing.rules')}
              </p>
            </div>
          </div>
        </div>

        {mode !== 'lobby' && (
          <button
            type="button"
            onClick={() => {
              setSession(null);
              setMode('lobby');
            }}
            className="uni-btn-secondary text-xs"
          >
            {t('lobby.backToLobby')}
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {mode === 'lobby' && (
        <MultiplayerLobby
          gameSlug="number-guessing"
          onSessionJoined={(joined) => {
            setGuessInput('');
            setSession(joined);
            setMode('multiplayer');
          }}
          onStartPractice={startPractice}
        />
      )}

      {mode !== 'lobby' && (
        <div className="space-y-6">
          {mode === 'multiplayer' && session?.status === 'waiting' && (
            <div className="uni-card flex flex-col items-center justify-between gap-4 p-6 text-center sm:flex-row sm:text-left">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-purple-700 dark:text-violet-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t('lobby.waitingOpponent')}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {t('lobby.roomCodeLabel')}:{' '}
                  <span className="font-mono text-base font-extrabold tracking-widest text-slate-900 dark:text-white">
                    {session.room_code}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleCopyCode()} className="uni-btn-primary text-xs">
                  {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedCode ? t('lobby.copied') : t('lobby.copyCode')}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void forfeitMatch(session.id).then(() => {
                      setSession(null);
                      setMode('lobby');
                    })
                  }
                  className="uni-btn-secondary text-xs"
                >
                  {t('lobby.cancelRoom')}
                </button>
              </div>
            </div>
          )}

          {mode === 'multiplayer' && session?.status === 'abandoned' && (
            <MatchCancelledCard
              onBackToLobby={() => {
                setSession(null);
                setMode('lobby');
              }}
            />
          )}

          {(mode === 'practice' || (session && session.player2 && session.status !== 'abandoned')) && (
            <div className="uni-card grid grid-cols-3 items-center gap-3 p-4">
              <div className="flex items-center gap-3">
                <UserAvatar
                  name={mode === 'practice' ? humanName : (session?.player1?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? profile?.avatar_url : session?.player1?.avatar_url}
                  size="md"
                />
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {mode === 'practice' ? humanName : session?.player1?.full_name}
                </p>
              </div>

              <div className="text-center">
                <span className="inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                  {mode === 'practice'
                    ? practiceWinner
                      ? t('matchResult.title')
                      : practiceTurn === 'human'
                        ? t('guess.yourTurn')
                        : t('guess.opponentTurn', { name: t('lobby.botName') })
                    : session?.status === 'completed'
                      ? t('matchResult.title')
                      : isMyTurnMp
                        ? t('guess.yourTurn')
                        : t('guess.opponentTurn', { name: turnPlayerName })}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 text-right">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {mode === 'practice' ? t('lobby.botName') : session?.player2?.full_name}
                </p>
                <UserAvatar
                  name={mode === 'practice' ? t('lobby.botName') : (session?.player2?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? null : session?.player2?.avatar_url}
                  size="md"
                />
              </div>
            </div>
          )}

          {(mode === 'practice' || session?.status === 'active' || session?.status === 'completed') && (
            <div className="grid gap-6 md:grid-cols-12">
              <div className="uni-card space-y-5 p-6 md:col-span-6">
                <div className="space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-purple-600 dark:text-violet-400">
                    {t('guess.rangeTitle')}
                  </p>
                  <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
                    {t('guess.currentRange', { min: activeMin, max: activeMax })}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('guess.attemptsLeft', {
                      left: Math.max(0, maxAttempts - activeAttempts.length),
                      max: maxAttempts,
                    })}
                  </p>
                </div>

                <TurnWaitBanner message={waitNotice} />

                {((mode === 'practice' && !practiceWinner && practiceTurn === 'human') ||
                  (mode === 'multiplayer' && isMyTurnMp)) ? (
                  <form onSubmit={handleGuessSubmit} className="space-y-3">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t('guess.inputLabel')}
                      <input
                        type="number"
                        min={1}
                        max={99}
                        step={1}
                        required
                        value={guessInput}
                        onChange={(e) => setGuessInput(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-lg font-extrabold text-slate-900 outline-none focus:border-purple-600 dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                      />
                    </label>
                    <button type="submit" disabled={busyMove} className="uni-btn-primary w-full py-3">
                      {busyMove && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>{t('guess.submit')}</span>
                    </button>
                  </form>
                ) : ((mode === 'practice' && !practiceWinner) ||
                  (mode === 'multiplayer' && session?.status === 'active')) ? (
                  <button
                    type="button"
                    onClick={() =>
                      showWaitNotice(
                        t('lobby.waitOpponentMove', {
                          name: mode === 'practice' ? t('lobby.botName') : turnPlayerName,
                        })
                      )
                    }
                    className="w-full rounded-2xl border border-purple-200 bg-purple-50/70 p-4 text-center text-xs font-bold text-purple-800 transition-colors hover:bg-purple-100/70 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200"
                  >
                    {t('guess.opponentTurn', {
                      name: mode === 'practice' ? t('lobby.botName') : turnPlayerName,
                    })}
                  </button>
                ) : null}

                {mode === 'multiplayer' && session?.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => void forfeitMatch(session.id).then(setSession)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{t('lobby.forfeitMatch')}</span>
                  </button>
                )}
              </div>

              {/* Attempts Log */}
              <div className="uni-card p-6 md:col-span-6">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('guess.attemptsLog')}
                </h2>
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                  {activeAttempts.map((entry, idx) => (
                    <div
                      key={idx}
                      className="uni-surface flex items-center justify-between px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {getAttemptPlayerName(entry.user_id)}
                      </span>
                      <span className="font-mono text-base font-extrabold text-slate-900 dark:text-white">
                        {entry.guess}
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                          entry.hint === 'correct' &&
                            'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
                          entry.hint === 'too_high' &&
                            'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
                          entry.hint === 'too_low' &&
                            'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                        )}
                      >
                        {entry.hint === 'correct'
                          ? t('guess.correct')
                          : entry.hint === 'too_high'
                            ? t('guess.tooHigh')
                            : t('guess.tooLow')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === 'practice' && practiceWinner && (
            <MatchResultPanel
              player1={{
                id: user?.id ?? 'human',
                fullName: humanName,
                username: profile?.username,
                avatarUrl: profile?.avatar_url,
                statLabel: t('guess.guessesCount'),
                statValue: `${practiceHumanCount}`,
              }}
              player2={{
                id: 'bot',
                fullName: t('lobby.botName'),
                statLabel: t('guess.guessesCount'),
                statValue: `${practiceBotCount}`,
              }}
              winnerId={
                practiceWinner === 'human'
                  ? (user?.id ?? 'human')
                  : practiceWinner === 'bot'
                    ? 'bot'
                    : null
              }
              isDraw={practiceWinner === 'draw'}
              matchDateIso={new Date().toISOString()}
              durationSeconds={
                practiceEndTime ? Math.round((practiceEndTime - practiceStartTime) / 1000) : 0
              }
              detailsSummary={t('guess.secretRevealed', { secret: practiceSecret })}
              onPlayAgain={startPractice}
              onRematch={startPractice}
            />
          )}

          {mode === 'multiplayer' && session?.status === 'completed' && session.player1 && session.player2 && (
            <MatchResultPanel
              isMultiplayer
              player1={{
                id: session.player1.id,
                fullName: session.player1.full_name,
                username: session.player1.username,
                avatarUrl: session.player1.avatar_url,
                statLabel: t('guess.guessesCount'),
                statValue: `${mpAttempts.filter((a) => a.user_id === session.player1_id).length}`,
              }}
              player2={{
                id: session.player2.id,
                fullName: session.player2.full_name,
                username: session.player2.username,
                avatarUrl: session.player2.avatar_url,
                statLabel: t('guess.guessesCount'),
                statValue: `${mpAttempts.filter((a) => a.user_id === session.player2_id).length}`,
              }}
              winnerId={session.winner_id}
              isDraw={session.is_draw}
              matchDateIso={session.ended_at ?? session.updated_at}
              durationSeconds={
                session.started_at && session.ended_at
                  ? Math.round(
                      (new Date(session.ended_at).getTime() -
                        new Date(session.started_at).getTime()) /
                        1000
                    )
                  : null
              }
              detailsSummary={
                mpRevealed !== null ? t('guess.secretRevealed', { secret: mpRevealed }) : null
              }
              rematchAcceptedByMe={
                user?.id === session.player1_id
                  ? session.rematch_p1_accepted
                  : session.rematch_p2_accepted
              }
              rematchAcceptedByOpponent={
                user?.id === session.player1_id
                  ? session.rematch_p2_accepted
                  : session.rematch_p1_accepted
              }
              onPlayAgain={() => {
                setSession(null);
                setMode('lobby');
              }}
              onRematch={async () => {
                setErrorMsg(null);
                const updated = await requestMatchRematch(session.id);
                setSession(updated);
                if (updated.rematch_session_id) {
                  const nextSess = await fetchSessionById(updated.rematch_session_id);
                  if (nextSess) {
                    setGuessInput('');
                    setSession(nextSess);
                  }
                }
              }}
            />
          )}
        </div>
      )}

      <section className="uni-card p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
          <History className="h-4 w-4 text-purple-600 dark:text-violet-400" />
          <span>{t('lobby.matchHistory')}</span>
        </h2>
        {history.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {t('lobby.noHistory')}
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {history.map((item) => (
              <div
                key={item.id}
                className="uni-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold">{item.player1?.full_name ?? 'Player'}</span>
                  <span className="text-slate-400">{t('lobby.vs')}</span>
                  <span className="font-bold">{item.player2?.full_name ?? 'Player'}</span>
                </div>
                <span className="font-bold text-purple-600 dark:text-violet-300">
                  {item.is_draw
                    ? t('matchResult.draw')
                    : item.winner_id === item.player1_id
                      ? `${t('matchResult.winner')}: ${item.player1?.full_name ?? ''}`
                      : `${t('matchResult.winner')}: ${item.player2?.full_name ?? ''}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
      <InGameChat session={mode === 'multiplayer' ? session : null} />
    </div>
  );
}
