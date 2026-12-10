-- ==============================================================================
-- UNI PLAY â€” STAGE 2 MIGRATION: PROFILES, USER STATS, AUTH TRIGGERS & AVATARS
-- Run this script in the Supabase SQL Editor (Project -> SQL Editor -> New Query).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Enums
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('user', 'moderator', 'admin', 'super_admin');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'account_status') THEN
    CREATE TYPE public.account_status AS ENUM ('active', 'suspended', 'banned');
  END IF;
END $$;

-- 2. Profiles Table (Never stores private email addresses or passwords)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 80),
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,24}$'),
  university text NOT NULL CHECK (char_length(trim(university)) BETWEEN 2 AND 120),
  department text NOT NULL CHECK (char_length(trim(department)) BETWEEN 2 AND 120),
  academic_year text NOT NULL CHECK (char_length(trim(academic_year)) BETWEEN 1 AND 40),
  avatar_url text,
  bio text CHECK (bio IS NULL OR char_length(bio) <= 300),
  role public.user_role NOT NULL DEFAULT 'user',
  status public.account_status NOT NULL DEFAULT 'active',
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'am', 'om')),
  preferred_theme text NOT NULL DEFAULT 'dark' CHECK (preferred_theme IN ('dark', 'light')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- 3. User Stats Table (Updated authoritatively on server, read-only from client)
CREATE TABLE IF NOT EXISTS public.user_stats (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  wins integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses integer NOT NULL DEFAULT 0 CHECK (losses >= 0),
  draws integer NOT NULL DEFAULT 0 CHECK (draws >= 0),
  total_games integer NOT NULL DEFAULT 0 CHECK (total_games >= 0),
  points integer NOT NULL DEFAULT 0 CHECK (points >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_stats_points ON public.user_stats(points DESC);

-- 4. Timestamp Helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_stats_updated_at ON public.user_stats;
CREATE TRIGGER trg_user_stats_updated_at
  BEFORE UPDATE ON public.user_stats
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Security Guard: Prevent users from modifying their own role or account status
CREATE OR REPLACE FUNCTION public.prevent_self_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status) THEN
    IF current_setting('app.admin_override', true) IS DISTINCT FROM 'true'
       AND current_setting('role', true) NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Unauthorized attempt to modify role or account status.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_privilege_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_privilege_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_self_privilege_escalation();

-- 6. Automatically create/activate profile & stats once email OTP is verified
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

  v_username := lower(trim(coalesce(NEW.raw_user_meta_data ->> 'username', '')));
  IF v_username !~ '^[a-z0-9_]{3,24}$' THEN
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

DROP TRIGGER IF EXISTS on_auth_user_confirmed ON auth.users;
CREATE TRIGGER on_auth_user_confirmed
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_confirmed_user();

-- 7. Safe Username Availability RPC (usable during registration)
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
    WHERE username = lower(trim(p_username))
  );
$$;

REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO anon, authenticated;

-- 8. Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_stats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view profiles" ON public.profiles;
CREATE POLICY "Authenticated users can view profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Authenticated users can view user_stats" ON public.user_stats;
CREATE POLICY "Authenticated users can view user_stats"
  ON public.user_stats
  FOR SELECT
  TO authenticated
  USING (true);

-- 9. Storage Bucket: avatars (max 2 MB, jpg/png/webp only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public avatar read access" ON storage.objects;
CREATE POLICY "Public avatar read access"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users can upload own avatar" ON storage.objects;
CREATE POLICY "Users can upload own avatar"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Users can update own avatar" ON storage.objects;
CREATE POLICY "Users can update own avatar"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Users can delete own avatar" ON storage.objects;
CREATE POLICY "Users can delete own avatar"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );


-- ==============================================================================
-- UNI PLAY â€” STAGE 3 MIGRATION: ACHIEVEMENTS & PROFILE EXTENSIONS
-- Run this script in Supabase SQL Editor after the Stage 2 migration.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  title_key text NOT NULL,
  description_key text NOT NULL,
  icon text NOT NULL DEFAULT 'trophy',
  points_reward integer NOT NULL DEFAULT 10 CHECK (points_reward >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_id uuid NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
  earned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user_id
  ON public.user_achievements(user_id);

-- Row Level Security
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view achievements" ON public.achievements;
CREATE POLICY "Authenticated users can view achievements"
  ON public.achievements
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can view earned achievements" ON public.user_achievements;
CREATE POLICY "Authenticated users can view earned achievements"
  ON public.user_achievements
  FOR SELECT
  TO authenticated
  USING (true);

-- Seed core Uni Play achievements (Section 13)
INSERT INTO public.achievements (code, title_key, description_key, icon, points_reward)
VALUES
  ('first_victory', 'achievements.items.first_victory.title', 'achievements.items.first_victory.description', 'award', 25),
  ('five_wins', 'achievements.items.five_wins.title', 'achievements.items.five_wins.description', 'flame', 50),
  ('ten_wins', 'achievements.items.ten_wins.title', 'achievements.items.ten_wins.description', 'crown', 100),
  ('xo_champion', 'achievements.items.xo_champion.title', 'achievements.items.xo_champion.description', 'grid', 60),
  ('math_champion', 'achievements.items.math_champion.title', 'achievements.items.math_champion.description', 'calculator', 75),
  ('chess_champion', 'achievements.items.chess_champion.title', 'achievements.items.chess_champion.description', 'shield', 80),
  ('social_connector', 'achievements.items.social_connector.title', 'achievements.items.social_connector.description', 'heart', 40)
ON CONFLICT (code) DO NOTHING;


-- ==============================================================================
-- UNI PLAY â€” STAGE 4 MIGRATION: ADMIN ROLES, MODERATION, REPORTS & LOGS
-- Run this script in Supabase SQL Editor after Stage 2 & Stage 3 migrations.
-- ==============================================================================

-- 1. Moderation metadata on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS suspended_until timestamptz,
  ADD COLUMN IF NOT EXISTS moderation_reason text;

-- 2. Reports Table
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_type text NOT NULL CHECK (target_type IN ('user', 'post', 'message', 'match', 'other')),
  target_id uuid,
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 3 AND 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution_note text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON public.reports(status, created_at DESC);

-- 3. Announcements Table
CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 2 AND 2000),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_announcements_updated_at ON public.announcements;
CREATE TRIGGER trg_announcements_updated_at
  BEFORE UPDATE ON public.announcements
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Admin Activity Logs Table
CREATE TABLE IF NOT EXISTS public.admin_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_created_at ON public.admin_logs(created_at DESC);

-- 5. Role Helper Functions
CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'active'
      AND role IN ('moderator', 'admin', 'super_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'active'
      AND role IN ('admin', 'super_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'active'
      AND role = 'super_admin'
  );
$$;

-- 6. Secure RPC: Moderate Account Status (Suspend / Ban / Restore)
CREATE OR REPLACE FUNCTION public.admin_update_account_status(
  p_target_user_id uuid,
  p_new_status public.account_status,
  p_reason text DEFAULT NULL,
  p_suspended_until timestamptz DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role public.user_role;
  v_target_role public.user_role;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized: staff privileges required.';
  END IF;

  IF p_target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own account status.';
  END IF;

  SELECT role INTO v_actor_role FROM public.profiles WHERE id = auth.uid();
  SELECT role INTO v_target_role FROM public.profiles WHERE id = p_target_user_id;

  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'Target user not found.';
  END IF;

  IF v_target_role = 'super_admin' AND v_actor_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Only a Super Admin can moderate a Super Admin account.';
  END IF;

  IF v_actor_role = 'moderator' AND v_target_role IN ('admin', 'super_admin', 'moderator') THEN
    RAISE EXCEPTION 'Moderators can only moderate standard user accounts.';
  END IF;

  PERFORM set_config('app.admin_override', 'true', true);

  UPDATE public.profiles
  SET status = p_new_status,
      moderation_reason = nullif(trim(coalesce(p_reason, '')), ''),
      suspended_until = CASE WHEN p_new_status = 'suspended' THEN p_suspended_until ELSE NULL END
  WHERE id = p_target_user_id;

  INSERT INTO public.admin_logs (actor_id, action, target_user_id, details)
  VALUES (
    auth.uid(),
    'account_status_changed',
    p_target_user_id,
    jsonb_build_object(
      'new_status', p_new_status,
      'reason', p_reason,
      'suspended_until', p_suspended_until
    )
  );
END;
$$;

-- 7. Secure RPC: Update User Role (Admin / Super Admin)
CREATE OR REPLACE FUNCTION public.admin_update_user_role(
  p_target_user_id uuid,
  p_new_role public.user_role
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role public.user_role;
  v_target_role public.user_role;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin privileges required.';
  END IF;

  IF p_target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own role.';
  END IF;

  SELECT role INTO v_actor_role FROM public.profiles WHERE id = auth.uid();
  SELECT role INTO v_target_role FROM public.profiles WHERE id = p_target_user_id;

  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'Target user not found.';
  END IF;

  IF v_actor_role <> 'super_admin' AND (v_target_role IN ('admin', 'super_admin') OR p_new_role IN ('admin', 'super_admin')) THEN
    RAISE EXCEPTION 'Only a Super Admin can assign or modify Admin or Super Admin roles.';
  END IF;

  PERFORM set_config('app.admin_override', 'true', true);

  UPDATE public.profiles
  SET role = p_new_role
  WHERE id = p_target_user_id;

  INSERT INTO public.admin_logs (actor_id, action, target_user_id, details)
  VALUES (
    auth.uid(),
    'user_role_changed',
    p_target_user_id,
    jsonb_build_object('previous_role', v_target_role, 'new_role', p_new_role)
  );
END;
$$;

-- 8. Secure RPC: Review & Resolve Report
CREATE OR REPLACE FUNCTION public.admin_resolve_report(
  p_report_id uuid,
  p_status text,
  p_resolution_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_user uuid;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized: staff privileges required.';
  END IF;

  IF p_status NOT IN ('open', 'reviewing', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Invalid report status.';
  END IF;

  UPDATE public.reports
  SET status = p_status,
      resolution_note = nullif(trim(coalesce(p_resolution_note, '')), ''),
      reviewed_by = auth.uid(),
      reviewed_at = now()
  WHERE id = p_report_id
  RETURNING target_user_id INTO v_target_user;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Report not found.';
  END IF;

  INSERT INTO public.admin_logs (actor_id, action, target_user_id, details)
  VALUES (
    auth.uid(),
    'report_reviewed',
    v_target_user,
    jsonb_build_object('report_id', p_report_id, 'status', p_status, 'note', p_resolution_note)
  );
END;
$$;

-- 9. Secure RPCs for Announcements with Audit Logging
CREATE OR REPLACE FUNCTION public.admin_create_announcement(
  p_title text,
  p_body text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin privileges required.';
  END IF;

  INSERT INTO public.announcements (author_id, title, body, is_active)
  VALUES (auth.uid(), trim(p_title), trim(p_body), true)
  RETURNING id INTO v_id;

  INSERT INTO public.admin_logs (actor_id, action, details)
  VALUES (auth.uid(), 'announcement_created', jsonb_build_object('announcement_id', v_id, 'title', trim(p_title)));

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_announcement(
  p_announcement_id uuid,
  p_is_active boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin privileges required.';
  END IF;

  UPDATE public.announcements
  SET is_active = p_is_active
  WHERE id = p_announcement_id;

  INSERT INTO public.admin_logs (actor_id, action, details)
  VALUES (auth.uid(), 'announcement_toggled', jsonb_build_object('announcement_id', p_announcement_id, 'is_active', p_is_active));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_announcement(
  p_announcement_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin privileges required.';
  END IF;

  DELETE FROM public.announcements WHERE id = p_announcement_id;

  INSERT INTO public.admin_logs (actor_id, action, details)
  VALUES (auth.uid(), 'announcement_deleted', jsonb_build_object('announcement_id', p_announcement_id));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_account_status(uuid, public.account_status, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_update_user_role(uuid, public.user_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_resolve_report(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_create_announcement(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_toggle_announcement(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_announcement(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.admin_update_account_status(uuid, public.account_status, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_user_role(uuid, public.user_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_report(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_announcement(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_toggle_announcement(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_announcement(uuid) TO authenticated;

-- 10. Row Level Security Policies
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can create own reports" ON public.reports;
CREATE POLICY "Users can create own reports"
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = reporter_id);

DROP POLICY IF EXISTS "Users can view own reports or staff can view all" ON public.reports;
CREATE POLICY "Users can view own reports or staff can view all"
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = reporter_id OR public.is_staff());

DROP POLICY IF EXISTS "Users can view active announcements or admins all" ON public.announcements;
CREATE POLICY "Users can view active announcements or admins all"
  ON public.announcements
  FOR SELECT
  TO authenticated
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "Staff can view admin logs" ON public.admin_logs;
CREATE POLICY "Staff can view admin logs"
  ON public.admin_logs
  FOR SELECT
  TO authenticated
  USING (public.is_staff());


-- ==============================================================================
-- UNI PLAY â€” STAGE 5 MIGRATION: GAMES, SESSIONS, RESULTS, XO & RPS RPCs
-- Run this script in Supabase SQL Editor after Stage 2, 3, and 4 migrations.
-- ==============================================================================

-- 1. Games Catalog Table
CREATE TABLE IF NOT EXISTS public.games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('quick', 'strategy', 'brain')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.games (slug, name, category)
VALUES
  ('tic-tac-toe', 'Tic Tac Toe (XO)', 'quick'),
  ('rock-paper-scissors', 'Rock Paper Scissors', 'quick'),
  ('connect-four', 'Connect Four', 'strategy'),
  ('checkers', 'Checkers', 'strategy'),
  ('chess', 'Chess', 'strategy'),
  ('number-guessing', 'Number Guessing', 'brain'),
  ('math-challenge', 'Math Challenge', 'brain')
ON CONFLICT (slug) DO NOTHING;

-- 2. Multiplayer Game Sessions Table
CREATE TABLE IF NOT EXISTS public.game_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_slug text NOT NULL REFERENCES public.games(slug),
  room_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'paused', 'completed', 'abandoned')),
  player1_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  player2_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  current_turn_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  winner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_draw boolean NOT NULL DEFAULT false,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  rematch_p1_accepted boolean NOT NULL DEFAULT false,
  rematch_p2_accepted boolean NOT NULL DEFAULT false,
  rematch_session_id uuid REFERENCES public.game_sessions(id) ON DELETE SET NULL,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_game_sessions_status ON public.game_sessions(game_slug, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_game_sessions_players ON public.game_sessions(player1_id, player2_id);

DROP TRIGGER IF EXISTS trg_game_sessions_updated_at ON public.game_sessions;
CREATE TRIGGER trg_game_sessions_updated_at
  BEFORE UPDATE ON public.game_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Authoritative Game Results Table (One row per completed session)
CREATE TABLE IF NOT EXISTS public.game_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL UNIQUE REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  game_slug text NOT NULL REFERENCES public.games(slug),
  player1_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  player2_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  winner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_draw boolean NOT NULL DEFAULT false,
  player1_score integer NOT NULL DEFAULT 0,
  player2_score integer NOT NULL DEFAULT 0,
  duration_seconds integer NOT NULL DEFAULT 0,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_game_results_created ON public.game_results(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_game_results_players ON public.game_results(player1_id, player2_id);

-- 4. Hidden per-round RPS choices (prevents peeking before both players submit)
CREATE TABLE IF NOT EXISTS public.rps_round_moves (
  session_id uuid NOT NULL REFERENCES public.game_sessions(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number >= 1),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  choice text NOT NULL CHECK (choice IN ('rock', 'paper', 'scissors')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, round_number, user_id)
);

-- 5. Helper: Generate 6-character room code
CREATE OR REPLACE FUNCTION public.generate_room_code()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text := '';
  i integer;
BEGIN
  FOR i IN 1..6 LOOP
    v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
  END LOOP;
  RETURN v_code;
END;
$$;

-- 6. Authoritative Finalization Helper (Updates results, stats & achievements once)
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

  -- Prevent duplicate stats updates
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

    -- Award victory-based achievements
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

-- 7. Initial Clean State Builder
CREATE OR REPLACE FUNCTION public.build_initial_game_state(p_game_slug text, p_config jsonb)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_rounds integer;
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
  END IF;
  RETURN '{}'::jsonb;
END;
$$;

-- 8. RPC: Create Session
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

  RETURN v_row;
END;
$$;

-- 9. RPC: Join Session by Room Code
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

  IF v_row.player1_id = auth.uid() OR v_row.player2_id = auth.uid() THEN
    RETURN v_row;
  END IF;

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

-- 10. RPC: Submit Tic Tac Toe (XO) Move
CREATE OR REPLACE FUNCTION public.submit_xo_move(
  p_session_id uuid,
  p_cell integer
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
  v_arr text[];
  i integer;
  v_lines integer[][] := ARRAY[
    ARRAY[1,2,3], ARRAY[4,5,6], ARRAY[7,8,9],
    ARRAY[1,4,7], ARRAY[2,5,8], ARRAY[3,6,9],
    ARRAY[1,5,9], ARRAY[3,5,7]
  ];
  v_line integer[];
  v_win_line jsonb := null;
  v_winner uuid := null;
  v_is_draw boolean := false;
  v_moves integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'tic-tac-toe' THEN
    RAISE EXCEPTION 'XO session not found.';
  END IF;

  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;

  IF v_session.current_turn_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'It is not your turn.';
  END IF;

  IF p_cell < 0 OR p_cell > 8 THEN
    RAISE EXCEPTION 'Invalid cell.';
  END IF;

  v_board := v_session.state -> 'board';
  IF jsonb_typeof(v_board -> p_cell) <> 'null' THEN
    RAISE EXCEPTION 'Cell is already occupied.';
  END IF;

  v_mark := CASE WHEN auth.uid() = v_session.player1_id THEN 'X' ELSE 'O' END;
  v_board := jsonb_set(v_board, ARRAY[p_cell::text], to_jsonb(v_mark));
  v_moves := coalesce((v_session.state ->> 'moves_count')::integer, 0) + 1;

  v_arr := ARRAY[]::text[];
  FOR i IN 0..8 LOOP
    v_arr := array_append(v_arr, nullif(v_board ->> i, ''));
  END LOOP;

  FOREACH v_line SLICE 1 IN ARRAY v_lines LOOP
    IF v_arr[v_line[1]] IS NOT NULL
       AND v_arr[v_line[1]] = v_arr[v_line[2]]
       AND v_arr[v_line[2]] = v_arr[v_line[3]] THEN
      v_win_line := jsonb_build_array(v_line[1] - 1, v_line[2] - 1, v_line[3] - 1);
      v_winner := auth.uid();
      EXIT;
    END IF;
  END LOOP;

  IF v_winner IS NULL AND v_moves >= 9 THEN
    v_is_draw := true;
  END IF;

  UPDATE public.game_sessions
  SET state = jsonb_build_object(
        'board', v_board,
        'winning_line', v_win_line,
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
      jsonb_build_object('board', v_board, 'winning_line', v_win_line, 'moves_count', v_moves)
    );
  END IF;

  RETURN v_session;
END;
$$;

-- 11. RPC: Submit Rock Paper Scissors Move
CREATE OR REPLACE FUNCTION public.submit_rps_move(
  p_session_id uuid,
  p_choice text
)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_round integer;
  v_total_rounds integer;
  v_p1_choice text;
  v_p2_choice text;
  v_p1_score integer;
  v_p2_score integer;
  v_round_winner text;
  v_history jsonb;
  v_needed integer;
  v_match_done boolean := false;
  v_winner uuid := null;
  v_is_draw boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_choice NOT IN ('rock', 'paper', 'scissors') THEN
    RAISE EXCEPTION 'Invalid choice.';
  END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.game_slug <> 'rock-paper-scissors' THEN
    RAISE EXCEPTION 'RPS session not found.';
  END IF;

  IF v_session.status <> 'active' OR v_session.player2_id IS NULL THEN
    RAISE EXCEPTION 'Match is not active.';
  END IF;

  IF auth.uid() NOT IN (v_session.player1_id, v_session.player2_id) THEN
    RAISE EXCEPTION 'You are not a player in this match.';
  END IF;

  v_round := coalesce((v_session.state ->> 'current_round')::integer, 1);
  v_total_rounds := coalesce((v_session.state ->> 'total_rounds')::integer, 3);
  v_p1_score := coalesce((v_session.state ->> 'p1_score')::integer, 0);
  v_p2_score := coalesce((v_session.state ->> 'p2_score')::integer, 0);
  v_history := coalesce(v_session.state -> 'history', '[]'::jsonb);

  INSERT INTO public.rps_round_moves (session_id, round_number, user_id, choice)
  VALUES (v_session.id, v_round, auth.uid(), p_choice)
  ON CONFLICT (session_id, round_number, user_id) DO NOTHING;

  SELECT choice INTO v_p1_choice
  FROM public.rps_round_moves
  WHERE session_id = v_session.id AND round_number = v_round AND user_id = v_session.player1_id;

  SELECT choice INTO v_p2_choice
  FROM public.rps_round_moves
  WHERE session_id = v_session.id AND round_number = v_round AND user_id = v_session.player2_id;

  -- If only one player submitted, reveal submission flag only (never leak choice!)
  IF v_p1_choice IS NULL OR v_p2_choice IS NULL THEN
    UPDATE public.game_sessions
    SET state = jsonb_set(
          jsonb_set(v_session.state, '{p1_submitted}', to_jsonb(v_p1_choice IS NOT NULL)),
          '{p2_submitted}',
          to_jsonb(v_p2_choice IS NOT NULL)
        )
    WHERE id = v_session.id
    RETURNING * INTO v_session;
    RETURN v_session;
  END IF;

  -- Both submitted: resolve round!
  IF v_p1_choice = v_p2_choice THEN
    v_round_winner := 'draw';
  ELSIF (v_p1_choice = 'rock' AND v_p2_choice = 'scissors')
     OR (v_p1_choice = 'scissors' AND v_p2_choice = 'paper')
     OR (v_p1_choice = 'paper' AND v_p2_choice = 'rock') THEN
    v_round_winner := 'p1';
    v_p1_score := v_p1_score + 1;
  ELSE
    v_round_winner := 'p2';
    v_p2_score := v_p2_score + 1;
  END IF;

  v_history := v_history || jsonb_build_array(
    jsonb_build_object(
      'round', v_round,
      'p1_choice', v_p1_choice,
      'p2_choice', v_p2_choice,
      'winner', v_round_winner
    )
  );

  v_needed := ceil(v_total_rounds / 2.0)::integer;
  IF v_p1_score >= v_needed OR v_p2_score >= v_needed OR v_round >= v_total_rounds THEN
    v_match_done := true;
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
        'total_rounds', v_total_rounds,
        'current_round', CASE WHEN v_match_done THEN v_round ELSE v_round + 1 END,
        'p1_score', v_p1_score,
        'p2_score', v_p2_score,
        'p1_submitted', false,
        'p2_submitted', false,
        'history', v_history
      ),
      winner_id = v_winner,
      is_draw = v_is_draw,
      status = CASE WHEN v_match_done THEN 'completed' ELSE 'active' END,
      ended_at = CASE WHEN v_match_done THEN now() ELSE NULL END
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  IF v_session.status = 'completed' THEN
    PERFORM public.finalize_match_result(
      v_session.id,
      v_p1_score,
      v_p2_score,
      jsonb_build_object('total_rounds', v_total_rounds, 'history', v_history)
    );
  END IF;

  RETURN v_session;
END;
$$;

-- 12. RPC: Forfeit / Leave Match
CREATE OR REPLACE FUNCTION public.forfeit_game_session(p_session_id uuid)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_winner uuid;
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

  IF v_session.status = 'waiting' OR v_session.player2_id IS NULL THEN
    UPDATE public.game_sessions
    SET status = 'abandoned', ended_at = now()
    WHERE id = v_session.id
    RETURNING * INTO v_session;
    RETURN v_session;
  END IF;

  v_winner := CASE
    WHEN auth.uid() = v_session.player1_id THEN v_session.player2_id
    ELSE v_session.player1_id
  END;

  UPDATE public.game_sessions
  SET status = 'completed',
      winner_id = v_winner,
      is_draw = false,
      ended_at = now()
  WHERE id = v_session.id
  RETURNING * INTO v_session;

  PERFORM public.finalize_match_result(
    v_session.id,
    CASE WHEN v_winner = v_session.player1_id THEN 1 ELSE 0 END,
    CASE WHEN v_winner = v_session.player2_id THEN 1 ELSE 0 END,
    jsonb_build_object('forfeit_by', auth.uid())
  );

  RETURN v_session;
END;
$$;

-- 13. RPC: Mutual Rematch Acceptance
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

    UPDATE public.game_sessions
    SET rematch_session_id = v_next_session.id
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.create_game_session(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.join_game_session(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_xo_move(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_rps_move(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.forfeit_game_session(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_rematch(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_game_session(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_game_session(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_xo_move(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_rps_move(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.forfeit_game_session(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_rematch(uuid) TO authenticated;

-- 14. Row Level Security
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rps_round_moves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view games" ON public.games;
CREATE POLICY "Authenticated users can view games"
  ON public.games FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users can view open waiting rooms or own sessions" ON public.game_sessions;
CREATE POLICY "Users can view open waiting rooms or own sessions"
  ON public.game_sessions FOR SELECT TO authenticated
  USING (status = 'waiting' OR auth.uid() IN (player1_id, player2_id));

DROP POLICY IF EXISTS "Authenticated users can view game results" ON public.game_results;
CREATE POLICY "Authenticated users can view game results"
  ON public.game_results FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Players can view only their own submitted RPS choice" ON public.rps_round_moves;
CREATE POLICY "Players can view only their own submitted RPS choice"
  ON public.rps_round_moves FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- 15. Enable Realtime for live multiplayer sessions
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.game_sessions;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;


NOTIFY pgrst, 'reload schema';

