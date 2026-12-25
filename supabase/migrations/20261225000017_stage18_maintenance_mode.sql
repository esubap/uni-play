-- ==============================================================================
-- UNI PLAY — STAGE 18 MIGRATION: SITE MAINTENANCE MODE (SUPER ADMIN ONLY)
-- ==============================================================================

-- 1. Single-row site_settings table
CREATE TABLE IF NOT EXISTS public.site_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  maintenance_mode boolean NOT NULL DEFAULT false,
  maintenance_message text NOT NULL DEFAULT 'Uni Play is currently undergoing scheduled maintenance and updates. Please check back shortly.',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

INSERT INTO public.site_settings (id, maintenance_mode, maintenance_message)
VALUES (
  1,
  false,
  'Uni Play is currently undergoing scheduled maintenance and updates. Please check back shortly.'
)
ON CONFLICT (id) DO NOTHING;

-- 2. Row Level Security: public/authenticated read, RPC-only writes
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view site settings" ON public.site_settings;
CREATE POLICY "Anyone can view site settings"
  ON public.site_settings FOR SELECT TO anon, authenticated
  USING (true);

ALTER TABLE public.site_settings REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.site_settings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. Secure RPC: Super Admin only toggle for maintenance mode
CREATE OR REPLACE FUNCTION public.admin_set_maintenance_mode(
  p_enabled boolean,
  p_message text DEFAULT NULL
)
RETURNS public.site_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.site_settings%ROWTYPE;
  v_clean_msg text;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Super Admin privileges required.';
  END IF;

  v_clean_msg := nullif(trim(coalesce(p_message, '')), '');

  UPDATE public.site_settings
  SET maintenance_mode = p_enabled,
      maintenance_message = COALESCE(v_clean_msg, maintenance_message),
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = 1
  RETURNING * INTO v_row;

  INSERT INTO public.admin_logs (actor_id, action, target_user_id, details)
  VALUES (
    auth.uid(),
    CASE WHEN p_enabled THEN 'maintenance_mode_enabled' ELSE 'maintenance_mode_disabled' END,
    NULL,
    jsonb_build_object(
      'maintenance_mode', p_enabled,
      'message', v_row.maintenance_message
    )
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_maintenance_mode(boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_maintenance_mode(boolean, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
