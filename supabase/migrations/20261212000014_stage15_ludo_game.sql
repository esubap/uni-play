-- ==============================================================================
-- UNI PLAY — STAGE 15 MIGRATION: STANDARD LUDO GAME
-- Run this script in Supabase SQL Editor.
-- ==============================================================================

-- 1. Register Ludo in the games catalog
INSERT INTO public.games (slug, name, category)
VALUES ('ludo', 'Ludo', 'strategy')
ON CONFLICT (slug) DO NOTHING;

-- 2. Update build_initial_game_state to initialize Ludo while preserving all existing games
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
    RETURN jsonb_build_object(
      'p1_tokens', jsonb_build_array(-1, -1, -1, -1),
      'p2_tokens', jsonb_build_array(-1, -1, -1, -1),
      'dice', null,
      'phase', 'roll',
      'consecutive_sixes', 0,
      'last_event', 'start',
      'p1_captures', 0,
      'p2_captures', 0,
      'rolls_count', 0
    );
  END IF;
  RETURN '{}'::jsonb;
END;
$$;

-- 3. Authoritative Ludo Dice Roll RPC (prevents client-side dice spoofing)
CREATE OR REPLACE FUNCTION public.roll_ludo_dice(p_session_id uuid)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_dice integer;
  v_is_p1 boolean;
  v_tokens integer[];
  v_consecutive integer;
  v_rolls integer;
  v_opp uuid;
  v_has_legal boolean := false;
  v_pos integer;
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

  v_is_p1 := (auth.uid() = v_session.player1_id);
  v_opp := CASE WHEN v_is_p1 THEN v_session.player2_id ELSE v_session.player1_id END;
  v_consecutive := coalesce((v_session.state ->> 'consecutive_sixes')::integer, 0);
  v_rolls := coalesce((v_session.state ->> 'rolls_count')::integer, 0) + 1;

  v_dice := 1 + floor(random() * 6)::integer;

  SELECT array_agg(val::integer)
  INTO v_tokens
  FROM jsonb_array_elements_text(
    CASE WHEN v_is_p1 THEN v_session.state -> 'p1_tokens' ELSE v_session.state -> 'p2_tokens' END
  ) AS val;

  -- Three consecutive 6s forfeits the roll and passes turn
  IF v_dice = 6 AND v_consecutive >= 2 THEN
    UPDATE public.game_sessions
    SET current_turn_user_id = v_opp,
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
    SET current_turn_user_id = v_opp,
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

-- 4. Authoritative Ludo Token Move RPC (validates rules, captures, safe squares, home & win)
CREATE OR REPLACE FUNCTION public.submit_ludo_move(p_session_id uuid, p_token_index integer)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_is_p1 boolean;
  v_opp uuid;
  v_dice integer;
  v_my_tokens integer[];
  v_opp_tokens integer[];
  v_cur integer;
  v_next integer;
  v_my_offset integer;
  v_opp_offset integer;
  v_my_global integer;
  v_opp_global integer;
  v_safe integer[] := ARRAY[1, 9, 14, 22, 27, 35, 40, 48];
  v_captured integer := 0;
  v_left_yard boolean := false;
  v_won boolean := true;
  v_bonus boolean := false;
  v_event text;
  v_p1_tokens integer[];
  v_p2_tokens integer[];
  v_p1_caps integer;
  v_p2_caps integer;
  v_p1_home integer := 0;
  v_p2_home integer := 0;
  v_consec integer;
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

  v_is_p1 := (auth.uid() = v_session.player1_id);
  v_opp := CASE WHEN v_is_p1 THEN v_session.player2_id ELSE v_session.player1_id END;
  v_my_offset := CASE WHEN v_is_p1 THEN 40 ELSE 14 END;
  v_opp_offset := CASE WHEN v_is_p1 THEN 14 ELSE 40 END;

  SELECT array_agg(val::integer) INTO v_my_tokens
  FROM jsonb_array_elements_text(
    CASE WHEN v_is_p1 THEN v_session.state -> 'p1_tokens' ELSE v_session.state -> 'p2_tokens' END
  ) AS val;

  SELECT array_agg(val::integer) INTO v_opp_tokens
  FROM jsonb_array_elements_text(
    CASE WHEN v_is_p1 THEN v_session.state -> 'p2_tokens' ELSE v_session.state -> 'p1_tokens' END
  ) AS val;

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

  -- Check capture on non-safe main track squares (0..50)
  IF v_next >= 0 AND v_next <= 50 THEN
    v_my_global := (v_my_offset + v_next) % 52;
    IF NOT (v_my_global = ANY(v_safe)) THEN
      FOR i IN 1..4 LOOP
        IF v_opp_tokens[i] BETWEEN 0 AND 50 THEN
          v_opp_global := (v_opp_offset + v_opp_tokens[i]) % 52;
          IF v_opp_global = v_my_global THEN
            v_opp_tokens[i] := -1;
            v_captured := v_captured + 1;
          END IF;
        END IF;
      END LOOP;
    END IF;
  END IF;

  FOR i IN 1..4 LOOP
    IF v_my_tokens[i] <> 56 THEN
      v_won := false;
    END IF;
  END LOOP;

  IF v_is_p1 THEN
    v_p1_tokens := v_my_tokens;
    v_p2_tokens := v_opp_tokens;
  ELSE
    v_p1_tokens := v_opp_tokens;
    v_p2_tokens := v_my_tokens;
  END IF;

  v_p1_caps := coalesce((v_session.state ->> 'p1_captures')::integer, 0) + (CASE WHEN v_is_p1 THEN v_captured ELSE 0 END);
  v_p2_caps := coalesce((v_session.state ->> 'p2_captures')::integer, 0) + (CASE WHEN NOT v_is_p1 THEN v_captured ELSE 0 END);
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
  SET current_turn_user_id = CASE WHEN v_won THEN NULL WHEN v_bonus THEN auth.uid() ELSE v_opp END,
      status = CASE WHEN v_won THEN 'completed' ELSE 'active' END,
      winner_id = CASE WHEN v_won THEN auth.uid() ELSE NULL END,
      is_draw = false,
      ended_at = CASE WHEN v_won THEN now() ELSE NULL END,
      state = jsonb_build_object(
        'p1_tokens', to_jsonb(v_p1_tokens),
        'p2_tokens', to_jsonb(v_p2_tokens),
        'dice', v_dice,
        'phase', 'roll',
        'consecutive_sixes', CASE WHEN v_bonus AND v_dice = 6 THEN v_consec ELSE 0 END,
        'last_event', v_event,
        'p1_captures', v_p1_caps,
        'p2_captures', v_p2_caps,
        'rolls_count', coalesce((v_session.state ->> 'rolls_count')::integer, 0)
      )
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  IF v_won THEN
    FOR i IN 1..4 LOOP
      IF v_p1_tokens[i] = 56 THEN v_p1_home := v_p1_home + 1; END IF;
      IF v_p2_tokens[i] = 56 THEN v_p2_home := v_p2_home + 1; END IF;
    END LOOP;

    PERFORM public.finalize_match_result(
      v_session.id,
      v_p1_home,
      v_p2_home,
      jsonb_build_object(
        'p1_home', v_p1_home,
        'p2_home', v_p2_home,
        'p1_captures', v_p1_caps,
        'p2_captures', v_p2_caps
      )
    );
  END IF;

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.roll_ludo_dice(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_ludo_move(uuid, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.roll_ludo_dice(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_ludo_move(uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
