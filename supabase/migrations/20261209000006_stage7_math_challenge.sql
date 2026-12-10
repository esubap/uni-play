-- ==============================================================================
-- UNI PLAY — STAGE 7 MIGRATION: MATH CHALLENGE (10 QUESTIONS, A–D, REVIEW)
-- Run this script in Supabase SQL Editor after Stage 2–6 migrations.
-- ==============================================================================

-- 1. Math Questions Table (Same 10 ordered questions shared by both players)
CREATE TABLE IF NOT EXISTS public.math_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  question_index integer NOT NULL CHECK (question_index BETWEEN 1 AND 10),
  prompt text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('+', '-', '*', '/')),
  options jsonb NOT NULL,
  correct_index integer NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, question_index)
);

CREATE INDEX IF NOT EXISTS idx_math_questions_session ON public.math_questions(session_id, question_index);

-- 2. Math Answers Table (One immutable answer per player per question)
CREATE TABLE IF NOT EXISTS public.math_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  question_index integer NOT NULL CHECK (question_index BETWEEN 1 AND 10),
  selected_index integer NOT NULL CHECK (selected_index BETWEEN 0 AND 3),
  is_correct boolean NOT NULL,
  answered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, user_id, question_index)
);

CREATE INDEX IF NOT EXISTS idx_math_answers_session_user ON public.math_answers(session_id, user_id);

-- RLS: Keep correct_index completely hidden from direct client queries until match completes
ALTER TABLE public.math_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.math_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Players can view their own math answers or all after match ends" ON public.math_answers;
CREATE POLICY "Players can view their own math answers or all after match ends"
  ON public.math_answers
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.game_sessions s
      WHERE s.id = session_id
        AND s.status = 'completed'
        AND auth.uid() IN (s.player1_id, s.player2_id)
    )
  );

-- 3. Server-Side 10-Question Mental Math Generator
-- Operands: strictly 1-digit & 2-digit (1..99), exact division, non-negative subtraction
CREATE OR REPLACE FUNCTION public.generate_math_challenge_questions(p_session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ops text[] := ARRAY['+', '-', '*', '/'];
  v_op text;
  v_a integer;
  v_b integer;
  v_ans integer;
  v_prompt text;
  v_opts integer[];
  v_candidate integer;
  v_delta integer;
  v_shuffled integer[];
  v_correct_idx integer;
  v_idx integer;
  v_combo integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.math_questions WHERE session_id = p_session_id) THEN
    RETURN;
  END IF;

  FOR v_idx IN 1..10 LOOP
    -- Balanced mix across +, -, *, /
    v_op := v_ops[1 + ((v_idx - 1 + floor(random() * 4)::integer) % 4)];

    IF v_op = '+' THEN
      v_combo := floor(random() * 4)::integer;
      IF v_combo = 0 THEN
        v_a := 1 + floor(random() * 9)::integer;
        v_b := 1 + floor(random() * 9)::integer;
      ELSIF v_combo = 1 THEN
        v_a := 10 + floor(random() * 45)::integer;
        v_b := 1 + floor(random() * 9)::integer;
      ELSIF v_combo = 2 THEN
        v_a := 1 + floor(random() * 9)::integer;
        v_b := 10 + floor(random() * 45)::integer;
      ELSE
        v_a := 10 + floor(random() * 40)::integer;
        v_b := 10 + floor(random() * 40)::integer;
      END IF;
      v_ans := v_a + v_b;
      v_prompt := v_a || ' + ' || v_b || ' = ?';

    ELSIF v_op = '-' THEN
      v_a := 10 + floor(random() * 75)::integer;
      v_b := 1 + floor(random() * LEAST(v_a, 45))::integer;
      v_ans := v_a - v_b;
      v_prompt := v_a || ' − ' || v_b || ' = ?';

    ELSIF v_op = '*' THEN
      v_combo := floor(random() * 4)::integer;
      IF v_combo = 0 THEN
        v_a := 2 + floor(random() * 8)::integer;
        v_b := 2 + floor(random() * 8)::integer;
      ELSIF v_combo = 1 THEN
        v_a := 10 + floor(random() * 10)::integer;
        v_b := 2 + floor(random() * 7)::integer;
      ELSIF v_combo = 2 THEN
        v_a := 2 + floor(random() * 7)::integer;
        v_b := 10 + floor(random() * 10)::integer;
      ELSE
        -- Manageable 2-digit x 2-digit mental multiplication
        v_a := 10 + floor(random() * 6)::integer;
        v_b := 10 + floor(random() * 6)::integer;
      END IF;
      v_ans := v_a * v_b;
      v_prompt := v_a || ' × ' || v_b || ' = ?';

    ELSE
      -- Exact whole-number division (never divide by zero; dividend <= 99)
      v_b := 2 + floor(random() * 8)::integer; -- 2..9
      v_ans := 1 + floor(random() * GREATEST(2, floor(99 / v_b)::integer))::integer;
      v_a := v_b * v_ans;
      v_prompt := v_a || ' ÷ ' || v_b || ' = ?';
    END IF;

    -- Build 4 distinct believable choices near v_ans
    v_opts := ARRAY[v_ans];
    WHILE array_length(v_opts, 1) < 4 LOOP
      v_delta := (ARRAY[-6, -4, -3, -2, -1, 1, 2, 3, 4, 6, 10, -10])[1 + floor(random() * 12)::integer];
      v_candidate := v_ans + v_delta;
      IF v_candidate >= 0 AND NOT (v_candidate = ANY(v_opts)) THEN
        v_opts := array_append(v_opts, v_candidate);
      END IF;
    END LOOP;

    -- Shuffle options randomly
    SELECT array_agg(val ORDER BY random()) INTO v_shuffled
    FROM unnest(v_opts) AS val;

    v_correct_idx := array_position(v_shuffled, v_ans) - 1;

    INSERT INTO public.math_questions (
      session_id, question_index, prompt, operation, options, correct_index
    )
    VALUES (
      p_session_id, v_idx, v_prompt, v_op, to_jsonb(v_shuffled), v_correct_idx
    );
  END LOOP;
