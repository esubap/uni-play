-- ==============================================================================
-- UNI PLAY — STAGE 2 MIGRATION: PROFILES, USER STATS, AUTH TRIGGERS & AVATARS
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
       AND current_user::text NOT IN ('service_role', 'postgres', 'supabase_admin')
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
