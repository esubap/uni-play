export type CheckerPiece = 'p1' | 'p1_king' | 'p2' | 'p2_king' | null;
export type CheckerPlayer = 'p1' | 'p2';

export interface CheckerCoord {
  r: number;
  c: number;
}

export interface CheckerMove {
  from: CheckerCoord;
  to: CheckerCoord;
  captured?: CheckerCoord;
}

export function createInitialCheckersBoard(): CheckerPiece[][] {
  const board: CheckerPiece[][] = [];
  for (let r = 0; r < 8; r += 1) {
    const row: CheckerPiece[] = [];
    for (let c = 0; c < 8; c += 1) {
      if ((r + c) % 2 === 1 && r < 3) {
        row.push('p2');
      } else if ((r + c) % 2 === 1 && r > 4) {
        row.push('p1');
      } else {
        row.push(null);
      }
    }
    board.push(row);
  }
  return board;
}

export function getPieceOwner(piece: CheckerPiece): CheckerPlayer | null {
  if (piece === 'p1' || piece === 'p1_king') return 'p1';
  if (piece === 'p2' || piece === 'p2_king') return 'p2';
  return null;
}

export function isKingPiece(piece: CheckerPiece): boolean {
  return piece === 'p1_king' || piece === 'p2_king';
}

const ALL_DIAGONALS: ReadonlyArray<[number, number]> = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/**
 * Play Store / International Checkers (Flying Kings):
 * - Regular men move 1 square forward diagonally, and can capture diagonally in all 4 directions.
 * - Kings slide any number of empty squares diagonally edge-to-edge, and can capture an opponent
 *   piece from a distance along a diagonal, landing on ANY empty square beyond it on that line.
 */
export function getCapturesFromSquare(
  board: CheckerPiece[][],
  r: number,
  c: number
): CheckerMove[] {
  const piece = board[r]?.[c];
  const owner = getPieceOwner(piece);
  if (!piece || !owner) return [];

  const captures: CheckerMove[] = [];
  const king = isKingPiece(piece);

  for (const [dr, dc] of ALL_DIAGONALS) {
    if (!king) {
      const mr = r + dr;
      const mc = c + dc;
      const lr = r + dr * 2;
      const lc = c + dc * 2;
      if (lr < 0 || lr >= 8 || lc < 0 || lc >= 8) continue;

      const middleOwner = getPieceOwner(board[mr][mc]);
      if (middleOwner && middleOwner !== owner && board[lr][lc] === null) {
        captures.push({
          from: { r, c },
          to: { r: lr, c: lc },
          captured: { r: mr, c: mc },
        });
      }
    } else {
      // Flying King capture: scan diagonal until finding first piece
      let cr = r + dr;
      let cc = c + dc;
      let enemyCoord: CheckerCoord | null = null;

      while (cr >= 0 && cr < 8 && cc >= 0 && cc < 8) {
        const cell = board[cr][cc];
        if (cell === null) {
          if (enemyCoord) {
            // Every empty square beyond the captured opponent piece is a legal landing square
            captures.push({
              from: { r, c },
              to: { r: cr, c: cc },
              captured: enemyCoord,
            });
          }
          cr += dr;
          cc += dc;
          continue;
        }

        const cellOwner = getPieceOwner(cell);
        if (cellOwner === owner) {
          // Blocked by own piece
          break;
        }
        if (enemyCoord) {
          // Second enemy piece blocks further sliding along this diagonal
          break;
        }
        enemyCoord = { r: cr, c: cc };
        cr += dr;
        cc += dc;
      }
    }
  }

  return captures;
}

function getQuietMovesFromSquare(
  board: CheckerPiece[][],
  r: number,
  c: number
): CheckerMove[] {
  const piece = board[r]?.[c];
  const owner = getPieceOwner(piece);
  if (!piece || !owner) return [];

  const moves: CheckerMove[] = [];
  const king = isKingPiece(piece);

  if (!king) {
    const forwardRowDir = piece === 'p1' ? -1 : 1;
    for (const dc of [-1, 1]) {
      const nr = r + forwardRowDir;
      const nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] === null) {
        moves.push({ from: { r, c }, to: { r: nr, c: nc } });
      }
    }
  } else {
    // Flying King quiet move: slide any distance diagonally while empty
    for (const [dr, dc] of ALL_DIAGONALS) {
      let nr = r + dr;
      let nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr][nc] === null) {
        moves.push({ from: { r, c }, to: { r: nr, c: nc } });
        nr += dr;
        nc += dc;
      }
    }
  }

  return moves;
}

