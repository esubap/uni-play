-- ==============================================================================
-- UNI PLAY — STAGE 6 MIGRATION: CONNECT FOUR, CHECKERS, CHESS & NUMBER GUESSING
-- Run this script in Supabase SQL Editor after Stage 2–5 migrations.
-- ==============================================================================

-- 1. Secret target storage for Number Guessing (1..99 only; never readable by clients)
CREATE TABLE IF NOT EXISTS public.number_guess_secrets (
  session_id uuid PRIMARY KEY REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  secret_number integer NOT NULL CHECK (secret_number BETWEEN 1 AND 99),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.number_guess_secrets ENABLE ROW LEVEL SECURITY;
-- Intentionally NO SELECT/INSERT/UPDATE/DELETE policy for authenticated users

-- 2. Extend Initial Game State Builder for all 4 Stage 6 games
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
        IF (r + c) % 2 = 1 AND r < 3 THEN
          v_row := v_row || to_jsonb('p2'::text);
        ELSIF (r + c) % 2 = 1 AND r > 4 THEN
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
  END IF;
  RETURN '{}'::jsonb;
END;
$$;

-- 3. Update create_game_session & request_rematch to seed number_guess_secrets when needed
CREATE OR REPLACE FUNCTION public.create_game_session(
  p_game_slug text,
  p_config jsonb DEFAULT '{}'::jsonb
)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.game_sessions%ROWTYPE;
  v_code text;
  v_clean_config jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  v_clean_config := coalesce(p_config, '{}'::jsonb);

  LOOP
    v_code := public.generate_room_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.game_sessions WHERE room_code = v_code);
  END LOOP;

  INSERT INTO public.game_sessions (
    game_slug, room_code, status, player1_id, current_turn_user_id, config, state
  )
  VALUES (
    p_game_slug,
    v_code,
    'waiting',
    auth.uid(),
    auth.uid(),
    v_clean_config,
    public.build_initial_game_state(p_game_slug, v_clean_config)
  )
  RETURNING * INTO v_row;

  IF p_game_slug = 'number-guessing' THEN
    INSERT INTO public.number_guess_secrets (session_id, secret_number)
    VALUES (v_row.id, 1 + floor(random() * 99)::integer);
  END IF;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_rematch(p_session_id uuid)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_next_session public.game_sessions%ROWTYPE;
  v_code text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() NOT IN (v_session.player1_id, v_session.player2_id) THEN
    RAISE EXCEPTION 'Session not found.';
  END IF;

  IF v_session.rematch_session_id IS NOT NULL THEN
    RETURN v_session;
  END IF;

  UPDATE public.game_sessions
  SET rematch_p1_accepted = CASE WHEN auth.uid() = player1_id THEN true ELSE rematch_p1_accepted END,
      rematch_p2_accepted = CASE WHEN auth.uid() = player2_id THEN true ELSE rematch_p2_accepted END
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  IF v_session.rematch_p1_accepted AND v_session.rematch_p2_accepted AND v_session.player2_id IS NOT NULL THEN
    LOOP
      v_code := public.generate_room_code();
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.game_sessions WHERE room_code = v_code);
    END LOOP;

    INSERT INTO public.game_sessions (
      game_slug, room_code, status, player1_id, player2_id,
      current_turn_user_id, config, state, started_at
    )
    VALUES (
      v_session.game_slug,
      v_code,
      'active',
      v_session.player2_id,
      v_session.player1_id,
      v_session.player2_id,
      v_session.config,
      public.build_initial_game_state(v_session.game_slug, v_session.config),
      now()
    )
    RETURNING * INTO v_next_session;

    IF v_session.game_slug = 'number-guessing' THEN
      INSERT INTO public.number_guess_secrets (session_id, secret_number)
      VALUES (v_next_session.id, 1 + floor(random() * 99)::integer);
    END IF;

    UPDATE public.game_sessions
    SET rematch_session_id = v_next_session.id
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  RETURN v_session;
END;
$$;

-- 4. Update finalize_match_result to also award chess_champion at 3 chess wins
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
  v_loser_id uuid;
  v_inserted_id uuid;
  v_wins integer;
  v_xo_wins integer;
  v_chess_wins integer;
