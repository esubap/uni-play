export type MathOperation = '+' | '-' | '*' | '/';

export interface MathQuestionItem {
  question_index: number;
  prompt: string;
  operation: MathOperation;
  options: number[];
  correct_index: number | null;
}

export interface MathAnswerRecord {
  question_index: number;
  user_id: string;
  selected_index: number;
  is_correct: boolean;
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates 10 competitive mental math questions:
 * - Addition & Subtraction: strictly 2-digit (+ or -) 2-digit
 * - Multiplication & Division: 2-digit (* or /) 1-digit or 2-digit (exact integer division)
 * - Tricky nearby choices where 2-4 options share the exact same last digit
 */
export function generatePracticeMathQuestions(): Array<
  MathQuestionItem & { correct_index: number }
> {
  const ops: MathOperation[] = ['+', '-', '*', '/'];
  const questions: Array<MathQuestionItem & { correct_index: number }> = [];

  for (let idx = 1; idx <= 10; idx += 1) {
    const op = ops[(idx - 1 + randInt(0, 3)) % 4];
    let a = 12;
    let b = 12;
    let answer = 24;
    let prompt = '';

    if (op === '+') {
      a = randInt(12, 89);
      b = randInt(12, 89);
      answer = a + b;
      prompt = `${a} + ${b} = ?`;
    } else if (op === '-') {
      a = randInt(25, 98);
      b = randInt(11, a - 1);
      answer = a - b;
      prompt = `${a} - ${b} = ?`;
    } else if (op === '*') {
      const combo = randInt(0, 2);
      if (combo === 0) {
        a = randInt(12, 49);
        b = randInt(3, 9);
      } else if (combo === 1) {
        a = randInt(3, 9);
        b = randInt(12, 49);
      } else {
        a = randInt(11, 25);
        b = randInt(11, 22);
      }
      answer = a * b;
      prompt = `${a} * ${b} = ?`;
    } else {
      const combo = randInt(0, 1);
      if (combo === 0) {
        b = randInt(2, 9);
        const minQ = Math.max(2, Math.ceil(12 / b));
        const maxQ = Math.max(minQ, Math.floor(99 / b));
        answer = randInt(minQ, maxQ);
        a = b * answer;
      } else {
        b = randInt(11, 45);
        const maxQ = Math.max(2, Math.floor(99 / b));
        answer = randInt(2, maxQ);
        a = b * answer;
      }
      prompt = `${a} / ${b} = ?`;
    }

    const sameTarget = [1, 2, 2, 3, 3, 3][randInt(0, 5)];
    const samePool = shuffleArray([-20, -10, 10, 20, -30, 30, 40, 50]);
    const closePool = shuffleArray([-2, 2, -1, 1, -4, 4, -3, 3, -10, 10, 20, 30]);

    const opts = [answer];
    let sameAdded = 0;
    for (const delta of samePool) {
      if (sameAdded >= sameTarget || opts.length >= 4) break;
      const candidate = answer + delta;
      if (candidate >= 0 && !opts.includes(candidate)) {
        opts.push(candidate);
        sameAdded += 1;
      }
    }
    for (const delta of closePool) {
      if (opts.length >= 4) break;
      const candidate = answer + delta;
      if (candidate >= 0 && !opts.includes(candidate)) {
        opts.push(candidate);
      }
    }

    const shuffled = shuffleArray(opts);
    const correctIndex = shuffled.indexOf(answer);

    questions.push({
      question_index: idx,
      prompt,
      operation: op,
      options: shuffled,
      correct_index: correctIndex,
    });
  }

  return questions;
}
