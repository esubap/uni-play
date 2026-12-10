-- ==============================================================================
-- UNI PLAY — STAGE 4 MIGRATION: ADMIN ROLES, MODERATION, REPORTS & LOGS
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