BEGIN
  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id;
  IF NOT FOUND OR v_session.player2_id IS NULL THEN
    RETURN;
  END IF;

  v_duration := GREATEST(0, floor(extract(epoch FROM (coalesce(v_session.ended_at, now()) - coalesce(v_session.started_at, v_session.created_at))))::integer);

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
    WHERE user_id IN (v_session.player1_id, v_session.player2_id);
  ELSIF v_session.winner_id IS NOT NULL THEN
    v_loser_id := CASE
      WHEN v_session.winner_id = v_session.player1_id THEN v_session.player2_id
      ELSE v_session.player1_id
    END;

    UPDATE public.user_stats
    SET wins = wins + 1,
        total_games = total_games + 1,
        points = points + 25
    WHERE user_id = v_session.winner_id;

    UPDATE public.user_stats
    SET losses = losses + 1,
        total_games = total_games + 1,
        points = points + 5
    WHERE user_id = v_loser_id;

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
    ELSIF v_session.game_slug = 'chess' THEN
      SELECT count(*) INTO v_chess_wins
      FROM public.game_results
      WHERE game_slug = 'chess' AND winner_id = v_session.winner_id;
      IF v_chess_wins >= 3 THEN
        INSERT INTO public.user_achievements (user_id, achievement_id)
        SELECT v_session.winner_id, id FROM public.achievements WHERE code = 'chess_champion'
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;
END;
$$;

-- 5. RPC: Submit Connect Four Move (7 cols x 6 rows)
CREATE OR REPLACE FUNCTION public.submit_connect4_move(
  p_session_id uuid,
  p_col integer
)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_board jsonb;
  v_mark text;
  v_target_row integer := -1;
  v_idx integer;
  v_moves integer;
  r integer;
  c integer;
  dr integer;
  dc integer;
  v_dirs integer[][] := ARRAY[ARRAY[0,1], ARRAY[1,0], ARRAY[1,1], ARRAY[1,-1]];
  v_dir integer[];
  v_cells jsonb := null;
  v_winner uuid := null;
  v_is_draw boolean := false;
  v_match boolean;
  k integer;
  nr integer;
  nc integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'connect-four' THEN
    RAISE EXCEPTION 'Connect Four session not found.';
  END IF;
  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;
  IF v_session.current_turn_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'It is not your turn.';
  END IF;
  IF p_col < 0 OR p_col > 6 THEN
    RAISE EXCEPTION 'Invalid column.';
  END IF;

  v_board := v_session.state -> 'board';

  FOR r IN REVERSE 5..0 LOOP
    v_idx := r * 7 + p_col;
    IF jsonb_typeof(v_board -> v_idx) = 'null' THEN
      v_target_row := r;
      EXIT;
    END IF;
  END LOOP;

  IF v_target_row = -1 THEN
    RAISE EXCEPTION 'Column is full.';
  END IF;

  v_mark := CASE WHEN auth.uid() = v_session.player1_id THEN 'P1' ELSE 'P2' END;
  v_board := jsonb_set(v_board, ARRAY[(v_target_row * 7 + p_col)::text], to_jsonb(v_mark));
  v_moves := coalesce((v_session.state ->> 'moves_count')::integer, 0) + 1;

  -- Check 4-in-a-row across board
  <<win_scan>>
  FOR r IN 0..5 LOOP
    FOR c IN 0..6 LOOP
      IF (v_board ->> (r * 7 + c)) = v_mark THEN
        FOREACH v_dir SLICE 1 IN ARRAY v_dirs LOOP
          dr := v_dir[1];
          dc := v_dir[2];
          v_match := true;
          FOR k IN 1..3 LOOP
            nr := r + dr * k;
            nc := c + dc * k;
            IF nr < 0 OR nr > 5 OR nc < 0 OR nc > 6 OR (v_board ->> (nr * 7 + nc)) IS DISTINCT FROM v_mark THEN
              v_match := false;
              EXIT;
            END IF;
          END LOOP;
          IF v_match THEN
            v_cells := jsonb_build_array(
              r * 7 + c,
              (r + dr) * 7 + (c + dc),
              (r + dr * 2) * 7 + (c + dc * 2),
              (r + dr * 3) * 7 + (c + dc * 3)
            );
            v_winner := auth.uid();
            EXIT win_scan;
          END IF;
        END LOOP;
      END IF;
    END LOOP;
  END LOOP win_scan;

  IF v_winner IS NULL AND v_moves >= 42 THEN
    v_is_draw := true;
  END IF;

  UPDATE public.game_sessions
  SET state = jsonb_build_object(
        'board', v_board,
        'winning_cells', v_cells,
        'moves_count', v_moves
      ),
      current_turn_user_id = CASE
        WHEN v_winner IS NOT NULL OR v_is_draw THEN NULL
        WHEN auth.uid() = v_session.player1_id THEN v_session.player2_id
        ELSE v_session.player1_id
      END,
      winner_id = v_winner,
      is_draw = v_is_draw,
      status = CASE WHEN v_winner IS NOT NULL OR v_is_draw THEN 'completed' ELSE 'active' END,
      ended_at = CASE WHEN v_winner IS NOT NULL OR v_is_draw THEN now() ELSE NULL END
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  IF v_session.status = 'completed' THEN
    PERFORM public.finalize_match_result(
      v_session.id,
      CASE WHEN v_winner = v_session.player1_id THEN 1 ELSE 0 END,
      CASE WHEN v_winner = v_session.player2_id THEN 1 ELSE 0 END,
      jsonb_build_object('moves_count', v_moves, 'winning_cells', v_cells)
    );
  END IF;

  RETURN v_session;
