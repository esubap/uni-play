-- ==============================================================================
-- UNI PLAY — STAGE 10 MIGRATION: SOCIAL FEED, VOLUNTARY INVITATIONS & NOTIFICATIONS
-- ==============================================================================

-- 1. Social Posts, Comments & Reactions
CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 1200),
  image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_posts_created_at ON public.posts(created_at DESC);

DROP TRIGGER IF EXISTS trg_posts_updated_at ON public.posts;
CREATE TRIGGER trg_posts_updated_at
  BEFORE UPDATE ON public.posts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comments_post_id ON public.comments(post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL DEFAULT 'like' CHECK (emoji IN ('like', 'love', 'gg', 'fire')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, user_id)
);

-- 2. Voluntary Campus Invitations (Coffee, Tea, Juice, Snacks, Food, Other)
CREATE TABLE IF NOT EXISTS public.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('coffee', 'tea', 'juice', 'snacks', 'food', 'other')),
  message text CHECK (message IS NULL OR char_length(message) <= 300),
  suggested_time text CHECK (suggested_time IS NULL OR char_length(suggested_time) <= 100),
  meeting_place text CHECK (meeting_place IS NULL OR char_length(meeting_place) <= 120),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_invitations_users ON public.invitations(sender_id, recipient_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_invitations_updated_at ON public.invitations;
CREATE TRIGGER trg_invitations_updated_at
  BEFORE UPDATE ON public.invitations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (
    type IN (
      'friend_request', 'friend_accepted', 'game_invite', 'match_result',
      'message', 'reaction', 'comment', 'treat_invite', 'announcement'
    )
  ),
  title text NOT NULL,
  body text NOT NULL,
  link text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);

-- 4. Helper RPC: Invite a Friend to a Game + Notify Them
CREATE OR REPLACE FUNCTION public.invite_friend_to_game(
  p_friend_id uuid,
  p_game_slug text
)
RETURNS public.game_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions%ROWTYPE;
  v_sender_name text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF public.is_blocked_between(auth.uid(), p_friend_id) THEN
    RAISE EXCEPTION 'Cannot invite a blocked user.';
  END IF;

  v_session := public.create_game_session(p_game_slug, '{}'::jsonb);

  SELECT full_name INTO v_sender_name FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.notifications (user_id, type, title, body, link)
  VALUES (
    p_friend_id,
    'game_invite',
    coalesce(v_sender_name, 'A player') || ' invited you to play!',
    'Join room #' || v_session.room_code || ' (' || p_game_slug || ')',
    '/games/' || p_game_slug || '?session=' || v_session.id
  );

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.invite_friend_to_game(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_friend_to_game(uuid, text) TO authenticated;

-- 5. Notification Triggers (Friendship, Comment, Reaction, Invitation, Social Connector Achievement)
CREATE OR REPLACE FUNCTION public.notify_on_friendship()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
    SELECT full_name INTO v_name FROM public.profiles WHERE id = NEW.requester_id;
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      NEW.addressee_id,
      'friend_request',
      coalesce(v_name, 'Student') || ' sent you a friend request',
      'Open Friends & Chat to accept or decline.',
      '/chat'
    );
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    SELECT full_name INTO v_name FROM public.profiles WHERE id = NEW.addressee_id;
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      NEW.requester_id,
      'friend_accepted',
      coalesce(v_name, 'Student') || ' accepted your friend request',
      'You can now chat and invite each other to play.',
      '/chat'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_friendship ON public.friendships;
CREATE TRIGGER trg_notify_friendship
  AFTER INSERT OR UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_friendship();

CREATE OR REPLACE FUNCTION public.notify_on_invitation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_name text;
  v_friend_count integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT full_name INTO v_sender_name FROM public.profiles WHERE id = NEW.sender_id;
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      NEW.recipient_id,
      'treat_invite',
      coalesce(v_sender_name, 'Friend') || ' sent a voluntary ' || NEW.category || ' invitation',
      coalesce(NEW.message, 'Accept or decline anytime in Social Feed.'),
      '/social'
    );
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    -- Check social_connector achievement (3+ accepted friends & accepted invitation)
    SELECT count(*) INTO v_friend_count
    FROM public.friendships
    WHERE status = 'accepted' AND (requester_id = NEW.sender_id OR addressee_id = NEW.sender_id);
    IF v_friend_count >= 3 THEN
      INSERT INTO public.user_achievements (user_id, achievement_id)
      SELECT NEW.sender_id, id FROM public.achievements WHERE code = 'social_connector'
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_invitation ON public.invitations;
CREATE TRIGGER trg_notify_invitation
  AFTER INSERT OR UPDATE ON public.invitations
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_invitation();

