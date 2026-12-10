-- ==============================================================================
-- UNI PLAY — STAGE 8 MIGRATION: LEADERBOARDS, MATCH HISTORY & ADMIN TELEMETRY
-- Run this script in Supabase SQL Editor after Stage 2–7 migrations.
-- ==============================================================================

-- 1. Verified Leaderboard RPC (Weekly, Monthly, All-Time & Game-Specific)
CREATE OR REPLACE FUNCTION public.get_leaderboard(
  p_timeframe text DEFAULT 'all_time',
  p_game_slug text DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  rank bigint,
  user_id uuid,
  full_name text,
  username text,
  university text,
  avatar_url text,
  wins bigint,
  losses bigint,
  draws bigint,
  total_games bigint,
  points bigint,
  win_rate integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_since timestamptz := NULL;
  v_safe_limit integer := LEAST(GREATEST(coalesce(p_limit, 50), 1), 100);
BEGIN
  IF p_timeframe = 'weekly' THEN
    v_since := now() - interval '7 days';
  ELSIF p_timeframe = 'monthly' THEN
    v_since := now() - interval '30 days';
  END IF;

  IF v_since IS NULL AND (p_game_slug IS NULL OR trim(p_game_slug) = '') THEN
    RETURN QUERY
    SELECT
      row_number() OVER (ORDER BY s.points DESC, s.wins DESC, s.total_games DESC, p.created_at ASC) AS rank,
      p.id AS user_id,
      p.full_name,
      p.username,
      p.university,
      p.avatar_url,
      s.wins::bigint,
      s.losses::bigint,
      s.draws::bigint,
      s.total_games::bigint,
      s.points::bigint,
      CASE WHEN s.total_games > 0 THEN round((s.wins::numeric / s.total_games::numeric) * 100)::integer ELSE 0 END AS win_rate
    FROM public.profiles p
    JOIN public.user_stats s ON s.user_id = p.id
    WHERE p.status = 'active'
    ORDER BY s.points DESC, s.wins DESC, s.total_games DESC, p.created_at ASC
    LIMIT v_safe_limit;
    RETURN;
  END IF;

  RETURN QUERY
  WITH player_matches AS (
    SELECT
      r.player1_id AS pid,
      CASE WHEN r.winner_id = r.player1_id THEN 1 ELSE 0 END AS w,
      CASE WHEN NOT r.is_draw AND r.winner_id IS NOT NULL AND r.winner_id <> r.player1_id THEN 1 ELSE 0 END AS l,
      CASE WHEN r.is_draw THEN 1 ELSE 0 END AS d
    FROM public.game_results r
    WHERE (v_since IS NULL OR r.created_at >= v_since)
      AND (p_game_slug IS NULL OR trim(p_game_slug) = '' OR r.game_slug = p_game_slug)

    UNION ALL

    SELECT
      r.player2_id AS pid,
      CASE WHEN r.winner_id = r.player2_id THEN 1 ELSE 0 END AS w,
      CASE WHEN NOT r.is_draw AND r.winner_id IS NOT NULL AND r.winner_id <> r.player2_id THEN 1 ELSE 0 END AS l,
      CASE WHEN r.is_draw THEN 1 ELSE 0 END AS d
    FROM public.game_results r
    WHERE r.player2_id IS NOT NULL
      AND (v_since IS NULL OR r.created_at >= v_since)
      AND (p_game_slug IS NULL OR trim(p_game_slug) = '' OR r.game_slug = p_game_slug)
  ),
  aggregated AS (
    SELECT
      pm.pid,
      sum(pm.w)::bigint AS wins,
      sum(pm.l)::bigint AS losses,
      sum(pm.d)::bigint AS draws,
      count(*)::bigint AS total_games,
      (sum(pm.w) * 25 + sum(pm.d) * 10 + sum(pm.l) * 5)::bigint AS points
    FROM player_matches pm
    GROUP BY pm.pid
  )
  SELECT
    row_number() OVER (ORDER BY a.points DESC, a.wins DESC, a.total_games DESC, p.created_at ASC) AS rank,
    p.id AS user_id,
    p.full_name,
    p.username,
    p.university,
    p.avatar_url,
    a.wins,
    a.losses,
    a.draws,
    a.total_games,
    a.points,
    CASE WHEN a.total_games > 0 THEN round((a.wins::numeric / a.total_games::numeric) * 100)::integer ELSE 0 END AS win_rate
  FROM aggregated a
  JOIN public.profiles p ON p.id = a.pid
  WHERE p.status = 'active'
  ORDER BY a.points DESC, a.wins DESC, a.total_games DESC, p.created_at ASC
  LIMIT v_safe_limit;
END;
$$;

-- 2. Staff-only Game Activity Telemetry RPC for Admin Dashboard
CREATE OR REPLACE FUNCTION public.get_admin_game_telemetry()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_sessions bigint;
  v_active_sessions bigint;
  v_completed_matches bigint;
  v_by_game jsonb;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized: staff privileges required.';
  END IF;

  SELECT count(*) INTO v_total_sessions FROM public.game_sessions;
  SELECT count(*) INTO v_active_sessions FROM public.game_sessions WHERE status IN ('waiting', 'active');
  SELECT count(*) INTO v_completed_matches FROM public.game_results;

  SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_by_game
  FROM (
    SELECT g.slug, g.name, count(r.id)::bigint AS matches_played
    FROM public.games g
    LEFT JOIN public.game_results r ON r.game_slug = g.slug
    GROUP BY g.slug, g.name
    ORDER BY matches_played DESC, g.name ASC
  ) t;

  RETURN jsonb_build_object(
    'total_sessions', v_total_sessions,
    'active_sessions', v_active_sessions,
    'completed_matches', v_completed_matches,
    'by_game', v_by_game
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_leaderboard(text, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_admin_game_telemetry() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_leaderboard(text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_game_telemetry() TO authenticated;