END;
$$;

-- 6. RPC: Submit Checkers Move
CREATE OR REPLACE FUNCTION public.submit_checkers_move(
  p_session_id uuid,
  p_next_board jsonb,
  p_next_turn_user_id uuid,
  p_must_jump_from jsonb DEFAULT NULL,
  p_winner_id uuid DEFAULT NULL,
  p_is_draw boolean DEFAULT false,
  p_moves_count integer DEFAULT 0
)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_done boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'checkers' THEN
    RAISE EXCEPTION 'Checkers session not found.';
  END IF;
  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;
  IF v_session.current_turn_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'It is not your turn.';
  END IF;

  v_done := (p_winner_id IS NOT NULL OR p_is_draw);

  UPDATE public.game_sessions
  SET state = jsonb_build_object(
        'board', p_next_board,
        'must_jump_from', p_must_jump_from,
        'moves_count', p_moves_count
      ),
      current_turn_user_id = CASE WHEN v_done THEN NULL ELSE p_next_turn_user_id END,
      winner_id = p_winner_id,
      is_draw = p_is_draw,
      status = CASE WHEN v_done THEN 'completed' ELSE 'active' END,
      ended_at = CASE WHEN v_done THEN now() ELSE NULL END
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  IF v_session.status = 'completed' THEN
    PERFORM public.finalize_match_result(
      v_session.id,
      CASE WHEN p_winner_id = v_session.player1_id THEN 1 ELSE 0 END,
      CASE WHEN p_winner_id = v_session.player2_id THEN 1 ELSE 0 END,
      jsonb_build_object('moves_count', p_moves_count)
    );
  END IF;

  RETURN v_session;
END;
$$;

-- 7. RPC: Submit Chess Move (validated by chess.js rules before sync)
CREATE OR REPLACE FUNCTION public.submit_chess_move(
  p_session_id uuid,
  p_fen text,
  p_san text,
  p_from text,
  p_to text,
  p_in_check boolean,
  p_winner_id uuid DEFAULT NULL,
  p_is_draw boolean DEFAULT false,
  p_end_reason text DEFAULT NULL
)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_moves jsonb;
  v_done boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'chess' THEN
    RAISE EXCEPTION 'Chess session not found.';
  END IF;
  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;
  IF v_session.current_turn_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'It is not your turn.';
  END IF;

  v_moves := coalesce(v_session.state -> 'moves', '[]'::jsonb) || jsonb_build_array(p_san);
  v_done := (p_winner_id IS NOT NULL OR p_is_draw);

  UPDATE public.game_sessions
  SET state = jsonb_build_object(
        'fen', p_fen,
        'moves', v_moves,
        'last_move', jsonb_build_object('from', p_from, 'to', p_to, 'san', p_san),
        'in_check', p_in_check,
        'end_reason', p_end_reason
      ),
      current_turn_user_id = CASE
        WHEN v_done THEN NULL
        WHEN auth.uid() = v_session.player1_id THEN v_session.player2_id
        ELSE v_session.player1_id
      END,
      winner_id = p_winner_id,
      is_draw = p_is_draw,
      status = CASE WHEN v_done THEN 'completed' ELSE 'active' END,
      ended_at = CASE WHEN v_done THEN now() ELSE NULL END
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  IF v_session.status = 'completed' THEN
    PERFORM public.finalize_match_result(
      v_session.id,
      CASE WHEN p_winner_id = v_session.player1_id THEN 1 ELSE 0 END,
      CASE WHEN p_winner_id = v_session.player2_id THEN 1 ELSE 0 END,
      jsonb_build_object('moves', jsonb_array_length(v_moves), 'end_reason', p_end_reason)
    );
  END IF;

  RETURN v_session;
