export type LudoPlayer = 'p1' | 'p2';
export type LudoPhase = 'roll' | 'move';
export type LudoEvent =
  | 'start'
  | 'rolled'
  | 'no_moves'
  | 'three_sixes'
  | 'left_yard'
  | 'moved'
  | 'captured'
  | 'home'
  | 'win';

export interface LudoState {
  p1_tokens: number[];
  p2_tokens: number[];
  dice: number | null;
  phase: LudoPhase;
  consecutive_sixes: number;
  last_event: LudoEvent;
  p1_captures: number;
  p2_captures: number;
  rolls_count: number;
}

export interface LudoCoord {
  r: number;
  c: number;
}

// 52-square clockwise outer track around the standard 15x15 Ludo board
export const OUTER_TRACK: LudoCoord[] = [
  // Left arm top row -> right (0..5)
  { r: 6, c: 0 },
  { r: 6, c: 1 },
  { r: 6, c: 2 },
  { r: 6, c: 3 },
  { r: 6, c: 4 },
  { r: 6, c: 5 },
  // Top arm left col -> up (6..11)
  { r: 5, c: 6 },
  { r: 4, c: 6 },
  { r: 3, c: 6 },
  { r: 2, c: 6 },
  { r: 1, c: 6 },
  { r: 0, c: 6 },
  // Top middle (12)
  { r: 0, c: 7 },
  // Top arm right col -> down (13..18)
  { r: 0, c: 8 },
  { r: 1, c: 8 },
  { r: 2, c: 8 },
  { r: 3, c: 8 },
  { r: 4, c: 8 },
  { r: 5, c: 8 },
  // Right arm top row -> right (19..24)
  { r: 6, c: 9 },
  { r: 6, c: 10 },
  { r: 6, c: 11 },
  { r: 6, c: 12 },
  { r: 6, c: 13 },
  { r: 6, c: 14 },
  // Right middle (25)
  { r: 7, c: 14 },
  // Right arm bottom row -> left (26..31)
  { r: 8, c: 14 },
  { r: 8, c: 13 },
  { r: 8, c: 12 },
  { r: 8, c: 11 },
  { r: 8, c: 10 },
  { r: 8, c: 9 },
  // Bottom arm right col -> down (32..37)
  { r: 9, c: 8 },
  { r: 10, c: 8 },
  { r: 11, c: 8 },
  { r: 12, c: 8 },
  { r: 13, c: 8 },
  { r: 14, c: 8 },
  // Bottom middle (38)
  { r: 14, c: 7 },
  // Bottom arm left col -> up (39..44)
  { r: 14, c: 6 },
  { r: 13, c: 6 },
  { r: 12, c: 6 },
  { r: 11, c: 6 },
  { r: 10, c: 6 },
  { r: 9, c: 6 },
  // Left arm bottom row -> left (45..50)
  { r: 8, c: 5 },
  { r: 8, c: 4 },
  { r: 8, c: 3 },
  { r: 8, c: 2 },
  { r: 8, c: 1 },
  { r: 8, c: 0 },
  // Left middle (51)
  { r: 7, c: 0 },
];

export const P1_START_OFFSET = 40; // (13, 6) Bottom-Left start
export const P2_START_OFFSET = 14; // (1, 8) Top-Right start

// 8 Standard safe squares (4 corner Start squares + 4 Star squares)
export const SAFE_TRACK_INDICES = new Set<number>([1, 9, 14, 22, 27, 35, 40, 48]);

export const P1_HOME_COL: LudoCoord[] = [
  { r: 13, c: 7 },
  { r: 12, c: 7 },
  { r: 11, c: 7 },
  { r: 10, c: 7 },
  { r: 9, c: 7 },
];

export const P2_HOME_COL: LudoCoord[] = [
  { r: 1, c: 7 },
  { r: 2, c: 7 },
  { r: 3, c: 7 },
  { r: 4, c: 7 },
  { r: 5, c: 7 },
];

export const P1_YARD_SPOTS: LudoCoord[] = [
  { r: 10, c: 1 },
  { r: 10, c: 4 },
  { r: 13, c: 1 },
  { r: 13, c: 4 },
];

export const P2_YARD_SPOTS: LudoCoord[] = [
  { r: 1, c: 10 },
  { r: 1, c: 13 },
  { r: 4, c: 10 },
  { r: 4, c: 13 },
];

export function createInitialLudoState(): LudoState {
  return {
    p1_tokens: [-1, -1, -1, -1],
    p2_tokens: [-1, -1, -1, -1],
    dice: null,
    phase: 'roll',
    consecutive_sixes: 0,
    last_event: 'start',
    p1_captures: 0,
    p2_captures: 0,
    rolls_count: 0,
  };
}

export function getGlobalTrackIndex(player: LudoPlayer, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  const offset = player === 'p1' ? P1_START_OFFSET : P2_START_OFFSET;
  return (offset + progress) % 52;
}

export function getTokenCoord(
  player: LudoPlayer,
  tokenIndex: number,
  progress: number
): LudoCoord | null {
  if (progress === -1) {
    return (player === 'p1' ? P1_YARD_SPOTS : P2_YARD_SPOTS)[tokenIndex] ?? null;
  }
  if (progress >= 0 && progress <= 50) {
    const idx = getGlobalTrackIndex(player, progress);
    return idx !== null ? OUTER_TRACK[idx] : null;
  }
  if (progress >= 51 && progress <= 55) {
    return (player === 'p1' ? P1_HOME_COL : P2_HOME_COL)[progress - 51] ?? null;
  }
  if (progress === 56) {
    return player === 'p1' ? { r: 8, c: 7 } : { r: 6, c: 7 };
  }
  return null;
}

