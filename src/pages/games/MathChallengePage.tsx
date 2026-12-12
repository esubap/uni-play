import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Flag,
  History,
  Loader2,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '@/components/common/UserAvatar';
import { InGameChat } from '@/components/games/InGameChat';
import { MatchCancelledCard } from '@/components/games/MatchCancelledCard';
import { MatchResultPanel } from '@/components/games/MatchResultPanel';
import { MultiplayerLobby } from '@/components/games/MultiplayerLobby';
import {
  generatePracticeMathQuestions,
  type MathAnswerRecord,
  type MathQuestionItem,
} from '@/games/mathChallengeLogic';
import { useAuth } from '@/hooks/useAuth';
import { useSessionQueryJoin } from '@/hooks/useSessionQueryJoin';
import {
  fetchGameMatchHistory,
  fetchMathAnswersForSession,
  fetchMathQuestionsForSession,
  fetchSessionById,
  forfeitMatch,
  requestMatchRematch,
  submitMathAnswer,
  subscribeToGameSession,
  timeoutMathChallenge,
} from '@/services/gameService';
import type { GameResultItem, GameSession } from '@/types';
import { cn } from '@/utils/cn';

type Mode = 'lobby' | 'multiplayer' | 'practice';
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;
const MATCH_DURATION_SECONDS = 60;