END;
$$;

-- 8. RPC: Submit Number Guess (Strictly 1..99, secret stays hidden until game ends)
CREATE OR REPLACE FUNCTION public.submit_number_guess(
  p_session_id uuid,
  p_guess integer
)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_secret integer;
  v_min integer;
  v_max integer;
  v_max_attempts integer;
  v_attempts jsonb;
  v_hint text;
  v_done boolean := false;
  v_winner uuid := null;
  v_is_draw boolean := false;
  v_count integer;
  v_p1_guesses integer;
  v_p2_guesses integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_guess < 1 OR p_guess > 99 THEN
    RAISE EXCEPTION 'Guess must be a 1-digit or 2-digit number (1–99).';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'number-guessing' THEN
    RAISE EXCEPTION 'Number Guessing session not found.';
  END IF;
  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;
  IF v_session.current_turn_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'It is not your turn.';
  END IF;

  SELECT secret_number INTO v_secret
  FROM public.number_guess_secrets
  WHERE session_id = v_session.id;

  IF v_secret IS NULL THEN
    RAISE EXCEPTION 'Secret number missing for this match.';
  END IF;

  v_min := coalesce((v_session.state ->> 'min_hint')::integer, 1);
  v_max := coalesce((v_session.state ->> 'max_hint')::integer, 99);
  v_max_attempts := coalesce((v_session.state ->> 'max_attempts')::integer, 14);
  v_attempts := coalesce(v_session.state -> 'attempts', '[]'::jsonb);

  IF p_guess = v_secret THEN
    v_hint := 'correct';
    v_done := true;
    v_winner := auth.uid();
  ELSIF p_guess < v_secret THEN
    v_hint := 'too_low';
    v_min := GREATEST(v_min, LEAST(99, p_guess + 1));
  ELSE
    v_hint := 'too_high';
    v_max := LEAST(v_max, GREATEST(1, p_guess - 1));
  END IF;

  v_attempts := v_attempts || jsonb_build_array(
    jsonb_build_object(
      'user_id', auth.uid(),
      'guess', p_guess,
      'hint', v_hint
    )
  );
  v_count := jsonb_array_length(v_attempts);

  IF NOT v_done AND v_count >= v_max_attempts THEN
    v_done := true;
    v_is_draw := true;
  END IF;

  UPDATE public.game_sessions
  SET state = jsonb_build_object(
        'min_hint', v_min,
        'max_hint', v_max,
        'max_attempts', v_max_attempts,
        'attempts', v_attempts,
        'revealed_secret', CASE WHEN v_done THEN v_secret ELSE null END
      ),
      current_turn_user_id = CASE
        WHEN v_done THEN NULL
        WHEN auth.uid() = v_session.player1_id THEN v_session.player2_id
        ELSE v_session.player1_id
      END,
      winner_id = v_winner,
      is_draw = v_is_draw,
      status = CASE WHEN v_done THEN 'completed' ELSE 'active' END,
      ended_at = CASE WHEN v_done THEN now() ELSE NULL END
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  IF v_session.status = 'completed' THEN
    SELECT count(*) INTO v_p1_guesses
    FROM jsonb_array_elements(v_attempts) el
    WHERE (el ->> 'user_id')::uuid = v_session.player1_id;

    SELECT count(*) INTO v_p2_guesses
    FROM jsonb_array_elements(v_attempts) el
    WHERE (el ->> 'user_id')::uuid = v_session.player2_id;

    PERFORM public.finalize_match_result(
      v_session.id,
      v_p1_guesses,
      v_p2_guesses,
      jsonb_build_object('secret_number', v_secret, 'total_attempts', v_count)
    );
  END IF;

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_connect4_move(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_checkers_move(uuid, jsonb, uuid, jsonb, uuid, boolean, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_chess_move(uuid, text, text, text, text, boolean, uuid, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_number_guess(uuid, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.submit_connect4_move(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_checkers_move(uuid, jsonb, uuid, jsonb, uuid, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_chess_move(uuid, text, text, text, text, boolean, uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_number_guess(uuid, integer) TO authenticated;