export function getLegalMovesForPlayer(
  board: CheckerPiece[][],
  player: CheckerPlayer,
  mustJumpFrom?: CheckerCoord | null
): CheckerMove[] {
  if (mustJumpFrom) {
    return getCapturesFromSquare(board, mustJumpFrom.r, mustJumpFrom.c);
  }

  const allCaptures: CheckerMove[] = [];
  const quietMoves: CheckerMove[] = [];

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (getPieceOwner(piece) !== player) continue;

      allCaptures.push(...getCapturesFromSquare(board, r, c));
      quietMoves.push(...getQuietMovesFromSquare(board, r, c));
    }
  }

  // Standard Checkers: captures are mandatory when available
  return allCaptures.length > 0 ? allCaptures : quietMoves;
}

export function applyCheckerMove(
  board: CheckerPiece[][],
  move: CheckerMove
): {
  nextBoard: CheckerPiece[][];
  promoted: boolean;
  canContinueJump: boolean;
  nextMustJumpFrom: CheckerCoord | null;
} {
  const nextBoard = board.map((row) => [...row]);
  const piece = nextBoard[move.from.r][move.from.c];
  nextBoard[move.from.r][move.from.c] = null;

  if (move.captured) {
    nextBoard[move.captured.r][move.captured.c] = null;
  }

  // Check if another capture exists from destination BEFORE crowning a man mid-jump
  let canContinueJump = false;
  let nextMustJumpFrom: CheckerCoord | null = null;
  if (move.captured) {
    nextBoard[move.to.r][move.to.c] = piece;
    const followUps = getCapturesFromSquare(nextBoard, move.to.r, move.to.c);
    if (followUps.length > 0) {
      canContinueJump = true;
      nextMustJumpFrom = move.to;
    }
  }

  let placedPiece = piece;
  let promoted = false;
  if (!canContinueJump) {
    if (piece === 'p1' && move.to.r === 0) {
      placedPiece = 'p1_king';
      promoted = true;
    } else if (piece === 'p2' && move.to.r === 7) {
      placedPiece = 'p2_king';
      promoted = true;
    }
  }

  nextBoard[move.to.r][move.to.c] = placedPiece;

  return { nextBoard, promoted, canContinueJump, nextMustJumpFrom };
}

export function countPieces(board: CheckerPiece[][]): { p1: number; p2: number } {
  let p1 = 0;
  let p2 = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const owner = getPieceOwner(board[r][c]);
      if (owner === 'p1') p1 += 1;
      if (owner === 'p2') p2 += 1;
    }
  }
  return { p1, p2 };
}

export function checkCheckersWinner(
  board: CheckerPiece[][],
  nextPlayer: CheckerPlayer
): CheckerPlayer | null {
  const counts = countPieces(board);
  if (counts.p1 === 0) return 'p2';
  if (counts.p2 === 0) return 'p1';
  const legal = getLegalMovesForPlayer(board, nextPlayer);
  if (legal.length === 0) {
    return nextPlayer === 'p1' ? 'p2' : 'p1';
  }
  return null;
}

function evaluateBoardHeuristic(board: CheckerPiece[][]): number {
  let score = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const p = board[r][c];
      if (p === 'p2') score += 10 + r * 0.4;
      else if (p === 'p2_king') score += 26;
      else if (p === 'p1') score -= 10 + (7 - r) * 0.4;
      else if (p === 'p1_king') score -= 26;
    }
  }
  return score;
}

export function pickBotCheckerMove(
  board: CheckerPiece[][],
  mustJumpFrom?: CheckerCoord | null
): CheckerMove | null {
  const moves = getLegalMovesForPlayer(board, 'p2', mustJumpFrom);
  if (moves.length === 0) return null;

  let bestScore = -Infinity;
  let bestMoves: CheckerMove[] = [];

  for (const move of moves) {
    const res = applyCheckerMove(board, move);
    let score = evaluateBoardHeuristic(res.nextBoard);
    if (res.canContinueJump) score += 14;
    if (res.promoted) score += 12;

    // Penalize moving into an immediate capture
    if (!res.canContinueJump) {
      const opponentMoves = getLegalMovesForPlayer(res.nextBoard, 'p1');
      if (opponentMoves.some((m) => Boolean(m.captured))) {
        score -= 11;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}