export function getLegalLudoTokenIndices(tokens: number[], dice: number | null): number[] {
  if (!dice || dice < 1 || dice > 6) return [];
  const legal: number[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const pos = tokens[i];
    if (pos === -1) {
      if (dice === 6) legal.push(i);
    } else if (pos >= 0 && pos < 56 && pos + dice <= 56) {
      legal.push(i);
    }
  }
  return legal;
}

export function applyPracticeDiceRoll(
  state: LudoState,
  player: LudoPlayer
): { nextState: LudoState; nextTurn: LudoPlayer } {
  const dice = 1 + Math.floor(Math.random() * 6);
  const rollsCount = state.rolls_count + 1;
  const opp: LudoPlayer = player === 'p1' ? 'p2' : 'p1';

  if (dice === 6 && state.consecutive_sixes >= 2) {
    return {
      nextState: {
        ...state,
        dice,
        phase: 'roll',
        consecutive_sixes: 0,
        last_event: 'three_sixes',
        rolls_count: rollsCount,
      },
      nextTurn: opp,
    };
  }

  const myTokens = player === 'p1' ? state.p1_tokens : state.p2_tokens;
  const legal = getLegalLudoTokenIndices(myTokens, dice);
  if (legal.length === 0) {
    return {
      nextState: {
        ...state,
        dice,
        phase: 'roll',
        consecutive_sixes: 0,
        last_event: 'no_moves',
        rolls_count: rollsCount,
      },
      nextTurn: opp,
    };
  }

  return {
    nextState: {
      ...state,
      dice,
      phase: 'move',
      consecutive_sixes: dice === 6 ? state.consecutive_sixes + 1 : 0,
      last_event: 'rolled',
      rolls_count: rollsCount,
    },
    nextTurn: player,
  };
}

export function applyPracticeLudoMove(
  state: LudoState,
  player: LudoPlayer,
  tokenIndex: number
): { nextState: LudoState; nextTurn: LudoPlayer; winner: LudoPlayer | null } {
  const dice = state.dice ?? 0;
  const myTokens = [...(player === 'p1' ? state.p1_tokens : state.p2_tokens)];
  const oppTokens = [...(player === 'p1' ? state.p2_tokens : state.p1_tokens)];
  const opp: LudoPlayer = player === 'p1' ? 'p2' : 'p1';

  const cur = myTokens[tokenIndex];
  const nextPos = cur === -1 ? 0 : cur + dice;
  const leftYard = cur === -1;
  myTokens[tokenIndex] = nextPos;

  let captured = 0;
  if (nextPos >= 0 && nextPos <= 50) {
    const myGlobal = getGlobalTrackIndex(player, nextPos);
    if (myGlobal !== null && !SAFE_TRACK_INDICES.has(myGlobal)) {
      for (let i = 0; i < oppTokens.length; i += 1) {
        const oppPos = oppTokens[i];
        const oppGlobal = getGlobalTrackIndex(opp, oppPos);
        if (oppGlobal !== null && oppGlobal === myGlobal) {
          oppTokens[i] = -1;
          captured += 1;
        }
      }
    }
  }

  const p1Tokens = player === 'p1' ? myTokens : oppTokens;
  const p2Tokens = player === 'p2' ? myTokens : oppTokens;
  const p1Captures = state.p1_captures + (player === 'p1' ? captured : 0);
  const p2Captures = state.p2_captures + (player === 'p2' ? captured : 0);

  const won = myTokens.every((pos) => pos === 56);
  const reachedHome = nextPos === 56;
  const bonusRoll = !won && (dice === 6 || captured > 0 || reachedHome);

  const lastEvent: LudoEvent = won
    ? 'win'
    : captured > 0
      ? 'captured'
      : reachedHome
        ? 'home'
        : leftYard
          ? 'left_yard'
          : 'moved';

  return {
    nextState: {
      p1_tokens: p1Tokens,
      p2_tokens: p2Tokens,
      dice,
      phase: 'roll',
      consecutive_sixes: bonusRoll && dice === 6 ? state.consecutive_sixes : 0,
      last_event: lastEvent,
      p1_captures: p1Captures,
      p2_captures: p2Captures,
      rolls_count: state.rolls_count,
    },
    nextTurn: bonusRoll ? player : opp,
    winner: won ? player : null,
  };
}

export function pickBotLudoToken(state: LudoState): number {
  const legal = getLegalLudoTokenIndices(state.p2_tokens, state.dice);
  if (legal.length === 0) return -1;

  const dice = state.dice ?? 0;
  let bestIdx = legal[0];
  let bestScore = -999;

  for (const idx of legal) {
    const cur = state.p2_tokens[idx];
    const nextPos = cur === -1 ? 0 : cur + dice;
    let score = nextPos;

    if (nextPos === 56) score += 200; // Entering Home
    if (cur === -1) score += 120; // Getting a token onto the board

    const myGlobal = getGlobalTrackIndex('p2', nextPos);
    if (myGlobal !== null) {
      if (SAFE_TRACK_INDICES.has(myGlobal)) {
        score += 45;
      } else {
        const hitsOpponent = state.p1_tokens.some(
          (p1Pos) => getGlobalTrackIndex('p1', p1Pos) === myGlobal
        );
        if (hitsOpponent) score += 180;
      }
    }

    if (nextPos >= 51) score += 60; // Safe inside home column
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}
