-- ==============================================================================
-- UNI PLAY — STAGE 16 MIGRATION: 4-PLAYER STANDARD LUDO & MULTI-INVITE SUPPORT
-- Run this script in Supabase SQL Editor.
-- ==============================================================================

-- 1. Support up to 4 players on game_sessions (player3_id & player4_id optional)
ALTER TABLE public.game_sessions
  ADD COLUMN IF NOT EXISTS player3_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS player4_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_game_sessions_all_players
  ON public.game_sessions(player1_id, player2_id, player3_id, player4_id);

DROP POLICY IF EXISTS "Users can view open waiting rooms or own sessions" ON public.game_sessions;
CREATE POLICY "Users can view open waiting rooms or own sessions"
  ON public.game_sessions FOR SELECT TO authenticated
  USING (
    status = 'waiting'
    OR auth.uid() IN (player1_id, player2_id, player3_id, player4_id)
  );

-- 2. Update finalize_match_result so 2-, 3-, and 4-player matches credit all participants
CREATE OR REPLACE FUNCTION public.finalize_match_result(
  p_session_id uuid,
  p_p1_score integer DEFAULT 0,
  p_p2_score integer DEFAULT 0,
  p_summary jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_duration integer;
  v_inserted_id uuid;
  v_wins integer;
  v_xo_wins integer;
BEGIN
  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id;
  IF NOT FOUND OR v_session.player2_id IS NULL THEN
    RETURN;
  END IF;

  v_duration := GREATEST(
    0,
    floor(extract(epoch FROM (coalesce(v_session.ended_at, now()) - coalesce(v_session.started_at, v_session.created_at))))::integer
  );

  INSERT INTO public.game_results (
    session_id, game_slug, player1_id, player2_id, winner_id, is_draw,
    player1_score, player2_score, duration_seconds, summary
  )
  VALUES (
    v_session.id, v_session.game_slug, v_session.player1_id, v_session.player2_id,
    v_session.winner_id, v_session.is_draw, p_p1_score, p_p2_score, v_duration, p_summary
  )
  ON CONFLICT (session_id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    RETURN;
  END IF;

  IF v_session.is_draw THEN
    UPDATE public.user_stats
    SET draws = draws + 1,
        total_games = total_games + 1,
        points = points + 10
    WHERE user_id IN (v_session.player1_id, v_session.player2_id, v_session.player3_id, v_session.player4_id);
  ELSIF v_session.winner_id IS NOT NULL THEN
    UPDATE public.user_stats
    SET wins = wins + 1,
        total_games = total_games + 1,
        points = points + 25
    WHERE user_id = v_session.winner_id;

    UPDATE public.user_stats
    SET losses = losses + 1,
        total_games = total_games + 1,
        points = points + 5
    WHERE user_id IN (v_session.player1_id, v_session.player2_id, v_session.player3_id, v_session.player4_id)
      AND user_id IS NOT NULL
      AND user_id <> v_session.winner_id;

    SELECT wins INTO v_wins FROM public.user_stats WHERE user_id = v_session.winner_id;
    IF v_wins >= 1 THEN
      INSERT INTO public.user_achievements (user_id, achievement_id)
      SELECT v_session.winner_id, id FROM public.achievements WHERE code = 'first_victory'
      ON CONFLICT DO NOTHING;
    END IF;
    IF v_wins >= 5 THEN
      INSERT INTO public.user_achievements (user_id, achievement_id)
      SELECT v_session.winner_id, id FROM public.achievements WHERE code = 'five_wins'
      ON CONFLICT DO NOTHING;
    END IF;
    IF v_wins >= 10 THEN
      INSERT INTO public.user_achievements (user_id, achievement_id)
      SELECT v_session.winner_id, id FROM public.achievements WHERE code = 'ten_wins'
      ON CONFLICT DO NOTHING;
    END IF;

    IF v_session.game_slug = 'tic-tac-toe' THEN
      SELECT count(*) INTO v_xo_wins
      FROM public.game_results
      WHERE game_slug = 'tic-tac-toe' AND winner_id = v_session.winner_id;
      IF v_xo_wins >= 5 THEN
        INSERT INTO public.user_achievements (user_id, achievement_id)
        SELECT v_session.winner_id, id FROM public.achievements WHERE code = 'xo_champion'
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;
END;
$$;

-- 3. Helper: Build 4-seat Ludo state for 2, 3, or 4 players
CREATE OR REPLACE FUNCTION public.build_ludo_state_for_players(
  p_p1 uuid,
  p_p2 uuid,
  p_p3 uuid DEFAULT NULL,
  p_p4 uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_active integer[];
  v_tokens jsonb := '{}'::jsonb;
  v_seat_users jsonb := '{}'::jsonb;
BEGIN
  IF p_p4 IS NOT NULL THEN
    v_active := ARRAY[0, 1, 2, 3];
    v_tokens := jsonb_build_object(
      '0', jsonb_build_array(-1, -1, -1, -1),
      '1', jsonb_build_array(-1, -1, -1, -1),
      '2', jsonb_build_array(-1, -1, -1, -1),
      '3', jsonb_build_array(-1, -1, -1, -1)
    );
    v_seat_users := jsonb_build_object('0', p_p1, '1', p_p2, '2', p_p3, '3', p_p4);
  ELSIF p_p3 IS NOT NULL THEN
    v_active := ARRAY[0, 1, 2];
    v_tokens := jsonb_build_object(
      '0', jsonb_build_array(-1, -1, -1, -1),
      '1', jsonb_build_array(-1, -1, -1, -1),
      '2', jsonb_build_array(-1, -1, -1, -1)
    );
    v_seat_users := jsonb_build_object('0', p_p1, '1', p_p2, '2', p_p3);
  ELSE
    -- 2-player: opposite corners Blue (0) & Green (2); Red (1) & Yellow (3) closed
    v_active := ARRAY[0, 2];
    v_tokens := jsonb_build_object(
      '0', jsonb_build_array(-1, -1, -1, -1),
      '2', jsonb_build_array(-1, -1, -1, -1)
    );
    v_seat_users := jsonb_build_object('0', p_p1, '2', coalesce(p_p2, p_p1));
  END IF;

  RETURN jsonb_build_object(
    'tokens', v_tokens,
    'active_seats', to_jsonb(v_active),
    'seat_users', v_seat_users,
    'captures', jsonb_build_object('0', 0, '1', 0, '2', 0, '3', 0),
    'dice', null,
    'phase', 'roll',
    'consecutive_sixes', 0,
    'last_event', 'start',
    'rolls_count', 0
  );
END;
$$;

-- Update build_initial_game_state to use build_ludo_state_for_players for Ludo
CREATE OR REPLACE FUNCTION public.build_initial_game_state(p_game_slug text, p_config jsonb)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_rounds integer;
  v_c4 jsonb := '[]'::jsonb;
  v_checkers jsonb := '[]'::jsonb;
  v_row jsonb;
  r integer;
  c integer;
  i integer;
BEGIN
  IF p_game_slug = 'tic-tac-toe' THEN
    RETURN jsonb_build_object(
      'board', jsonb_build_array(null, null, null, null, null, null, null, null, null),
      'winning_line', null,
      'moves_count', 0
    );
  ELSIF p_game_slug = 'rock-paper-scissors' THEN
    v_rounds := coalesce((p_config ->> 'rounds')::integer, 3);
    IF v_rounds NOT IN (1, 3, 5) THEN v_rounds := 3; END IF;
    RETURN jsonb_build_object(
      'total_rounds', v_rounds,
      'current_round', 1,
      'p1_score', 0,
      'p2_score', 0,
      'p1_submitted', false,
      'p2_submitted', false,
      'history', jsonb_build_array()
    );
  ELSIF p_game_slug = 'connect-four' THEN
    FOR i IN 1..42 LOOP
      v_c4 := v_c4 || 'null'::jsonb;
    END LOOP;
    RETURN jsonb_build_object(
      'board', v_c4,
      'winning_cells', null,
      'moves_count', 0
    );
  ELSIF p_game_slug = 'checkers' THEN
    FOR r IN 0..7 LOOP
      v_row := '[]'::jsonb;
      FOR c IN 0..7 LOOP
        IF (r + c) % 2 = 0 AND r < 3 THEN
          v_row := v_row || to_jsonb('p2'::text);
        ELSIF (r + c) % 2 = 0 AND r > 4 THEN
          v_row := v_row || to_jsonb('p1'::text);
        ELSE
          v_row := v_row || 'null'::jsonb;
        END IF;
      END LOOP;
      v_checkers := v_checkers || jsonb_build_array(v_row);
    END LOOP;
    RETURN jsonb_build_object(
      'board', v_checkers,
      'must_jump_from', null,
      'moves_count', 0
    );
  ELSIF p_game_slug = 'chess' THEN
    RETURN jsonb_build_object(
      'fen', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      'moves', jsonb_build_array(),
      'last_move', null,
      'in_check', false,
      'end_reason', null
    );
  ELSIF p_game_slug = 'number-guessing' THEN
    RETURN jsonb_build_object(
      'min_hint', 1,
      'max_hint', 99,
      'max_attempts', 14,
      'attempts', jsonb_build_array(),
      'revealed_secret', null
    );
  ELSIF p_game_slug = 'math-challenge' THEN
    RETURN jsonb_build_object(
      'total_questions', 10,
      'p1_answered', 0,
      'p2_answered', 0,
      'p1_score', 0,
      'p2_score', 0
    );
  ELSIF p_game_slug = 'ludo' THEN
    RETURN public.build_ludo_state_for_players(auth.uid(), NULL, NULL, NULL);
  END IF;
  RETURN '{}'::jsonb;
END;
$$;

-- 4. Update join_game_session: supports 2-to-4 player join in Ludo + enforces max 4 players
CREATE OR REPLACE FUNCTION public.join_game_session(p_room_code text)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.game_sessions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_row
  FROM public.game_sessions
  WHERE room_code = upper(trim(p_room_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Room not found.';
  END IF;

  IF auth.uid() IN (v_row.player1_id, v_row.player2_id, v_row.player3_id, v_row.player4_id) THEN
    RETURN v_row;
  END IF;

  IF v_row.game_slug = 'ludo' THEN
    IF v_row.player4_id IS NOT NULL THEN
      RAISE EXCEPTION 'Maximum players reached (4/4) for this Ludo match.';
    END IF;
    IF v_row.status <> 'waiting' THEN
      RAISE EXCEPTION 'This Ludo match has already started or closed.';
    END IF;

    IF v_row.player2_id IS NULL THEN
      UPDATE public.game_sessions
      SET player2_id = auth.uid(),
          state = public.build_ludo_state_for_players(v_row.player1_id, auth.uid(), NULL, NULL)
      WHERE id = v_row.id
      RETURNING * INTO v_row;
    ELSIF v_row.player3_id IS NULL THEN
      UPDATE public.game_sessions
      SET player3_id = auth.uid(),
          state = public.build_ludo_state_for_players(v_row.player1_id, v_row.player2_id, auth.uid(), NULL)
      WHERE id = v_row.id
      RETURNING * INTO v_row;
    ELSE
      -- 4th player joined -> auto-start 4-player match with all 4 homes active
      UPDATE public.game_sessions
      SET player4_id = auth.uid(),
          status = 'active',
          started_at = now(),
          current_turn_user_id = v_row.player1_id,
          state = public.build_ludo_state_for_players(v_row.player1_id, v_row.player2_id, v_row.player3_id, auth.uid())
      WHERE id = v_row.id
      RETURNING * INTO v_row;
    END IF;

    RETURN v_row;
  END IF;

  -- Standard 2-player games
  IF v_row.status <> 'waiting' OR v_row.player2_id IS NOT NULL THEN
    RAISE EXCEPTION 'This match room is no longer available.';
  END IF;

  UPDATE public.game_sessions
  SET player2_id = auth.uid(),
      status = 'active',
      started_at = now(),
      current_turn_user_id = v_row.player1_id
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- 5. RPC: Invite additional player (2nd, 3rd, or 4th) into an existing waiting Ludo room
--    Any already-joined player can invite; inviting when 4 players are joined returns "Maximum players reached (4/4)."
CREATE OR REPLACE FUNCTION public.invite_to_ludo_room(
  p_session_id uuid,
  p_friend_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_sender_name text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'ludo' THEN
    RAISE EXCEPTION 'Ludo room not found.';
  END IF;
  IF auth.uid() NOT IN (v_session.player1_id, v_session.player2_id, v_session.player3_id, v_session.player4_id) THEN
    RAISE EXCEPTION 'Only players in this room can invite others.';
  END IF;
  IF v_session.player4_id IS NOT NULL THEN
    RAISE EXCEPTION 'Maximum players reached (4/4).';
  END IF;
  IF v_session.status <> 'waiting' THEN
    RAISE EXCEPTION 'This match has already started.';
  END IF;
  IF p_friend_id IN (v_session.player1_id, v_session.player2_id, v_session.player3_id, v_session.player4_id) THEN
    RAISE EXCEPTION 'This player is already in the room.';
  END IF;
  IF public.is_blocked_between(auth.uid(), p_friend_id) THEN
    RAISE EXCEPTION 'Cannot invite this user.';
  END IF;

  SELECT full_name INTO v_sender_name FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.notifications (user_id, type, title, body, link)
  VALUES (
    p_friend_id,
    'game_invite',
    coalesce(v_sender_name, 'A student') || ' invited you to play Ludo!',
    'Join room #' || v_session.room_code || ' (up to 4 players)',
    '/games/ludo?session=' || v_session.id
  );
END;
$$;

-- 6. RPC: Start a 2- or 3-player Ludo match immediately (4-player auto-starts)
CREATE OR REPLACE FUNCTION public.start_ludo_session(p_session_id uuid)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'ludo' THEN
    RAISE EXCEPTION 'Ludo room not found.';
  END IF;
  IF auth.uid() NOT IN (v_session.player1_id, v_session.player2_id, v_session.player3_id, v_session.player4_id) THEN
    RAISE EXCEPTION 'Only joined players can start the match.';
  END IF;
  IF v_session.status = 'active' THEN
    RETURN v_session;
  END IF;
  IF v_session.status <> 'waiting' THEN
    RAISE EXCEPTION 'This Ludo match cannot be started.';
  END IF;
  IF v_session.player2_id IS NULL THEN
    RAISE EXCEPTION 'Wait for at least 1 opponent to join before starting.';
  END IF;

  UPDATE public.game_sessions
  SET status = 'active',
      started_at = now(),
      current_turn_user_id = v_session.player1_id,
      state = public.build_ludo_state_for_players(
        v_session.player1_id,
        v_session.player2_id,
        v_session.player3_id,
        v_session.player4_id
      )
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  RETURN v_session;
END;
$$;

-- 7. Update decline_game_invite & forfeit_game_session for multi-player Ludo rooms
CREATE OR REPLACE FUNCTION public.decline_game_invite(p_session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_decliner_name text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session
  FROM public.game_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_session.status = 'waiting'
     AND auth.uid() NOT IN (v_session.player1_id, coalesce(v_session.player2_id, auth.uid()), coalesce(v_session.player3_id, auth.uid()), coalesce(v_session.player4_id, auth.uid())) THEN
    SELECT full_name INTO v_decliner_name FROM public.profiles WHERE id = auth.uid();

    IF v_session.game_slug = 'ludo' AND v_session.player2_id IS NOT NULL THEN
      -- Other Ludo players are already waiting; just notify host without closing room
      INSERT INTO public.notifications (user_id, type, title, body, link)
      VALUES (
        v_session.player1_id,
        'game_invite',
        coalesce(v_decliner_name, 'Student') || ' declined the Ludo invite',
        'Room #' || v_session.room_code || ' is still open for other players.',
        '/games/ludo?session=' || v_session.id
      );
    ELSIF v_session.player2_id IS NULL THEN
      UPDATE public.game_sessions
      SET status = 'abandoned',
          ended_at = now()
      WHERE id = v_session.id;

      INSERT INTO public.notifications (user_id, type, title, body, link)
      VALUES (
        v_session.player1_id,
        'game_invite',
        coalesce(v_decliner_name, 'Student') || ' declined your game invite',
        'Room #' || v_session.room_code || ' was closed.',
        '/games/' || v_session.game_slug
      );
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.forfeit_game_session(p_session_id uuid)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() NOT IN (
    v_session.player1_id,
    v_session.player2_id,
    v_session.player3_id,
    v_session.player4_id
  ) THEN
    RAISE EXCEPTION 'Session not found.';
  END IF;

  IF v_session.status IN ('completed', 'abandoned') THEN
    RETURN v_session;
  END IF;

  UPDATE public.game_sessions
  SET status = 'abandoned',
      winner_id = null,
      is_draw = false,
      ended_at = now(),
      state = coalesce(v_session.state, '{}'::jsonb) || jsonb_build_object('cancelled_by', auth.uid())
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  RETURN v_session;
END;
$$;

-- 8. 2/3/4-Player Authoritative Ludo Dice Roll RPC
CREATE OR REPLACE FUNCTION public.roll_ludo_dice(p_session_id uuid)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_dice integer;
  v_active_seats integer[];
  v_my_seat integer;
  v_next_seat integer;
  v_next_user uuid;
  v_tokens integer[];
  v_consecutive integer;
  v_rolls integer;
  v_has_legal boolean := false;
  v_pos integer;
  v_seat_idx integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'ludo' THEN
    RAISE EXCEPTION 'Ludo session not found.';
  END IF;
  IF v_session.status <> 'active' OR v_session.player2_id IS NULL THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;
  IF v_session.current_turn_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'It is not your turn.';
  END IF;
  IF coalesce(v_session.state ->> 'phase', 'roll') <> 'roll' THEN
    RAISE EXCEPTION 'Move a token before rolling again.';
  END IF;

  SELECT array_agg(val::integer) INTO v_active_seats
  FROM jsonb_array_elements_text(v_session.state -> 'active_seats') AS val;

  -- Find caller's seat key (0=Blue, 1=Red, 2=Green, 3=Yellow)
  SELECT k::integer INTO v_my_seat
  FROM jsonb_each_text(v_session.state -> 'seat_users') AS kv(k, v)
  WHERE v::uuid = auth.uid()
  LIMIT 1;

  IF v_my_seat IS NULL THEN
    RAISE EXCEPTION 'You are not seated in this Ludo match.';
  END IF;

  v_seat_idx := array_position(v_active_seats, v_my_seat);
  v_next_seat := v_active_seats[1 + (v_seat_idx % array_length(v_active_seats, 1))];
  v_next_user := ((v_session.state -> 'seat_users') ->> v_next_seat::text)::uuid;

  v_consecutive := coalesce((v_session.state ->> 'consecutive_sixes')::integer, 0);
  v_rolls := coalesce((v_session.state ->> 'rolls_count')::integer, 0) + 1;
  v_dice := 1 + floor(random() * 6)::integer;

  SELECT array_agg(val::integer) INTO v_tokens
  FROM jsonb_array_elements_text((v_session.state -> 'tokens') -> v_my_seat::text) AS val;

  IF v_dice = 6 AND v_consecutive >= 2 THEN
    UPDATE public.game_sessions
    SET current_turn_user_id = v_next_user,
        state = jsonb_set(
          jsonb_set(
            jsonb_set(
              jsonb_set(
                jsonb_set(v_session.state, '{dice}', to_jsonb(v_dice)),
                '{phase}', to_jsonb('roll'::text)
              ),
              '{consecutive_sixes}', '0'::jsonb
            ),
            '{last_event}', to_jsonb('three_sixes'::text)
          ),
          '{rolls_count}', to_jsonb(v_rolls)
        )
    WHERE id = v_session.id
    RETURNING * INTO v_session;
    RETURN v_session;
  END IF;

  FOREACH v_pos IN ARRAY v_tokens LOOP
    IF (v_pos = -1 AND v_dice = 6) OR (v_pos >= 0 AND v_pos < 56 AND v_pos + v_dice <= 56) THEN
      v_has_legal := true;
      EXIT;
    END IF;
  END LOOP;

  IF NOT v_has_legal THEN
    UPDATE public.game_sessions
    SET current_turn_user_id = v_next_user,
        state = jsonb_set(
          jsonb_set(
            jsonb_set(
              jsonb_set(
                jsonb_set(v_session.state, '{dice}', to_jsonb(v_dice)),
                '{phase}', to_jsonb('roll'::text)
              ),
              '{consecutive_sixes}', '0'::jsonb
            ),
            '{last_event}', to_jsonb('no_moves'::text)
          ),
          '{rolls_count}', to_jsonb(v_rolls)
        )
    WHERE id = v_session.id
    RETURNING * INTO v_session;
    RETURN v_session;
  END IF;

  UPDATE public.game_sessions
  SET state = jsonb_set(
        jsonb_set(
          jsonb_set(
            jsonb_set(
              jsonb_set(v_session.state, '{dice}', to_jsonb(v_dice)),
              '{phase}', to_jsonb('move'::text)
            ),
            '{consecutive_sixes}', to_jsonb(CASE WHEN v_dice = 6 THEN v_consecutive + 1 ELSE 0 END)
          ),
          '{last_event}', to_jsonb('rolled'::text)
        ),
        '{rolls_count}', to_jsonb(v_rolls)
      )
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  RETURN v_session;
END;
$$;

-- 9. 2/3/4-Player Authoritative Ludo Token Move RPC
CREATE OR REPLACE FUNCTION public.submit_ludo_move(p_session_id uuid, p_token_index integer)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_active_seats integer[];
  v_my_seat integer;
  v_next_seat integer;
  v_next_user uuid;
  v_seat_idx integer;
  v_offsets integer[] := ARRAY[40, 1, 14, 27];
  v_safe integer[] := ARRAY[1, 9, 14, 22, 27, 35, 40, 48];
  v_dice integer;
  v_tokens_obj jsonb;
  v_my_tokens integer[];
  v_other_tokens integer[];
  v_other_seat integer;
  v_cur integer;
  v_next integer;
  v_my_global integer;
  v_other_global integer;
  v_captured integer := 0;
  v_left_yard boolean := false;
  v_won boolean := true;
  v_bonus boolean := false;
  v_event text;
  v_caps_obj jsonb;
  v_my_caps integer;
  v_consec integer;
  v_p1_home integer := 0;
  v_p2_home integer := 0;
  v_p2_seat integer;
  v_tmp integer[];
  i integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_token_index < 0 OR p_token_index > 3 THEN
    RAISE EXCEPTION 'Invalid token index.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'ludo' THEN
    RAISE EXCEPTION 'Ludo session not found.';
  END IF;
  IF v_session.status <> 'active' OR v_session.player2_id IS NULL THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;
  IF v_session.current_turn_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'It is not your turn.';
  END IF;
  IF coalesce(v_session.state ->> 'phase', 'roll') <> 'move' THEN
    RAISE EXCEPTION 'Roll the dice first.';
  END IF;

  v_dice := (v_session.state ->> 'dice')::integer;
  IF v_dice IS NULL OR v_dice < 1 OR v_dice > 6 THEN
    RAISE EXCEPTION 'Missing dice roll.';
  END IF;

  SELECT array_agg(val::integer) INTO v_active_seats
  FROM jsonb_array_elements_text(v_session.state -> 'active_seats') AS val;

  SELECT k::integer INTO v_my_seat
  FROM jsonb_each_text(v_session.state -> 'seat_users') AS kv(k, v)
  WHERE v::uuid = auth.uid()
  LIMIT 1;

  IF v_my_seat IS NULL THEN
    RAISE EXCEPTION 'You are not seated in this Ludo match.';
  END IF;

  v_seat_idx := array_position(v_active_seats, v_my_seat);
  v_next_seat := v_active_seats[1 + (v_seat_idx % array_length(v_active_seats, 1))];
  v_next_user := ((v_session.state -> 'seat_users') ->> v_next_seat::text)::uuid;

  v_tokens_obj := v_session.state -> 'tokens';
  SELECT array_agg(val::integer) INTO v_my_tokens
  FROM jsonb_array_elements_text(v_tokens_obj -> v_my_seat::text) AS val;

  v_cur := v_my_tokens[p_token_index + 1];
  IF v_cur = -1 THEN
    IF v_dice <> 6 THEN
      RAISE EXCEPTION 'Roll a 6 to move a token out of home yard.';
    END IF;
    v_next := 0;
    v_left_yard := true;
  ELSIF v_cur >= 0 AND v_cur < 56 AND v_cur + v_dice <= 56 THEN
    v_next := v_cur + v_dice;
  ELSE
    RAISE EXCEPTION 'Illegal Ludo move for this token.';
  END IF;

  v_my_tokens[p_token_index + 1] := v_next;
  v_tokens_obj := jsonb_set(v_tokens_obj, ARRAY[v_my_seat::text], to_jsonb(v_my_tokens));

  -- Check captures across all other active seats on non-safe main track squares
  IF v_next >= 0 AND v_next <= 50 THEN
    v_my_global := (v_offsets[v_my_seat + 1] + v_next) % 52;
    IF NOT (v_my_global = ANY(v_safe)) THEN
      FOREACH v_other_seat IN ARRAY v_active_seats LOOP
        CONTINUE WHEN v_other_seat = v_my_seat;
        SELECT array_agg(val::integer) INTO v_other_tokens
        FROM jsonb_array_elements_text(v_tokens_obj -> v_other_seat::text) AS val;

        FOR i IN 1..4 LOOP
          IF v_other_tokens[i] BETWEEN 0 AND 50 THEN
            v_other_global := (v_offsets[v_other_seat + 1] + v_other_tokens[i]) % 52;
            IF v_other_global = v_my_global THEN
              v_other_tokens[i] := -1;
              v_captured := v_captured + 1;
            END IF;
          END IF;
        END LOOP;

        v_tokens_obj := jsonb_set(v_tokens_obj, ARRAY[v_other_seat::text], to_jsonb(v_other_tokens));
      END LOOP;
    END IF;
  END IF;

  FOR i IN 1..4 LOOP
    IF v_my_tokens[i] <> 56 THEN
      v_won := false;
    END IF;
  END LOOP;

  v_caps_obj := coalesce(v_session.state -> 'captures', jsonb_build_object('0', 0, '1', 0, '2', 0, '3', 0));
  v_my_caps := coalesce((v_caps_obj ->> v_my_seat::text)::integer, 0) + v_captured;
  v_caps_obj := jsonb_set(v_caps_obj, ARRAY[v_my_seat::text], to_jsonb(v_my_caps));

  v_consec := coalesce((v_session.state ->> 'consecutive_sixes')::integer, 0);
  v_bonus := (NOT v_won) AND (v_dice = 6 OR v_captured > 0 OR v_next = 56);

  v_event := CASE
    WHEN v_won THEN 'win'
    WHEN v_captured > 0 THEN 'captured'
    WHEN v_next = 56 THEN 'home'
    WHEN v_left_yard THEN 'left_yard'
    ELSE 'moved'
  END;

  UPDATE public.game_sessions
  SET current_turn_user_id = CASE WHEN v_won THEN NULL WHEN v_bonus THEN auth.uid() ELSE v_next_user END,
      status = CASE WHEN v_won THEN 'completed' ELSE 'active' END,
      winner_id = CASE WHEN v_won THEN auth.uid() ELSE NULL END,
      is_draw = false,
      ended_at = CASE WHEN v_won THEN now() ELSE NULL END,
      state = jsonb_build_object(
        'tokens', v_tokens_obj,
        'active_seats', v_session.state -> 'active_seats',
        'seat_users', v_session.state -> 'seat_users',
        'captures', v_caps_obj,
        'dice', v_dice,
        'phase', 'roll',
        'consecutive_sixes', CASE WHEN v_bonus AND v_dice = 6 THEN v_consec ELSE 0 END,
        'last_event', v_event,
        'rolls_count', coalesce((v_session.state ->> 'rolls_count')::integer, 0)
      )
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  IF v_won THEN
    SELECT array_agg(val::integer) INTO v_tmp FROM jsonb_array_elements_text(v_tokens_obj -> '0') AS val;
    FOR i IN 1..4 LOOP
      IF v_tmp[i] = 56 THEN v_p1_home := v_p1_home + 1; END IF;
    END LOOP;

    v_p2_seat := CASE WHEN array_length(v_active_seats, 1) = 2 THEN 2 ELSE 1 END;
    SELECT array_agg(val::integer) INTO v_tmp FROM jsonb_array_elements_text(v_tokens_obj -> v_p2_seat::text) AS val;
    FOR i IN 1..4 LOOP
      IF v_tmp[i] = 56 THEN v_p2_home := v_p2_home + 1; END IF;
    END LOOP;

    PERFORM public.finalize_match_result(
      v_session.id,
      v_p1_home,
      v_p2_home,
      jsonb_build_object(
        'players_count', array_length(v_active_seats, 1),
        'captures', v_caps_obj
      )
    );
  END IF;

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.invite_to_ludo_room(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.start_ludo_session(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.invite_to_ludo_room(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_ludo_session(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
