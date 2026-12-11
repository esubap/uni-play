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

NOTIFY pgrst, 'reload schema';
