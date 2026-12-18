import type { RealtimeChannel } from '@supabase/supabase-js';
import { AuthServiceError } from '@/services/authService';
import { supabase } from '@/services/supabase';
import type {
  GameResultItem,
  GameSession,
  GameSlug,
  LeaderboardEntry,
  LeaderboardTimeframe,
  RpsChoice,
  UserProfile,
} from '@/types';
import type { MathAnswerRecord, MathQuestionItem } from '@/games/mathChallengeLogic';

function requireClient() {
  if (!supabase) {
    throw new AuthServiceError('supabaseNotConfigured');
  }
  return supabase;
}

export async function hydrateSessionPlayers(session: GameSession): Promise<GameSession> {
  if (!supabase) return session;
  const ids = [
    session.player1_id,
    session.player2_id,
    session.player3_id,
    session.player4_id,
  ].filter(Boolean) as string[];
  if (ids.length === 0) return session;

  const { data } = await supabase.from('profiles').select('*').in('id', ids);
  const map = new Map<string, UserProfile>();
  for (const row of (data ?? []) as UserProfile[]) {
    map.set(row.id, row);
  }

  return {
    ...session,
    player1: map.get(session.player1_id) ?? null,
    player2: session.player2_id ? (map.get(session.player2_id) ?? null) : null,
    player3: session.player3_id ? (map.get(session.player3_id) ?? null) : null,
    player4: session.player4_id ? (map.get(session.player4_id) ?? null) : null,
  };
}

export async function fetchOpenRooms(gameSlug: GameSlug): Promise<GameSession[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('game_sessions')
    .select('*')
    .eq('game_slug', gameSlug)
    .eq('status', 'waiting')
    .order('created_at', { ascending: false })
    .limit(12);

  if (error || !data) return [];
  return Promise.all((data as GameSession[]).map(hydrateSessionPlayers));
}

export async function fetchMyActiveSessions(
  userId: string,
  gameSlug?: GameSlug
): Promise<GameSession[]> {
  if (!supabase) return [];
  let query = supabase
    .from('game_sessions')
    .select('*')
    .eq('status', 'active')
    .or(
      `player1_id.eq.${userId},player2_id.eq.${userId},player3_id.eq.${userId},player4_id.eq.${userId}`
    )
    .order('updated_at', { ascending: false })
    .limit(6);

  if (gameSlug) {
    query = query.eq('game_slug', gameSlug);
  }

  const { data, error } = await query;
  if (error || !data) return [];
  return Promise.all((data as GameSession[]).map(hydrateSessionPlayers));
}

export async function fetchSessionById(sessionId: string): Promise<GameSession | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('game_sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle();

  if (error || !data) return null;
  return hydrateSessionPlayers(data as GameSession);
}