function formatMathPrompt(prompt: string): string {
  return prompt
    .replace(/â\^'|âˆ’|−/g, '-')
    .replace(/Ã—|×/g, '*')
    .replace(/Ã·|÷/g, '/');
}

export function MathChallengePage() {
  const { t } = useTranslation();
  const { user, profile, refreshProfile } = useAuth();

  const [mode, setMode] = useState<Mode>('lobby');
  const [session, setSession] = useState<GameSession | null>(null);
  const [history, setHistory] = useState<GameResultItem[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyAnswer, setBusyAnswer] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION_SECONDS);
  const [timedOut, setTimedOut] = useState(false);
  const timeoutCalledRef = useRef(false);

  // Multiplayer math questions & answers
  const [mpQuestions, setMpQuestions] = useState<MathQuestionItem[]>([]);
  const [mpAnswers, setMpAnswers] = useState<MathAnswerRecord[]>([]);

  // Practice mode state
  const [practiceQuestions, setPracticeQuestions] = useState<
    Array<MathQuestionItem & { correct_index: number }>
  >([]);
  const [practiceHumanAnswers, setPracticeHumanAnswers] = useState<number[]>([]);
  const [practiceBotAnswers, setPracticeBotAnswers] = useState<number[]>([]);
  const [practiceStartTime, setPracticeStartTime] = useState(Date.now());
  const [practiceEndTime, setPracticeEndTime] = useState<number | null>(null);

  const loadHistory = useCallback(async () => {
    const items = await fetchGameMatchHistory('math-challenge', user?.id, 6);
    setHistory(items);
  }, [user?.id]);

  const handleQueryJoined = useCallback((joined: GameSession) => {
    setMpQuestions([]);
    setMpAnswers([]);
    setSession(joined);
    setMode('multiplayer');
  }, []);
  useSessionQueryJoin('math-challenge', handleQueryJoined);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const loadMpMathData = useCallback(async (sessionId: string) => {
    try {
      const [questions, answers] = await Promise.all([
        fetchMathQuestionsForSession(sessionId),
        fetchMathAnswersForSession(sessionId),
      ]);
      setMpQuestions(questions);
      setMpAnswers(answers);
    } catch {
      // Ignore until player joins active session
    }
  }, []);

  useEffect(() => {
    if (mode !== 'multiplayer' || !session?.id) return;
    if (session.status === 'active' || session.status === 'completed') {
      void loadMpMathData(session.id);
    }
  }, [loadMpMathData, mode, session?.id, session?.status]);

  useEffect(() => {
    if (mode !== 'multiplayer' || !session?.id) return;
    const unsubscribe = subscribeToGameSession(session.id, (updated) => {
      setSession(updated);
      if (updated.status === 'active' || updated.status === 'completed') {
        void loadMpMathData(updated.id);
      }
      if (updated.status === 'completed') {
        void loadHistory();
        void refreshProfile();
      }
      if (updated.rematch_session_id) {
        void fetchSessionById(updated.rematch_session_id).then((nextSess) => {
          if (nextSess) {
            setMpQuestions([]);
            setMpAnswers([]);
            setSession(nextSess);
          }
        });
      }
    });
    return unsubscribe;
  }, [loadHistory, loadMpMathData, mode, refreshProfile, session?.id]);

  const startPractice = () => {
    setErrorMsg(null);
    const qs = generatePracticeMathQuestions();
    setPracticeQuestions(qs);
    setPracticeHumanAnswers([]);
    setPracticeBotAnswers([]);
    setPracticeStartTime(Date.now());
    setPracticeEndTime(null);
    setTimeLeft(MATCH_DURATION_SECONDS);
    setTimedOut(false);
    timeoutCalledRef.current = false;
    setMode('practice');
  };

  const handlePracticeChoice = (selectedIdx: number) => {
    if (practiceHumanAnswers.length >= 10) return;
    const qIndex = practiceHumanAnswers.length;
    const q = practiceQuestions[qIndex];
    if (!q) return;

    const botCorrect = Math.random() < 0.72;
    const wrongIndices = [0, 1, 2, 3].filter((i) => i !== q.correct_index);
    const botIdx = botCorrect
      ? q.correct_index
      : wrongIndices[Math.floor(Math.random() * wrongIndices.length)];

    const nextHuman = [...practiceHumanAnswers, selectedIdx];
    const nextBot = [...practiceBotAnswers, botIdx];
    setPracticeHumanAnswers(nextHuman);
    setPracticeBotAnswers(nextBot);

    if (nextHuman.length === 10) {
      setPracticeEndTime(Date.now());
    }
  };

  const handleMpChoice = async (questionIndex: number, selectedIdx: number) => {
    if (!session || !user || busyAnswer || session.status !== 'active') return;
    setBusyAnswer(true);
    setErrorMsg(null);
    try {
      const updated = await submitMathAnswer(session.id, questionIndex, selectedIdx);
      setSession(updated);
      await loadMpMathData(session.id);
      if (updated.status === 'completed') {
        void loadHistory();
        void refreshProfile();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusyAnswer(false);
    }
  };

  const handleCopyCode = async () => {
    if (!session?.room_code) return;
    await navigator.clipboard.writeText(session.room_code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const humanName = profile?.full_name ?? t('lobby.guestName');
  const isP1 = session?.player1_id === user?.id;
  const myMpAnswers = mpAnswers.filter((a) => a.user_id === user?.id);
  const myAnsweredCount = myMpAnswers.length;
  const currentMpQuestion =
    myAnsweredCount < 10 ? mpQuestions[myAnsweredCount] ?? null : null;

  const mpP1Answered = (session?.state?.p1_answered as number | undefined) ?? 0;
  const mpP2Answered = (session?.state?.p2_answered as number | undefined) ?? 0;
  const mpP1Score = (session?.state?.p1_score as number | undefined) ?? 0;
  const mpP2Score = (session?.state?.p2_score as number | undefined) ?? 0;
  const opponentAnsweredCount = isP1 ? mpP2Answered : mpP1Answered;
  const opponentName = isP1
    ? (session?.player2?.full_name ?? 'Opponent')
    : (session?.player1?.full_name ?? 'Opponent');

  const practiceDone = mode === 'practice' && practiceHumanAnswers.length === 10;
  const practiceHumanScore = practiceQuestions.reduce(
    (sum, q, idx) => sum + (practiceHumanAnswers[idx] === q.correct_index ? 1 : 0),
    0
  );
  const practiceBotScore = practiceQuestions.reduce(
    (sum, q, idx) => sum + (practiceBotAnswers[idx] === q.correct_index ? 1 : 0),
    0
  );

  const currentPracticeQ =
    mode === 'practice' && !practiceDone
      ? practiceQuestions[practiceHumanAnswers.length] ?? null
      : null;

  const isPlayingActiveTimer =
    (mode === 'practice' && !practiceDone) ||
    (mode === 'multiplayer' &&
      session?.status === 'active' &&
      myAnsweredCount < 10 &&
      mpQuestions.length > 0 &&
      !timedOut);

  // Reset 60s countdown whenever a new multiplayer active session starts
  useEffect(() => {
    if (mode === 'multiplayer' && session?.id && session.status === 'active') {
      setTimeLeft(MATCH_DURATION_SECONDS);
      setTimedOut(false);
      timeoutCalledRef.current = false;
    }
  }, [mode, session?.id, session?.status]);

  // 60s -> 0s countdown tick
  useEffect(() => {
    if (!isPlayingActiveTimer) return;
    const interval = window.setInterval(() => {
      setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isPlayingActiveTimer]);

  // Auto-finish with remaining questions marked unanswered (-1) when countdown reaches 0
  useEffect(() => {
    if (timeLeft > 0) return;

    if (mode === 'practice' && !practiceDone && practiceQuestions.length === 10) {
      setTimedOut(true);
      const remaining = 10 - practiceHumanAnswers.length;
      if (remaining > 0) {
        setPracticeHumanAnswers((prev) => [...prev, ...Array(remaining).fill(-1)]);
        setPracticeBotAnswers((prev) => {
          const extra = practiceQuestions.slice(prev.length).map((q) => {
            const botCorrect = Math.random() < 0.72;
            if (botCorrect) return q.correct_index;
            const wrongs = [0, 1, 2, 3].filter((i) => i !== q.correct_index);
            return wrongs[Math.floor(Math.random() * wrongs.length)];
          });
          return [...prev, ...extra];
        });
      }
      setPracticeEndTime(Date.now());
      return;
    }

    if (
      mode === 'multiplayer' &&
      session?.status === 'active' &&
      myAnsweredCount < 10 &&
      mpQuestions.length > 0 &&
      !timeoutCalledRef.current
    ) {
      timeoutCalledRef.current = true;
      setTimedOut(true);
      setBusyAnswer(true);
      void timeoutMathChallenge(session.id)
        .then(async (updated) => {
          setSession(updated);
          await loadMpMathData(session.id);
          if (updated.status === 'completed') {
            void loadHistory();
            void refreshProfile();
          }
        })
        .catch((err) => {
          setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
        })
        .finally(() => {
          setBusyAnswer(false);
        });
    }
  }, [
    loadHistory,
    loadMpMathData,
    mode,
    mpQuestions.length,
    myAnsweredCount,
    practiceDone,
    practiceHumanAnswers.length,
    practiceQuestions,
    refreshProfile,
    session?.id,
    session?.status,
    t,
    timeLeft,
  ]);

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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 via-violet-600 to-blue-600 text-white shadow-sm">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
                {t('games.catalog.mathChallenge.title')}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t('games.catalog.mathChallenge.rules')}
              </p>
            </div>
          </div>
        </div>

        {mode !== 'lobby' && (
          <button
            type="button"
            onClick={() => {
              setSession(null);
              setMpQuestions([]);
              setMpAnswers([]);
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
          gameSlug="math-challenge"
          onSessionJoined={(joined) => {
            setMpQuestions([]);
            setMpAnswers([]);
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
                setMpQuestions([]);
                setMpAnswers([]);
                setMode('lobby');
              }}
            />
          )}

          {/* Player Header */}
          {(mode === 'practice' || (session && session.player2 && session.status !== 'abandoned')) && (
            <div className="uni-card grid grid-cols-3 items-center gap-3 p-4">
              <div className="flex items-center gap-3">
                <UserAvatar
                  name={mode === 'practice' ? humanName : (session?.player1?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? profile?.avatar_url : session?.player1?.avatar_url}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? humanName : session?.player1?.full_name}
                  </p>
                  <p className="text-xs font-semibold text-purple-600 dark:text-violet-300">
                    {mode === 'practice'
                      ? `${practiceHumanAnswers.length} / 10`
                      : `${mpP1Answered} / 10`}
                  </p>
                </div>
              </div>

              <div className="text-center">
                <span className="inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-navy-800 dark:text-slate-200">
                  {mode === 'practice'
                    ? practiceDone
                      ? t('matchResult.title')
                      : t('math.questionProgress', {
                          current: practiceHumanAnswers.length + 1,
                          total: 10,
                        })
                    : session?.status === 'completed'
                      ? t('matchResult.title')
                      : t('math.questionProgress', {
                          current: Math.min(10, myAnsweredCount + 1),
                          total: 10,
                        })}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 text-right">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {mode === 'practice' ? t('lobby.botName') : session?.player2?.full_name}
                  </p>
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-300">
                    {mode === 'practice'
                      ? `${practiceBotAnswers.length} / 10`
                      : `${mpP2Answered} / 10`}
                  </p>
                </div>
                <UserAvatar
                  name={mode === 'practice' ? t('lobby.botName') : (session?.player2?.full_name ?? 'Player')}
                  avatarUrl={mode === 'practice' ? null : session?.player2?.avatar_url}
                  size="md"
                />
              </div>
            </div>
          )}

          {/* Active Question Card (Practice or Multiplayer) */}
          {((mode === 'practice' && currentPracticeQ) ||
            (mode === 'multiplayer' && session?.status === 'active' && currentMpQuestion)) && (
            <div className="uni-card mx-auto max-w-xl space-y-6 p-6 sm:p-8">
              {(() => {
                const activeQ =
                  mode === 'practice' ? currentPracticeQ! : currentMpQuestion!;
                return (
                  <>
                    <div className="space-y-2 text-center">
                      <div className="flex items-center justify-between gap-2 text-xs font-bold">
                        <span className="uppercase tracking-wider text-purple-600 dark:text-violet-400">
                          {t('math.questionProgress', {
                            current: activeQ.question_index,
                            total: 10,
                          })}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold tabular-nums transition-colors',
                            timeLeft <= 8
                              ? 'animate-pulse bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                              : timeLeft <= 15
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                : 'bg-purple-100 text-purple-700 dark:bg-violet-500/20 dark:text-violet-200'
                          )}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          <span>
                            {t('math.timeRemaining')}: {timeLeft}s
                          </span>
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-navy-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-purple-600 to-blue-600 transition-all"
                          style={{ width: `${(activeQ.question_index / 10) * 100}%` }}
                        />
                      </div>
                      <h2 className="py-3 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
                        {formatMathPrompt(activeQ.prompt)}
                      </h2>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {activeQ.options.map((optValue, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={busyAnswer}
                          onClick={() =>
                            mode === 'practice'
                              ? handlePracticeChoice(idx)
                              : void handleMpChoice(activeQ.question_index, idx)
                          }
                          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-left text-base font-bold text-slate-900 transition-all hover:-translate-y-0.5 hover:border-purple-500 hover:bg-purple-50 hover:shadow-glow disabled:opacity-60 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:hover:border-violet-400 dark:hover:bg-navy-700"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-blue-600 text-xs font-extrabold text-white">
                            {OPTION_LETTERS[idx]}
                          </span>
                          <span>{optValue}</span>
                        </button>
                      ))}
                    </div>
                  </>
                );
              })()}

              {mode === 'multiplayer' && session?.status === 'active' && (
                <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs dark:border-navy-700">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('math.opponentProgress', {
                      name: opponentName,
                      done: opponentAnsweredCount,
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => void forfeitMatch(session.id).then(setSession)}
                    className="inline-flex items-center gap-1 font-semibold text-rose-600 hover:underline dark:text-rose-400"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{t('lobby.forfeitMatch')}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Waiting for opponent to finish all 10 questions */}
          {mode === 'multiplayer' &&
            session?.status === 'active' &&
            myAnsweredCount >= 10 && (
              <div className="uni-card mx-auto max-w-xl p-8 text-center">
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-purple-600 dark:text-violet-400" />
                <p className="mt-4 text-sm font-bold text-slate-900 dark:text-white">
                  {t(timedOut ? 'math.timeoutWaiting' : 'math.waitingOpponentFinish', {
                    name: opponentName,
                    done: opponentAnsweredCount,
                  })}
                </p>
              </div>
            )}

          {/* PRACTICE RESULT + ANSWER REVIEW */}
          {practiceDone && (
            <>
              <MatchResultPanel
                player1={{
                  id: user?.id ?? 'human',
                  fullName: humanName,
                  username: profile?.username,
                  avatarUrl: profile?.avatar_url,
                  statLabel: t('math.scoreStat'),
                  statValue: `${t('math.correctCount', { count: practiceHumanScore })} · ${t('math.incorrectCount', { count: 10 - practiceHumanScore })}`,
                }}
                player2={{
                  id: 'bot',
                  fullName: t('lobby.botName'),
                  statLabel: t('math.scoreStat'),
                  statValue: `${t('math.correctCount', { count: practiceBotScore })} · ${t('math.incorrectCount', { count: 10 - practiceBotScore })}`,
                }}
                winnerId={
                  practiceHumanScore > practiceBotScore
                    ? (user?.id ?? 'human')
                    : practiceBotScore > practiceHumanScore
                      ? 'bot'
                      : null
                }
                isDraw={practiceHumanScore === practiceBotScore}
                matchDateIso={new Date().toISOString()}
                durationSeconds={
                  practiceEndTime ? Math.round((practiceEndTime - practiceStartTime) / 1000) : 0
                }
                detailsSummary={`${humanName}: ${practiceHumanScore}/10 — ${t('lobby.botName')}: ${practiceBotScore}/10`}
                onPlayAgain={startPractice}
                onRematch={startPractice}
              />

              <section className="uni-card p-6">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {t('math.reviewTitle')}
                </h2>
                <div className="mt-4 space-y-2.5">
                  {practiceQuestions.map((q, idx) => {
                    const userPick = practiceHumanAnswers[idx];
                    const isRight = userPick === q.correct_index;
                    return (
                      <div
                        key={q.question_index}
                        className="uni-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          {isRight ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                          ) : (
                            <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
                          )}
                          <span className="font-bold text-slate-900 dark:text-white">
                            {q.question_index}. {formatMathPrompt(q.prompt)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <span>
                            {t('math.yourAnswer')}:{' '}
                            {userPick === undefined || userPick < 0 ? (
                              <strong className="text-amber-600 dark:text-amber-300">
                                {t('math.unanswered')}
                              </strong>
                            ) : (
                              <strong>
                                {OPTION_LETTERS[userPick]}) {q.options[userPick]}
                              </strong>
                            )}
                          </span>
                          <span className="text-emerald-700 dark:text-emerald-300">
                            {t('math.correctAnswer')}:{' '}
                            <strong>
                              {OPTION_LETTERS[q.correct_index]}) {q.options[q.correct_index]}
                            </strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* MULTIPLAYER RESULT + ANSWER REVIEW */}
          {mode === 'multiplayer' &&
            session?.status === 'completed' &&
            session.player1 &&
            session.player2 && (
              <>
                <MatchResultPanel
                  isMultiplayer
                  player1={{
                    id: session.player1.id,
                    fullName: session.player1.full_name,
                    username: session.player1.username,
                    avatarUrl: session.player1.avatar_url,
                    statLabel: t('math.scoreStat'),
                    statValue: `${t('math.correctCount', { count: mpP1Score })} · ${t('math.incorrectCount', { count: 10 - mpP1Score })}`,
                  }}
                  player2={{
                    id: session.player2.id,
                    fullName: session.player2.full_name,
                    username: session.player2.username,
                    avatarUrl: session.player2.avatar_url,
                    statLabel: t('math.scoreStat'),
                    statValue: `${t('math.correctCount', { count: mpP2Score })} · ${t('math.incorrectCount', { count: 10 - mpP2Score })}`,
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
                  detailsSummary={`${session.player1.full_name}: ${mpP1Score}/10 — ${session.player2.full_name}: ${mpP2Score}/10`}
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
                        setMpQuestions([]);
                        setMpAnswers([]);
                        setSession(nextSess);
                      }
                    }
                  }}
                />

                {mpQuestions.length > 0 && (
                  <section className="uni-card p-6">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {t('math.reviewTitle')}
                    </h2>
                    <div className="mt-4 space-y-2.5">
                      {mpQuestions.map((q) => {
                        const myAns = mpAnswers.find(
                          (a) => a.user_id === user?.id && a.question_index === q.question_index
                        );
                        const oppId = isP1 ? session.player2_id : session.player1_id;
                        const oppAns = mpAnswers.find(
                          (a) => a.user_id === oppId && a.question_index === q.question_index
                        );
                        const correctIdx = q.correct_index ?? 0;

                        return (
                          <div
                            key={q.question_index}
                            className="uni-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                          >
                            <div className="flex items-center gap-2.5">
                              {myAns?.is_correct ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                              ) : (
                                <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
                              )}
                              <span className="font-bold text-slate-900 dark:text-white">
                                {q.question_index}. {formatMathPrompt(q.prompt)}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                              {myAns && (
                                <span>
                                  {t('math.yourAnswer')}:{' '}
                                  {myAns.selected_index < 0 ? (
                                    <strong className="text-amber-600 dark:text-amber-300">
                                      {t('math.unanswered')}
                                    </strong>
                                  ) : (
                                    <strong>
                                      {OPTION_LETTERS[myAns.selected_index]}){' '}
                                      {q.options[myAns.selected_index]}
                                    </strong>
                                  )}
                                </span>
                              )}
                              {oppAns && (
                                <span className="text-slate-500 dark:text-slate-400">
                                  {t('math.opponentAnswer', { name: opponentName })}:{' '}
                                  {oppAns.selected_index < 0 ? (
                                    <strong className="text-amber-600 dark:text-amber-300">
                                      {t('math.unanswered')}
                                    </strong>
                                  ) : (
                                    <strong>
                                      {OPTION_LETTERS[oppAns.selected_index]}){' '}
                                      {q.options[oppAns.selected_index]}
                                    </strong>
                                  )}
                                </span>
                              )}
                              <span className="text-emerald-700 dark:text-emerald-300">
                                {t('math.correctAnswer')}:{' '}
                                <strong>
                                  {OPTION_LETTERS[correctIdx]}) {q.options[correctIdx]}
                                </strong>
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </>
            )}
        </div>
      )}

      {/* Match History */}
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
                  <span className="font-bold">
                    {item.player1?.full_name ?? 'Player'} ({item.player1_score}/10)
                  </span>
                  <span className="text-slate-400">{t('lobby.vs')}</span>
                  <span className="font-bold">
                    {item.player2?.full_name ?? 'Player'} ({item.player2_score}/10)
                  </span>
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
