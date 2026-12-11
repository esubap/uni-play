-- ==============================================================================
-- UNI PLAY — STAGE 13 FIXES: CASE-PRESERVING USERNAMES & ASCII MATH OPERATORS
-- Run in Supabase Dashboard -> SQL Editor -> New Query
-- ==============================================================================

-- 1. Allow uppercase + lowercase letters, numbers, and underscores in usernames (3..24 chars)
-- while keeping case-insensitive uniqueness so @Esube and @esube cannot both register.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_username_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_username_check CHECK (username ~ '^[A-Za-z0-9_]{3,24}$');

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower
  ON public.profiles (lower(username));

CREATE OR REPLACE FUNCTION public.handle_confirmed_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username text;
  v_full_name text;
  v_university text;
  v_department text;
  v_year text;
  v_lang text;
  v_theme text;
BEGIN
  IF NEW.email_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;

  v_username := trim(coalesce(NEW.raw_user_meta_data ->> 'username', ''));
  IF v_username !~ '^[A-Za-z0-9_]{3,24}$' THEN
    v_username := 'user_' || replace(substr(NEW.id::text, 1, 8), '-', '');
  END IF;

  v_full_name := coalesce(nullif(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), 'Uni Play Member');
  v_university := coalesce(nullif(trim(NEW.raw_user_meta_data ->> 'university'), ''), 'Community');
  v_department := coalesce(nullif(trim(NEW.raw_user_meta_data ->> 'department'), ''), 'General');
  v_year := coalesce(nullif(trim(NEW.raw_user_meta_data ->> 'academic_year'), ''), 'Year 1');
  v_lang := coalesce(NEW.raw_user_meta_data ->> 'preferred_language', 'en');
  IF v_lang NOT IN ('en', 'am', 'om') THEN v_lang := 'en'; END IF;
  v_theme := coalesce(NEW.raw_user_meta_data ->> 'preferred_theme', 'dark');
  IF v_theme NOT IN ('dark', 'light') THEN v_theme := 'dark'; END IF;

  INSERT INTO public.profiles (
    id, full_name, username, university, department, academic_year,
    preferred_language, preferred_theme
  )
  VALUES (
    NEW.id, v_full_name, v_username, v_university, v_department, v_year,
    v_lang, v_theme
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_stats (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_username_available(p_username text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE lower(username) = lower(trim(p_username))
  );
$$;

REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO anon, authenticated;

-- 2. Use clean standard ASCII math signs (+, -, *, /) in Math Challenge questions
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
      v_prompt := v_a || ' - ' || v_b || ' = ?';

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
        v_a := 10 + floor(random() * 6)::integer;
        v_b := 10 + floor(random() * 6)::integer;
      END IF;
      v_ans := v_a * v_b;
      v_prompt := v_a || ' * ' || v_b || ' = ?';

    ELSE
      v_b := 2 + floor(random() * 8)::integer;
      v_ans := 1 + floor(random() * GREATEST(2, floor(99 / v_b)::integer))::integer;
      v_a := v_b * v_ans;
      v_prompt := v_a || ' / ' || v_b || ' = ?';
    END IF;

    v_opts := ARRAY[v_ans];
    WHILE array_length(v_opts, 1) < 4 LOOP
      v_delta := (ARRAY[-6, -4, -3, -2, -1, 1, 2, 3, 4, 6, 10, -10])[1 + floor(random() * 12)::integer];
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

-- Fix any existing stored prompts that had unicode or mojibake symbols
UPDATE public.math_questions
SET prompt = replace(
  replace(
    replace(prompt, chr(8722), '-'),
    chr(215), '*'
  ),
  chr(247), '/'
)
WHERE prompt LIKE '%' || chr(8722) || '%'
   OR prompt LIKE '%' || chr(215) || '%'
   OR prompt LIKE '%' || chr(247) || '%';

-- 4. Update Checkers initial board parity so dark squares satisfy (r + c) % 2 = 0
-- (puts the 8-square long diagonal starting on the bottom-right corner for both players)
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
  END IF;
  RETURN '{}'::jsonb;
END;
$$;

-- 5. Allow -1 (unanswered / time's up) in math_answers and add timeout_math_challenge RPC
ALTER TABLE public.math_answers
  DROP CONSTRAINT IF EXISTS math_answers_selected_index_check;

ALTER TABLE public.math_answers
  ADD CONSTRAINT math_answers_selected_index_check CHECK (selected_index BETWEEN -1 AND 3);

CREATE OR REPLACE FUNCTION public.timeout_math_challenge(p_session_id uuid)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_idx integer;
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

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'math-challenge' THEN
    RAISE EXCEPTION 'Math Challenge session not found.';
  END IF;
  IF auth.uid() NOT IN (v_session.player1_id, v_session.player2_id) THEN
    RAISE EXCEPTION 'You are not a player in this match.';
  END IF;
  IF v_session.status = 'completed' THEN
    RETURN v_session;
  END IF;
  IF v_session.status <> 'active' OR v_session.player2_id IS NULL THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;

  FOR v_idx IN 1..10 LOOP
    INSERT INTO public.math_answers (
      session_id, user_id, question_index, selected_index, is_correct
    )
    VALUES (
      v_session.id, auth.uid(), v_idx, -1, false
    )
    ON CONFLICT (session_id, user_id, question_index) DO NOTHING;
  END LOOP;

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

    IF v_winner IS NOT NULL AND GREATEST(v_p1_score, v_p2_score) >= 8 THEN
      INSERT INTO public.user_achievements (user_id, achievement_id)
      SELECT v_winner, id FROM public.achievements WHERE code = 'math_champion'
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.timeout_math_challenge(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.timeout_math_challenge(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
