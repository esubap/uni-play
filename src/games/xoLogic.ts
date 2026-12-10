export type XoCell = 'X' | 'O' | null;

export const XO_WIN_LINES: number[][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function evaluateXoBoard(board: XoCell[]): {
  winner: 'X' | 'O' | null;
  winningLine: number[] | null;
  isDraw: boolean;
} {
  for (const line of XO_WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], winningLine: line, isDraw: false };
    }
  }
  const isDraw = board.every((cell) => cell !== null);
  return { winner: null, winningLine: null, isDraw };
}

export function pickBotXoMove(board: XoCell[], botMark: 'X' | 'O' = 'O'): number {
  const humanMark = botMark === 'O' ? 'X' : 'O';
  const emptyIndices = board
    .map((cell, idx) => (cell === null ? idx : -1))
    .filter((idx) => idx !== -1);

  if (emptyIndices.length === 0) return -1;

  // 1. Win if possible
  for (const idx of emptyIndices) {
    const copy = [...board];
    copy[idx] = botMark;
    if (evaluateXoBoard(copy).winner === botMark) return idx;
  }

  // 2. Block human win
  for (const idx of emptyIndices) {
    const copy = [...board];
    copy[idx] = humanMark;
    if (evaluateXoBoard(copy).winner === humanMark) return idx;
  }

  // 3. Center, then corners, then edges
  if (board[4] === null) return 4;
  const corners = [0, 2, 6, 8].filter((i) => board[i] === null);
  if (corners.length > 0) return corners[Math.floor(Math.random() * corners.length)];
  return emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
}
