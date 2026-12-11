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
 * Generates 10 beginner-friendly mental math questions using 1-digit and 2-digit operands only.
 */
export function generatePracticeMathQuestions(): Array<
  MathQuestionItem & { correct_index: number }
> {
  const ops: MathOperation[] = ['+', '-', '*', '/'];
  const questions: Array<MathQuestionItem & { correct_index: number }> = [];

  for (let idx = 1; idx <= 10; idx += 1) {
    const op = ops[(idx - 1 + randInt(0, 3)) % 4];
    let a = 1;
    let b = 1;
    let answer = 2;
    let prompt = '';

    if (op === '+') {
      const combo = randInt(0, 3);
      if (combo === 0) {
        a = randInt(1, 9);
        b = randInt(1, 9);
      } else if (combo === 1) {
        a = randInt(10, 55);
        b = randInt(1, 9);
      } else if (combo === 2) {
        a = randInt(1, 9);
        b = randInt(10, 55);
      } else {
        a = randInt(10, 49);
        b = randInt(10, 49);
      }
      answer = a + b;
      prompt = `${a} + ${b} = ?`;
    } else if (op === '-') {
      a = randInt(10, 85);
      b = randInt(1, Math.min(a, 45));
      answer = a - b;
      prompt = `${a} - ${b} = ?`;
    } else if (op === '*') {
      const combo = randInt(0, 3);
      if (combo === 0) {
        a = randInt(2, 9);
        b = randInt(2, 9);
      } else if (combo === 1) {
        a = randInt(10, 19);
        b = randInt(2, 8);
      } else if (combo === 2) {
        a = randInt(2, 8);
        b = randInt(10, 19);
      } else {
        a = randInt(10, 15);
        b = randInt(10, 15);
      }
      answer = a * b;
      prompt = `${a} * ${b} = ?`;
    } else {
      b = randInt(2, 9);
      const maxQuotient = Math.max(2, Math.floor(99 / b));
      answer = randInt(1, maxQuotient);
      a = b * answer;
      prompt = `${a} / ${b} = ?`;
    }

    const deltas = [-6, -4, -3, -2, -1, 1, 2, 3, 4, 6, 10, -10];
    const opts = [answer];
    while (opts.length < 4) {
      const candidate = answer + deltas[randInt(0, deltas.length - 1)];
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
