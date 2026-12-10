-- ==============================================================================
-- UNI PLAY — STAGE 12 MIGRATION: REMATCH NOTIFICATIONS & RELIABLE REPLAY
-- ==============================================================================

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
  v_opponent_id uuid;
  v_sender_name text;
  v_was_already_accepted boolean;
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

  v_was_already_accepted := CASE
    WHEN auth.uid() = v_session.player1_id THEN v_session.rematch_p1_accepted
    ELSE v_session.rematch_p2_accepted
  END;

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

    -- Swap starting player on rematch for fairness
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
    ELSIF v_session.game_slug = 'math-challenge' THEN
      PERFORM public.generate_math_challenge_questions(v_next_session.id);
    END IF;

    UPDATE public.game_sessions
    SET rematch_session_id = v_next_session.id
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  ELSIF NOT v_was_already_accepted AND v_session.player2_id IS NOT NULL THEN
    -- Notify opponent if they are on another screen so they can Accept & Play Again from top banner
    v_opponent_id := CASE
      WHEN auth.uid() = v_session.player1_id THEN v_session.player2_id
      ELSE v_session.player1_id
    END;

    SELECT full_name INTO v_sender_name FROM public.profiles WHERE id = auth.uid();

    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      v_opponent_id,
      'game_invite',
      coalesce(v_sender_name, 'Opponent') || ' wants to play again!',
      'Rematch request for ' || v_session.game_slug || ' — tap Accept & Play to start.',
      '/games/' || v_session.game_slug || '?rematch=' || v_session.id
    );
  END IF;

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.request_rematch(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_rematch(uuid) TO authenticated;