export async function createMultiplayerSession(
  gameSlug: GameSlug,
  config: Record<string, unknown> = {}
): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('create_game_session', {
    p_game_slug: gameSlug,
    p_config: config,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function joinMultiplayerSession(roomCode: string): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('join_game_session', {
    p_room_code: roomCode.trim().toUpperCase(),
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function joinGameSessionById(
  sessionId: string,
  currentUserId?: string
): Promise<GameSession> {
  const found = await fetchSessionById(sessionId);
  if (!found) {
    throw new AuthServiceError('unknown', 'Room not found or expired.');
  }
  const alreadyJoined =
    Boolean(currentUserId) &&
    [found.player1_id, found.player2_id, found.player3_id, found.player4_id].includes(
      currentUserId!
    );

  if (found.status === 'waiting' && !alreadyJoined) {
    if (found.game_slug === 'ludo' || !found.player2_id) {
      return joinMultiplayerSession(found.room_code);
    }
  }
  return found;
}

export async function inviteToLudoRoom(sessionId: string, friendId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('invite_to_ludo_room', {
    p_session_id: sessionId,
    p_friend_id: friendId,
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function startLudoMatch(sessionId: string): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('start_ludo_session', {
    p_session_id: sessionId,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function declineGameInvite(sessionId: string): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.rpc('decline_game_invite', {
      p_session_id: sessionId,
    });
  } catch {
    // Graceful fallback if Stage 11 SQL migration has not been applied yet
  }
}

export async function submitXoMove(sessionId: string, cell: number): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('submit_xo_move', {
    p_session_id: sessionId,
    p_cell: cell,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function submitRpsMove(sessionId: string, choice: RpsChoice): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('submit_rps_move', {
    p_session_id: sessionId,
    p_choice: choice,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function submitConnect4Move(sessionId: string, col: number): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('submit_connect4_move', {
    p_session_id: sessionId,
    p_col: col,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function submitCheckersMove(payload: {
  sessionId: string;
  nextBoard: unknown;
  nextTurnUserId: string;
  mustJumpFrom: { r: number; c: number } | null;
  winnerId: string | null;
  isDraw: boolean;
  movesCount: number;
}): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('submit_checkers_move', {
    p_session_id: payload.sessionId,
    p_next_board: payload.nextBoard,
    p_next_turn_user_id: payload.nextTurnUserId,
    p_must_jump_from: payload.mustJumpFrom,
    p_winner_id: payload.winnerId,
    p_is_draw: payload.isDraw,
    p_moves_count: payload.movesCount,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function submitChessMove(payload: {
  sessionId: string;
  fen: string;
  san: string;
  from: string;
  to: string;
  inCheck: boolean;
  winnerId: string | null;
  isDraw: boolean;
  endReason: string | null;
}): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('submit_chess_move', {
    p_session_id: payload.sessionId,
    p_fen: payload.fen,
    p_san: payload.san,
    p_from: payload.from,
    p_to: payload.to,
    p_in_check: payload.inCheck,
    p_winner_id: payload.winnerId,
    p_is_draw: payload.isDraw,
    p_end_reason: payload.endReason,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function submitNumberGuess(sessionId: string, guess: number): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('submit_number_guess', {
    p_session_id: sessionId,
    p_guess: guess,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function fetchMathQuestionsForSession(sessionId: string): Promise<MathQuestionItem[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('get_math_questions_for_session', {
    p_session_id: sessionId,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return data as MathQuestionItem[];
}

export async function submitMathAnswer(
  sessionId: string,
  questionIndex: number,
  selectedIndex: number
): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('submit_math_answer', {
    p_session_id: sessionId,
    p_question_index: questionIndex,
    p_selected_index: selectedIndex,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function timeoutMathChallenge(sessionId: string): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('timeout_math_challenge', {
    p_session_id: sessionId,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function fetchMathAnswersForSession(
  sessionId: string
): Promise<MathAnswerRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('math_answers')
    .select('question_index, user_id, selected_index, is_correct')
    .eq('session_id', sessionId)
    .order('question_index', { ascending: true });

  if (error || !data) return [];
  return data as MathAnswerRecord[];
}

export async function fetchLeaderboard(
  timeframe: LeaderboardTimeframe,
  gameSlug: GameSlug | 'all',
  limit = 50
): Promise<LeaderboardEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('get_leaderboard', {
    p_timeframe: timeframe,
    p_game_slug: gameSlug === 'all' ? null : gameSlug,
    p_limit: limit,
  });

  if (error || !data) return [];
  const rows = data as LeaderboardEntry[];
  const ids = rows.map((r) => r.user_id).filter(Boolean);
  if (ids.length === 0) return rows;

  const { data: roleRows } = await supabase
    .from('profiles')
    .select('id, role')
    .in('id', ids);
  const roleMap = new Map<string, UserProfile['role']>();
  for (const r of (roleRows ?? []) as Array<{ id: string; role: UserProfile['role'] }>) {
    roleMap.set(r.id, r.role);
  }
  return rows.map((entry) => ({
    ...entry,
    role: roleMap.get(entry.user_id),
  }));
}

export async function fetchAllMatchHistoryForUser(
  userId?: string,
  gameFilter: GameSlug | 'all' = 'all',
  limit = 30
): Promise<GameResultItem[]> {
  if (!supabase) return [];
  let query = supabase
    .from('game_results')
    .select(
      '*, player1:profiles!game_results_player1_id_fkey(id, full_name, username, avatar_url), player2:profiles!game_results_player2_id_fkey(id, full_name, username, avatar_url)'
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (gameFilter !== 'all') {
    query = query.eq('game_slug', gameFilter);
  }
  if (userId) {
    query = query.or(`player1_id.eq.${userId},player2_id.eq.${userId}`);
  }

  const { data, error } = await query;
  if (error || !data) return [];
  return data as GameResultItem[];
}

export async function fetchMatchResultBySessionId(
  sessionId: string
): Promise<GameResultItem | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('game_results')
    .select(
      '*, player1:profiles!game_results_player1_id_fkey(id, full_name, username, avatar_url), player2:profiles!game_results_player2_id_fkey(id, full_name, username, avatar_url)'
    )
    .eq('session_id', sessionId)
    .maybeSingle();

  if (error || !data) return null;
  return data as GameResultItem;
}

export async function forfeitMatch(sessionId: string): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('forfeit_game_session', {
    p_session_id: sessionId,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function rollLudoDice(sessionId: string): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('roll_ludo_dice', {
    p_session_id: sessionId,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function submitLudoMove(sessionId: string, tokenIndex: number): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('submit_ludo_move', {
    p_session_id: sessionId,
    p_token_index: tokenIndex,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function requestMatchRematch(sessionId: string): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('request_rematch', {
    p_session_id: sessionId,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export function subscribeToGameSession(
  sessionId: string,
  onChange: (session: GameSession) => void
): () => void {
  if (!supabase) return () => {};

  let active = true;
  let lastSnapshotKey = '';

  const emitIfChanged = (hydrated: GameSession) => {
    if (!active) return;
    const key = [
      hydrated.status,
      hydrated.updated_at,
      hydrated.player2_id ?? '',
      hydrated.player3_id ?? '',
      hydrated.player4_id ?? '',
      hydrated.current_turn_user_id ?? '',
      hydrated.winner_id ?? '',
      hydrated.rematch_session_id ?? '',
      hydrated.rematch_p1_accepted ? '1' : '0',
      hydrated.rematch_p2_accepted ? '1' : '0',
    ].join('|');

    if (key === lastSnapshotKey) return;
    lastSnapshotKey = key;
    onChange(hydrated);
  };

  const channel: RealtimeChannel = supabase
    .channel(`game_session_${sessionId}_${Math.random().toString(36).slice(2, 7)}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'game_sessions',
        filter: `id=eq.${sessionId}`,
      },
      (payload) => {
        void hydrateSessionPlayers(payload.new as GameSession).then(emitIfChanged);
      }
    )
    .subscribe();

  // Lightweight polling fallback guarantees live sync on mobile networks or if Realtime lags
  const pollTimer = window.setInterval(() => {
    void fetchSessionById(sessionId).then((sess) => {
      if (sess) emitIfChanged(sess);
    });
  }, 2500);

  return () => {
    active = false;
    window.clearInterval(pollTimer);
    void supabase?.removeChannel(channel);
  };
}

export async function fetchGameMatchHistory(
  gameSlug: GameSlug,
  userId?: string,
  limit = 10
): Promise<GameResultItem[]> {
  if (!supabase) return [];
  let query = supabase
    .from('game_results')
    .select(
      '*, player1:profiles!game_results_player1_id_fkey(id, full_name, username, avatar_url), player2:profiles!game_results_player2_id_fkey(id, full_name, username, avatar_url)'
    )
    .eq('game_slug', gameSlug)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (userId) {
    query = query.or(`player1_id.eq.${userId},player2_id.eq.${userId}`);
  }

  const { data, error } = await query;
  if (error || !data) return [];
  return data as GameResultItem[];
}
