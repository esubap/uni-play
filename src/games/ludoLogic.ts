export type LudoSeat = 0 | 1 | 2 | 3; // 0: Blue (BL), 1: Red (TL), 2: Green (TR), 3: Yellow (BR)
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

export interface LudoCoord {
  r: number;
  c: number;
}

export interface LudoState {
  tokens: Record<string, number[]>;
  active_seats: LudoSeat[];
  seat_users: Record<string, string>;
  captures: Record<string, number>;
  dice: number | null;
  phase: LudoPhase;
  consecutive_sixes: number;
  last_event: LudoEvent;
  rolls_count: number;
}

export interface LudoSeatMeta {
  seat: LudoSeat;
  colorKey: 'blue' | 'red' | 'green' | 'yellow';
  startOffset: number;
  startCoord: LudoCoord;
  arrowCoord: LudoCoord;
  homeCol: LudoCoord[];
  yardSpots: LudoCoord[];
  goalCoord: LudoCoord;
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

export const SAFE_TRACK_INDICES = new Set<number>([1, 9, 14, 22, 27, 35, 40, 48]);

export const LUDO_SEATS: Record<LudoSeat, LudoSeatMeta> = {
  0: {
    seat: 0,
    colorKey: 'blue',
    startOffset: 40,
    startCoord: { r: 13, c: 6 },
    arrowCoord: { r: 14, c: 7 },
    homeCol: [
      { r: 13, c: 7 },
      { r: 12, c: 7 },
      { r: 11, c: 7 },
      { r: 10, c: 7 },
      { r: 9, c: 7 },
    ],
    yardSpots: [
      { r: 10, c: 1 },
      { r: 10, c: 4 },
      { r: 13, c: 1 },
      { r: 13, c: 4 },
    ],
    goalCoord: { r: 8, c: 7 },
  },
  1: {
    seat: 1,
    colorKey: 'red',
    startOffset: 1,
    startCoord: { r: 6, c: 1 },
    arrowCoord: { r: 7, c: 0 },
    homeCol: [
      { r: 7, c: 1 },
      { r: 7, c: 2 },
      { r: 7, c: 3 },
      { r: 7, c: 4 },
      { r: 7, c: 5 },
    ],
    yardSpots: [
      { r: 1, c: 1 },
      { r: 1, c: 4 },
      { r: 4, c: 1 },
      { r: 4, c: 4 },
    ],
    goalCoord: { r: 7, c: 6 },
  },
  2: {
    seat: 2,
    colorKey: 'green',
    startOffset: 14,
    startCoord: { r: 1, c: 8 },
    arrowCoord: { r: 0, c: 7 },
    homeCol: [
      { r: 1, c: 7 },
      { r: 2, c: 7 },
      { r: 3, c: 7 },
      { r: 4, c: 7 },
      { r: 5, c: 7 },
    ],
    yardSpots: [
      { r: 1, c: 10 },
      { r: 1, c: 13 },
      { r: 4, c: 10 },
      { r: 4, c: 13 },
    ],
    goalCoord: { r: 6, c: 7 },
  },
  3: {
    seat: 3,
    colorKey: 'yellow',
    startOffset: 27,
    startCoord: { r: 8, c: 13 },
    arrowCoord: { r: 7, c: 14 },
    homeCol: [
      { r: 7, c: 13 },
      { r: 7, c: 12 },
      { r: 7, c: 11 },
      { r: 7, c: 10 },
      { r: 7, c: 9 },
    ],
    yardSpots: [
      { r: 10, c: 10 },
      { r: 10, c: 13 },
      { r: 13, c: 10 },
      { r: 13, c: 13 },
    ],
    goalCoord: { r: 7, c: 8 },
  },
};

export function getActiveSeatsForCount(playerCount: 2 | 3 | 4): LudoSeat[] {
  if (playerCount === 2) return [0, 2]; // Blue & Green opposite corners (Red & Yellow closed)
  if (playerCount === 3) return [0, 1, 2]; // Blue, Red, Green (Yellow closed)
  return [0, 1, 2, 3]; // All 4 active
}

export function createInitialLudoState(playerCount: 2 | 3 | 4 = 2): LudoState {
  const activeSeats = getActiveSeatsForCount(playerCount);
  const tokens: Record<string, number[]> = {};
  const seatUsers: Record<string, string> = {};
  activeSeats.forEach((seat, idx) => {
    tokens[String(seat)] = [-1, -1, -1, -1];
    seatUsers[String(seat)] = idx === 0 ? 'human' : `bot-${idx}`;
  });
  return {
    tokens,
    active_seats: activeSeats,
    seat_users: seatUsers,
    captures: { '0': 0, '1': 0, '2': 0, '3': 0 },
    dice: null,
    phase: 'roll',
    consecutive_sixes: 0,
    last_event: 'start',
    rolls_count: 0,
  };
}

/** Maps a displayed grid cell (dr, dc) to logical board cell (r, c) so the viewer's seat is bottom-left. */
export function displayToLogicalCoord(dr: number, dc: number, viewerSeat: LudoSeat): LudoCoord {
  if (viewerSeat === 1) return { r: dc, c: 14 - dr }; // 90 deg CCW view
  if (viewerSeat === 2) return { r: 14 - dr, c: 14 - dc }; // 180 deg view
  if (viewerSeat === 3) return { r: 14 - dc, c: dr }; // 90 deg CW view
  return { r: dr, c: dc };
}

export function getGlobalTrackIndex(seat: LudoSeat, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (LUDO_SEATS[seat].startOffset + progress) % 52;
}

export function getTokenCoord(
  seat: LudoSeat,
  tokenIndex: number,
  progress: number
): LudoCoord | null {
  const meta = LUDO_SEATS[seat];
  if (progress === -1) return meta.yardSpots[tokenIndex] ?? null;
  if (progress >= 0 && progress <= 50) {
    const idx = getGlobalTrackIndex(seat, progress);
    return idx !== null ? OUTER_TRACK[idx] : null;
  }
  if (progress >= 51 && progress <= 55) return meta.homeCol[progress - 51] ?? null;
  if (progress === 56) return meta.goalCoord;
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

export function getNextActiveSeat(activeSeats: LudoSeat[], currentSeat: LudoSeat): LudoSeat {
  const idx = activeSeats.indexOf(currentSeat);
  if (idx < 0) return activeSeats[0];
  return activeSeats[(idx + 1) % activeSeats.length];
}

export function applyPracticeDiceRoll(
  state: LudoState,
  seat: LudoSeat
): { nextState: LudoState; nextTurnSeat: LudoSeat } {
  const dice = 1 + Math.floor(Math.random() * 6);
  const rollsCount = state.rolls_count + 1;
  const nextSeat = getNextActiveSeat(state.active_seats, seat);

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
      nextTurnSeat: nextSeat,
    };
  }

