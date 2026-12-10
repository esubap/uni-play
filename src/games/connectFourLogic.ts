export type C4Cell = 'P1' | 'P2' | null;

export const C4_ROWS = 6;
export const C4_COLS = 7;

export function createEmptyC4Board(): C4Cell[] {
  return Array<C4Cell>(C4_ROWS * C4_COLS).fill(null);
}

export function getLowestEmptyRow(board: C4Cell[], col: number): number {
  if (col < 0 || col >= C4_COLS) return -1;
  for (let r = C4_ROWS - 1; r >= 0; r -= 1) {
    if (board[r * C4_COLS + col] === null) return r;
  }
  return -1;
}

export function evaluateC4Board(board: C4Cell[]): {
  winner: 'P1' | 'P2' | null;
  winningCells: number[] | null;
  isDraw: boolean;
} {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (let r = 0; r < C4_ROWS; r += 1) {
    for (let c = 0; c < C4_COLS; c += 1) {
      const mark = board[r * C4_COLS + c];
      if (!mark) continue;

      for (const [dr, dc] of dirs) {
        const cells = [r * C4_COLS + c];
        let matched = true;
        for (let k = 1; k < 4; k += 1) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (
            nr < 0 ||
            nr >= C4_ROWS ||
            nc < 0 ||
            nc >= C4_COLS ||
            board[nr * C4_COLS + nc] !== mark
          ) {
            matched = false;
            break;
          }
          cells.push(nr * C4_COLS + nc);
        }
        if (matched) {
          return { winner: mark, winningCells: cells, isDraw: false };
        }
      }
    }
  }

  const isDraw = board.every((cell) => cell !== null);
  return { winner: null, winningCells: null, isDraw };
}

export function pickBotC4Column(board: C4Cell[], botMark: 'P1' | 'P2' = 'P2'): number {
  const humanMark = botMark === 'P2' ? 'P1' : 'P2';
  const validCols = Array.from({ length: C4_COLS }, (_, col) => col).filter(
    (col) => getLowestEmptyRow(board, col) !== -1
  );
  if (validCols.length === 0) return -1;

  // Win if possible
  for (const col of validCols) {
    const row = getLowestEmptyRow(board, col);
    const copy = [...board];
    copy[row * C4_COLS + col] = botMark;
    if (evaluateC4Board(copy).winner === botMark) return col;
  }

  // Block human win
  for (const col of validCols) {
    const row = getLowestEmptyRow(board, col);
    const copy = [...board];
    copy[row * C4_COLS + col] = humanMark;
    if (evaluateC4Board(copy).winner === humanMark) return col;
  }

  // Prefer center columns
  const preferredOrder = [3, 2, 4, 1, 5, 0, 6];
  for (const col of preferredOrder) {
    if (validCols.includes(col)) return col;
  }
  return validCols[0];
}