END;
$$;

-- 4. Update build_initial_game_state to include math-challenge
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
  ELSIF p_game_slug = 'math-challenge' THEN
    RETURN jsonb_build_object(
      'total_questions', 10,
      'p1_answered', 0,
      'p2_answered', 0,
      'p1_score', 0,
      'p2_score', 0
    );
  END IF;
  RETURN '{}'::jsonb;
END;
$$;

-- 5. Update create_game_session & request_rematch to generate 10 math questions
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
  ELSIF p_game_slug = 'math-challenge' THEN
    PERFORM public.generate_math_challenge_questions(v_row.id);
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
    ELSIF v_session.game_slug = 'math-challenge' THEN
      PERFORM public.generate_math_challenge_questions(v_next_session.id);
    END IF;

    UPDATE public.game_sessions
    SET rematch_session_id = v_next_session.id
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  RETURN v_session;
END;
$$;

-- 6. Safe RPC: Fetch Math Questions (omits correct_index until match is completed)
CREATE OR REPLACE FUNCTION public.get_math_questions_for_session(p_session_id uuid)
RETURNS TABLE (
  question_index integer,
  prompt text,
  operation text,
  options jsonb,
  correct_index integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id;
  IF NOT FOUND OR auth.uid() NOT IN (v_session.player1_id, v_session.player2_id) THEN
    RAISE EXCEPTION 'Unauthorized session access.';
  END IF;

  RETURN QUERY
  SELECT
    q.question_index,
    q.prompt,
    q.operation,
    q.options,
    CASE WHEN v_session.status = 'completed' THEN q.correct_index ELSE NULL END AS correct_index
  FROM public.math_questions q
  WHERE q.session_id = p_session_id
  ORDER BY q.question_index ASC;
END;
$$;

-- 7. RPC: Submit Math Answer (Authoritative scoring out of 10 + math_champion award)
CREATE OR REPLACE FUNCTION public.submit_math_answer(
  p_session_id uuid,
  p_question_index integer,
  p_selected_index integer
)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_correct_index integer;
  v_is_correct boolean;
  v_p1_answered integer;
  v_p2_answered integer;
  v_p1_score integer;
  v_p2_score integer;
  v_done boolean := false;
  v_winner uuid := null;
  v_is_draw boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_question_index < 1 OR p_question_index > 10 THEN
    RAISE EXCEPTION 'Invalid question index.';
  END IF;
  IF p_selected_index < 0 OR p_selected_index > 3 THEN
    RAISE EXCEPTION 'Invalid answer choice.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'math-challenge' THEN
    RAISE EXCEPTION 'Math Challenge session not found.';
  END IF;
  IF v_session.status <> 'active' OR v_session.player2_id IS NULL THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;
  IF auth.uid() NOT IN (v_session.player1_id, v_session.player2_id) THEN
    RAISE EXCEPTION 'You are not a player in this match.';
  END IF;

  SELECT correct_index INTO v_correct_index
  FROM public.math_questions
  WHERE session_id = v_session.id AND question_index = p_question_index;

  IF v_correct_index IS NULL THEN
    RAISE EXCEPTION 'Question not found.';
  END IF;

  v_is_correct := (p_selected_index = v_correct_index);

  INSERT INTO public.math_answers (
    session_id, user_id, question_index, selected_index, is_correct
  )
  VALUES (
    v_session.id, auth.uid(), p_question_index, p_selected_index, v_is_correct
  )
  ON CONFLICT (session_id, user_id, question_index) DO NOTHING;

  SELECT count(*)::integer, coalesce(sum(CASE WHEN is_correct THEN 1 ELSE 0 END), 0)::integer
  INTO v_p1_answered, v_p1_score
  FROM public.math_answers
  WHERE session_id = v_session.id AND user_id = v_session.player1_id;

  SELECT count(*)::integer, coalesce(sum(CASE WHEN is_correct THEN 1 ELSE 0 END), 0)::integer
  INTO v_p2_answered, v_p2_score
  FROM public.math_answers
  WHERE session_id = v_session.id AND user_id = v_session.player2_id;

  IF v_p1_answered >= 10 AND v_p2_answered >= 10 THEN
    v_done := true;
    IF v_p1_score > v_p2_score THEN
      v_winner := v_session.player1_id;
    ELSIF v_p2_score > v_p1_score THEN
      v_winner := v_session.player2_id;
    ELSE
      v_is_draw := true;
    END IF;
  END IF;

  UPDATE public.game_sessions
  SET state = jsonb_build_object(
        'total_questions', 10,
        'p1_answered', v_p1_answered,
        'p2_answered', v_p2_answered,
        'p1_score', CASE WHEN v_done THEN v_p1_score ELSE 0 END,
        'p2_score', CASE WHEN v_done THEN v_p2_score ELSE 0 END
      ),
      winner_id = v_winner,
      is_draw = v_is_draw,
      status = CASE WHEN v_done THEN 'completed' ELSE 'active' END,
      ended_at = CASE WHEN v_done THEN now() ELSE NULL END
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  IF v_session.status = 'completed' THEN
    PERFORM public.finalize_match_result(
      v_session.id,
      v_p1_score,
      v_p2_score,
      jsonb_build_object(
        'total_questions', 10,
        'p1_correct', v_p1_score,
        'p2_correct', v_p2_score
      )
    );

    -- Award math_champion if winner scored 8 or higher out of 10
    IF v_winner IS NOT NULL AND GREATEST(v_p1_score, v_p2_score) >= 8 THEN
      INSERT INTO public.user_achievements (user_id, achievement_id)
      SELECT v_winner, id FROM public.achievements WHERE code = 'math_champion'
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.get_math_questions_for_session(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_math_answer(uuid, integer, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_math_questions_for_session(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_math_answer(uuid, integer, integer) TO authenticated;