  const myTokens = state.tokens[String(seat)] ?? [-1, -1, -1, -1];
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
      nextTurnSeat: nextSeat,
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
    nextTurnSeat: seat,
  };
}

export function applyPracticeLudoMove(
  state: LudoState,
  seat: LudoSeat,
  tokenIndex: number
): { nextState: LudoState; nextTurnSeat: LudoSeat; winnerSeat: LudoSeat | null } {
  const dice = state.dice ?? 0;
  const nextTokens: Record<string, number[]> = {};
  for (const s of state.active_seats) {
    nextTokens[String(s)] = [...(state.tokens[String(s)] ?? [-1, -1, -1, -1])];
  }

  const myTokens = nextTokens[String(seat)];
  const cur = myTokens[tokenIndex];
  const nextPos = cur === -1 ? 0 : cur + dice;
  const leftYard = cur === -1;
  myTokens[tokenIndex] = nextPos;

  let captured = 0;
  if (nextPos >= 0 && nextPos <= 50) {
    const myGlobal = getGlobalTrackIndex(seat, nextPos);
    if (myGlobal !== null && !SAFE_TRACK_INDICES.has(myGlobal)) {
      for (const otherSeat of state.active_seats) {
        if (otherSeat === seat) continue;
        const oppTokens = nextTokens[String(otherSeat)];
        for (let i = 0; i < oppTokens.length; i += 1) {
          const oppGlobal = getGlobalTrackIndex(otherSeat, oppTokens[i]);
          if (oppGlobal !== null && oppGlobal === myGlobal) {
            oppTokens[i] = -1;
            captured += 1;
          }
        }
      }
    }
  }

  const nextCaptures = {
    ...state.captures,
    [String(seat)]: (state.captures[String(seat)] ?? 0) + captured,
  };

  const won = myTokens.every((pos) => pos === 56);
  const reachedHome = nextPos === 56;
  const bonusRoll = !won && (dice === 6 || captured > 0 || reachedHome);
  const nextSeat = getNextActiveSeat(state.active_seats, seat);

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
      ...state,
      tokens: nextTokens,
      captures: nextCaptures,
      dice,
      phase: 'roll',
      consecutive_sixes: bonusRoll && dice === 6 ? state.consecutive_sixes : 0,
      last_event: lastEvent,
    },
    nextTurnSeat: bonusRoll ? seat : nextSeat,
    winnerSeat: won ? seat : null,
  };
}

export function pickBotLudoToken(state: LudoState, botSeat: LudoSeat): number {
  const myTokens = state.tokens[String(botSeat)] ?? [-1, -1, -1, -1];
  const legal = getLegalLudoTokenIndices(myTokens, state.dice);
  if (legal.length === 0) return -1;

  const dice = state.dice ?? 0;
  let bestIdx = legal[0];
  let bestScore = -999;

  for (const idx of legal) {
    const cur = myTokens[idx];
    const nextPos = cur === -1 ? 0 : cur + dice;
    let score = nextPos;

    if (nextPos === 56) score += 200;
    if (cur === -1) score += 120;

    const myGlobal = getGlobalTrackIndex(botSeat, nextPos);
    if (myGlobal !== null) {
      if (SAFE_TRACK_INDICES.has(myGlobal)) {
        score += 45;
      } else {
        const hitsOpponent = state.active_seats.some((otherSeat) => {
          if (otherSeat === botSeat) return false;
          return (state.tokens[String(otherSeat)] ?? []).some(
            (pos) => getGlobalTrackIndex(otherSeat, pos) === myGlobal
          );
        });
        if (hitsOpponent) score += 180;
      }
    }

    if (nextPos >= 51) score += 60;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}
