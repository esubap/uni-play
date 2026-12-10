-- ==============================================================================
-- UNI PLAY — STAGE 11 MIGRATION: GAME INVITE DECLINE & REALTIME RELIABILITY
-- ==============================================================================

-- Ensure full row payloads on realtime updates/inserts
ALTER TABLE public.game_sessions REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;

-- Allow an invited student to cleanly reject a waiting game invite and notify host
CREATE OR REPLACE FUNCTION public.decline_game_invite(p_session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_decliner_name text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_session
  FROM public.game_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_session.status = 'waiting' AND v_session.player2_id IS NULL AND v_session.player1_id <> auth.uid() THEN
    UPDATE public.game_sessions
    SET status = 'abandoned',
        ended_at = now()
    WHERE id = v_session.id;

    SELECT full_name INTO v_decliner_name FROM public.profiles WHERE id = auth.uid();

    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      v_session.player1_id,
      'game_invite',
      coalesce(v_decliner_name, 'Student') || ' declined your game invite',
      'Room #' || v_session.room_code || ' was closed.',
      '/games/' || v_session.game_slug
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.decline_game_invite(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decline_game_invite(uuid) TO authenticated;
