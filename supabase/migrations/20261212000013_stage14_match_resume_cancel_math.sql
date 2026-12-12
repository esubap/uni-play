-- ==============================================================================
-- UNI PLAY — STAGE 14 MIGRATION: HARDER MATH CHALLENGE + CANCEL ON QUIT
-- Run this script in Supabase SQL Editor.
-- ==============================================================================

-- 1. Harder Math Challenge generator:
--    - No 1-digit x 1-digit operations
--    - Addition & Subtraction: strictly 2-digit (+/-) 2-digit
--    - Multiplication & Division: 2-digit (*/÷) 1-digit or 2-digit (exact integer division)
--    - Distractors share the same last digit (2, 3, or all 4 choices) and stay close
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
  v_min_q integer;
  v_max_q integer;
  v_same_target integer;
  v_same_added integer;
  v_same_pool integer[];
  v_close_pool integer[];
BEGIN
  IF EXISTS (SELECT 1 FROM public.math_questions WHERE session_id = p_session_id) THEN
    RETURN;
  END IF;

  FOR v_idx IN 1..10 LOOP
    v_op := v_ops[1 + ((v_idx - 1 + floor(random() * 4)::integer) % 4)];

    IF v_op = '+' THEN
      -- Strictly 2-digit + 2-digit
      v_a := 12 + floor(random() * 78)::integer;
      v_b := 12 + floor(random() * 78)::integer;
      v_ans := v_a + v_b;
      v_prompt := v_a || ' + ' || v_b || ' = ?';

    ELSIF v_op = '-' THEN
      -- Strictly 2-digit - 2-digit with positive/non-negative difference
      v_a := 25 + floor(random() * 74)::integer;
      v_b := 11 + floor(random() * GREATEST(1, v_a - 11))::integer;
      v_ans := v_a - v_b;
      v_prompt := v_a || ' - ' || v_b || ' = ?';

    ELSIF v_op = '*' THEN
      -- 2-digit * 1-digit or 2-digit * 2-digit (no 1-digit * 1-digit)
      v_combo := floor(random() * 3)::integer;
      IF v_combo = 0 THEN
        v_a := 12 + floor(random() * 38)::integer;
        v_b := 3 + floor(random() * 7)::integer;
      ELSIF v_combo = 1 THEN
        v_a := 3 + floor(random() * 7)::integer;
        v_b := 12 + floor(random() * 38)::integer;
      ELSE
        v_a := 11 + floor(random() * 15)::integer;
        v_b := 11 + floor(random() * 12)::integer;
      END IF;
      v_ans := v_a * v_b;
      v_prompt := v_a || ' * ' || v_b || ' = ?';

    ELSE
      -- 2-digit / 1-digit or 2-digit / 2-digit with exact integer result
      v_combo := floor(random() * 2)::integer;
      IF v_combo = 0 THEN
        v_b := 2 + floor(random() * 8)::integer;
        v_min_q := GREATEST(2, ceil(12.0 / v_b)::integer);
        v_max_q := GREATEST(v_min_q, floor(99.0 / v_b)::integer);
        v_ans := v_min_q + floor(random() * (v_max_q - v_min_q + 1))::integer;
        v_a := v_b * v_ans;
      ELSE
        v_b := 11 + floor(random() * 35)::integer;
        v_max_q := GREATEST(2, floor(99.0 / v_b)::integer);
        v_ans := 2 + floor(random() * GREATEST(1, v_max_q - 1))::integer;
        v_a := v_b * v_ans;
      END IF;
      v_prompt := v_a || ' / ' || v_b || ' = ?';
    END IF;

    -- Build tricky nearby choices where 2, 3, or all 4 options share the same last digit
    v_opts := ARRAY[v_ans];
    v_same_target := (ARRAY[1, 2, 2, 3, 3, 3])[1 + floor(random() * 6)::integer];
    v_same_added := 0;

    SELECT array_agg(val ORDER BY random()) INTO v_same_pool
    FROM unnest(ARRAY[-20, -10, 10, 20, -30, 30, 40, 50]) AS val;

    FOREACH v_delta IN ARRAY v_same_pool LOOP
      EXIT WHEN v_same_added >= v_same_target OR array_length(v_opts, 1) >= 4;
      v_candidate := v_ans + v_delta;
      IF v_candidate >= 0 AND NOT (v_candidate = ANY(v_opts)) THEN
        v_opts := array_append(v_opts, v_candidate);
        v_same_added := v_same_added + 1;
      END IF;
    END LOOP;

    SELECT array_agg(val ORDER BY random()) INTO v_close_pool
    FROM unnest(ARRAY[-2, 2, -1, 1, -4, 4, -3, 3, -10, 10, 20, 30]) AS val;

    FOREACH v_delta IN ARRAY v_close_pool LOOP
      EXIT WHEN array_length(v_opts, 1) >= 4;
      v_candidate := v_ans + v_delta;
      IF v_candidate >= 0 AND NOT (v_candidate = ANY(v_opts)) THEN
        v_opts := array_append(v_opts, v_candidate);
      END IF;
    END LOOP;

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

-- 2. Leaving / Quitting a waiting or active match cancels it cleanly with NO winner and NO loser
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
  IF NOT FOUND OR auth.uid() NOT IN (v_session.player1_id, v_session.player2_id) THEN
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

NOTIFY pgrst, 'reload schema';