CREATE OR REPLACE FUNCTION public.notify_on_post_interaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_post_author uuid;
  v_actor_name text;
BEGIN
  SELECT author_id INTO v_post_author FROM public.posts WHERE id = NEW.post_id;
  IF v_post_author IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'comments' AND v_post_author <> NEW.author_id THEN
    SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = NEW.author_id;
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      v_post_author,
      'comment',
      coalesce(v_actor_name, 'Someone') || ' commented on your post',
      left(NEW.content, 100),
      '/social'
    );
  ELSIF TG_TABLE_NAME = 'reactions' AND v_post_author <> NEW.user_id THEN
    SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = NEW.user_id;
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      v_post_author,
      'reaction',
      coalesce(v_actor_name, 'Someone') || ' reacted to your post',
      NEW.emoji,
      '/social'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_comment ON public.comments;
CREATE TRIGGER trg_notify_comment
  AFTER INSERT ON public.comments
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_post_interaction();

DROP TRIGGER IF EXISTS trg_notify_reaction ON public.reactions;
CREATE TRIGGER trg_notify_reaction
  AFTER INSERT ON public.reactions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_post_interaction();

-- 6. Row Level Security
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users view non-blocked posts" ON public.posts;
CREATE POLICY "Authenticated users view non-blocked posts"
  ON public.posts FOR SELECT TO authenticated
  USING (NOT public.is_blocked_between(auth.uid(), author_id));

DROP POLICY IF EXISTS "Users create own posts" ON public.posts;
CREATE POLICY "Users create own posts"
  ON public.posts FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = author_id);

DROP POLICY IF EXISTS "Authors or staff delete posts" ON public.posts;
CREATE POLICY "Authors or staff delete posts"
  ON public.posts FOR DELETE TO authenticated
  USING (auth.uid() = author_id OR public.is_staff());

DROP POLICY IF EXISTS "Authenticated users view comments" ON public.comments;
CREATE POLICY "Authenticated users view comments"
  ON public.comments FOR SELECT TO authenticated
  USING (NOT public.is_blocked_between(auth.uid(), author_id));

DROP POLICY IF EXISTS "Users create own comments" ON public.comments;
CREATE POLICY "Users create own comments"
  ON public.comments FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = author_id);

DROP POLICY IF EXISTS "Authors or staff delete comments" ON public.comments;
CREATE POLICY "Authors or staff delete comments"
  ON public.comments FOR DELETE TO authenticated
  USING (auth.uid() = author_id OR public.is_staff());

DROP POLICY IF EXISTS "Authenticated users view reactions" ON public.reactions;
CREATE POLICY "Authenticated users view reactions"
  ON public.reactions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users manage own reactions" ON public.reactions;
CREATE POLICY "Users manage own reactions"
  ON public.reactions FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Participants view own invitations" ON public.invitations;
CREATE POLICY "Participants view own invitations"
  ON public.invitations FOR SELECT TO authenticated
  USING (auth.uid() IN (sender_id, recipient_id));

DROP POLICY IF EXISTS "Users send voluntary invitations" ON public.invitations;
CREATE POLICY "Users send voluntary invitations"
  ON public.invitations FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND NOT public.is_blocked_between(sender_id, recipient_id)
  );

DROP POLICY IF EXISTS "Participants update invitation status" ON public.invitations;
CREATE POLICY "Participants update invitation status"
  ON public.invitations FOR UPDATE TO authenticated
  USING (auth.uid() IN (sender_id, recipient_id))
  WITH CHECK (auth.uid() IN (sender_id, recipient_id));

DROP POLICY IF EXISTS "Users view and update own notifications" ON public.notifications;
CREATE POLICY "Users view and update own notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users mark own notifications read" ON public.notifications;
CREATE POLICY "Users mark own notifications read"
  ON public.notifications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 7. Storage Bucket: social-post-images (3 MB max)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'social-post-images',
  'social-post-images',
  true,
  3145728,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public social post image read" ON storage.objects;
CREATE POLICY "Public social post image read"
  ON storage.objects FOR SELECT USING (bucket_id = 'social-post-images');

DROP POLICY IF EXISTS "Users upload own social post images" ON storage.objects;
CREATE POLICY "Users upload own social post images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'social-post-images' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Users delete own social post images" ON storage.objects;
CREATE POLICY "Users delete own social post images"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'social-post-images' AND auth.uid()::text = (storage.foldername(name))[1]);

-- 8. Realtime Subscriptions
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.invitations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.posts;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
