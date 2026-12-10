-- ==============================================================================
-- UNI PLAY — STAGE 3 MIGRATION: ACHIEVEMENTS & PROFILE EXTENSIONS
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
