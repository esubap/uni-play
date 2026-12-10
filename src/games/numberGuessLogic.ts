export type GuessHint = 'too_low' | 'too_high' | 'correct';

export function generateTwoDigitSecret(): number {
  // Strictly 1-digit or 2-digit number: 1..99 (never above 99)
  return 1 + Math.floor(Math.random() * 99);
}

export function isValidTwoDigitGuess(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 99;
}

export function evaluateGuess(guess: number, secret: number): GuessHint {
  if (guess === secret) return 'correct';
  return guess < secret ? 'too_low' : 'too_high';
}

export function pickBotTwoDigitGuess(minHint: number, maxHint: number): number {
  const lo = Math.max(1, minHint);
  const hi = Math.min(99, maxHint);
  if (lo >= hi) return lo;
  // Binary search midpoint with slight randomness for natural play
  const mid = Math.floor((lo + hi) / 2);
  const offset = hi - lo > 4 ? Math.floor(Math.random() * 3) - 1 : 0;
  return Math.max(lo, Math.min(hi, mid + offset));
}
