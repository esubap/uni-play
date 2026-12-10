-- ==============================================================================
-- UNI PLAY â€” STAGE 9 MIGRATION: FRIENDS, BLOCKING, MATCHMAKING & REALTIME CHAT
-- ==============================================================================

-- 1. Friendships Table
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> addressee_id),
  UNIQUE (requester_id, addressee_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_users ON public.friendships(requester_id, addressee_id, status);

DROP TRIGGER IF EXISTS trg_friendships_updated_at ON public.friendships;
CREATE TRIGGER trg_friendships_updated_at
  BEFORE UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. User Blocks Table
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

-- Helper: Check if two users have blocked each other
CREATE OR REPLACE FUNCTION public.is_blocked_between(p_a uuid, p_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE (blocker_id = p_a AND blocked_id = p_b)
       OR (blocker_id = p_b AND blocked_id = p_a)
  );
$$;

-- 3. Matchmaking Queue Table
CREATE TABLE IF NOT EXISTS public.matchmaking_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  game_slug text NOT NULL REFERENCES public.games(slug) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'matched', 'cancelled')),
  session_id uuid REFERENCES public.game_sessions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_matchmaking_waiting ON public.matchmaking_queue(game_slug, status, created_at ASC);

DROP TRIGGER IF EXISTS trg_matchmaking_updated_at ON public.matchmaking_queue;
CREATE TRIGGER trg_matchmaking_updated_at
  BEFORE UPDATE ON public.matchmaking_queue
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Conversations & Real-Time Messages
CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_direct boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.conversation_participants (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text CHECK (content IS NULL OR char_length(content) <= 2000),
  image_url text,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON public.messages(conversation_id, created_at ASC);

-- Helper: Check conversation membership
CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conv_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_participants
    WHERE conversation_id = p_conv_id AND user_id = auth.uid()
  );
$$;

-- 5. RPC: Random Matchmaking (Respects user_blocks!)
CREATE OR REPLACE FUNCTION public.find_or_join_matchmaking(p_game_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_opponent public.matchmaking_queue%ROWTYPE;
  v_my_entry public.matchmaking_queue%ROWTYPE;
  v_session public.game_sessions%ROWTYPE;
  v_code text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  -- Cancel any stale waiting entries for caller in this game
  UPDATE public.matchmaking_queue
  SET status = 'cancelled'
  WHERE user_id = auth.uid() AND game_slug = p_game_slug AND status = 'waiting';

  -- Find oldest waiting unblocked opponent
  SELECT q.* INTO v_opponent
  FROM public.matchmaking_queue q
  JOIN public.profiles p ON p.id = q.user_id
  WHERE q.game_slug = p_game_slug
    AND q.status = 'waiting'
    AND q.user_id <> auth.uid()
    AND p.status = 'active'
    AND NOT public.is_blocked_between(auth.uid(), q.user_id)
  ORDER BY q.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF FOUND THEN
    LOOP
      v_code := public.generate_room_code();
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.game_sessions WHERE room_code = v_code);
    END LOOP;

    INSERT INTO public.game_sessions (
      game_slug, room_code, status, player1_id, player2_id,
      current_turn_user_id, config, state, started_at
    )
    VALUES (
      p_game_slug,
      v_code,
      'active',
      v_opponent.user_id,
      auth.uid(),
      v_opponent.user_id,
      '{}'::jsonb,
      public.build_initial_game_state(p_game_slug, '{}'::jsonb),
      now()
    )
    RETURNING * INTO v_session;

    IF p_game_slug = 'number-guessing' THEN
      INSERT INTO public.number_guess_secrets (session_id, secret_number)
      VALUES (v_session.id, 1 + floor(random() * 99)::integer);
    ELSIF p_game_slug = 'math-challenge' THEN
      PERFORM public.generate_math_challenge_questions(v_session.id);
    END IF;

    UPDATE public.matchmaking_queue
    SET status = 'matched', session_id = v_session.id
    WHERE id = v_opponent.id;

    INSERT INTO public.matchmaking_queue (user_id, game_slug, status, session_id)
    VALUES (auth.uid(), p_game_slug, 'matched', v_session.id)
    RETURNING * INTO v_my_entry;

    RETURN jsonb_build_object('status', 'matched', 'session_id', v_session.id, 'queue_id', v_my_entry.id);
  END IF;

  INSERT INTO public.matchmaking_queue (user_id, game_slug, status)
  VALUES (auth.uid(), p_game_slug, 'waiting')
  RETURNING * INTO v_my_entry;

  RETURN jsonb_build_object('status', 'waiting', 'queue_id', v_my_entry.id, 'session_id', null);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_matchmaking(p_game_slug text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  UPDATE public.matchmaking_queue
  SET status = 'cancelled'
  WHERE user_id = auth.uid()
    AND status = 'waiting'
    AND (p_game_slug IS NULL OR game_slug = p_game_slug);
END;
$$;

-- 6. RPC: Get or Create 1-on-1 Direct Conversation
CREATE OR REPLACE FUNCTION public.get_or_create_dm_conversation(p_other_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conv_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_other_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot start a chat with yourself.';
  END IF;
  IF public.is_blocked_between(auth.uid(), p_other_user_id) THEN
    RAISE EXCEPTION 'Messaging is blocked between these users.';
  END IF;

  SELECT cp1.conversation_id INTO v_conv_id
  FROM public.conversation_participants cp1
  JOIN public.conversation_participants cp2
    ON cp1.conversation_id = cp2.conversation_id
  JOIN public.conversations c
    ON c.id = cp1.conversation_id
  WHERE c.is_direct = true
    AND cp1.user_id = auth.uid()
    AND cp2.user_id = p_other_user_id
  LIMIT 1;

  IF v_conv_id IS NOT NULL THEN
    RETURN v_conv_id;
  END IF;

  INSERT INTO public.conversations (is_direct) VALUES (true) RETURNING id INTO v_conv_id;

  INSERT INTO public.conversation_participants (conversation_id, user_id)
  VALUES (v_conv_id, auth.uid()), (v_conv_id, p_other_user_id);

  RETURN v_conv_id;
END;
$$;

REVOKE ALL ON FUNCTION public.find_or_join_matchmaking(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_matchmaking(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_or_create_dm_conversation(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.find_or_join_matchmaking(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_matchmaking(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_dm_conversation(uuid) TO authenticated;

-- 7. Row Level Security
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matchmaking_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own friendships" ON public.friendships;
CREATE POLICY "Users can view own friendships"
  ON public.friendships FOR SELECT TO authenticated
  USING (auth.uid() IN (requester_id, addressee_id));

DROP POLICY IF EXISTS "Users can send friend requests" ON public.friendships;
CREATE POLICY "Users can send friend requests"
  ON public.friendships FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = requester_id
    AND NOT public.is_blocked_between(requester_id, addressee_id)
  );

DROP POLICY IF EXISTS "Participants can update or remove friendships" ON public.friendships;
CREATE POLICY "Participants can update or remove friendships"
  ON public.friendships FOR UPDATE TO authenticated
  USING (auth.uid() IN (requester_id, addressee_id))
  WITH CHECK (auth.uid() IN (requester_id, addressee_id));

DROP POLICY IF EXISTS "Participants can delete friendships" ON public.friendships;
CREATE POLICY "Participants can delete friendships"
  ON public.friendships FOR DELETE TO authenticated
  USING (auth.uid() IN (requester_id, addressee_id));

DROP POLICY IF EXISTS "Users can manage own blocks" ON public.user_blocks;
CREATE POLICY "Users can manage own blocks"
  ON public.user_blocks FOR ALL TO authenticated
  USING (auth.uid() = blocker_id)
  WITH CHECK (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "Users can view own matchmaking queue" ON public.matchmaking_queue;
CREATE POLICY "Users can view own matchmaking queue"
  ON public.matchmaking_queue FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Members can view conversations" ON public.conversations;
CREATE POLICY "Members can view conversations"
  ON public.conversations FOR SELECT TO authenticated
  USING (public.is_conversation_member(id));

DROP POLICY IF EXISTS "Members can view conversation participants" ON public.conversation_participants;
CREATE POLICY "Members can view conversation participants"
  ON public.conversation_participants FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "Members can update own read timestamp" ON public.conversation_participants;
CREATE POLICY "Members can update own read timestamp"
  ON public.conversation_participants FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Members can view messages" ON public.messages;
CREATE POLICY "Members can view messages"
  ON public.messages FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id) OR public.is_staff());

DROP POLICY IF EXISTS "Members can send messages when not blocked" ON public.messages;
CREATE POLICY "Members can send messages when not blocked"
  ON public.messages FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND public.is_conversation_member(conversation_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.conversation_participants cp
      WHERE cp.conversation_id = messages.conversation_id
        AND cp.user_id <> auth.uid()
        AND public.is_blocked_between(auth.uid(), cp.user_id)
    )
  );

DROP POLICY IF EXISTS "Users can soft-delete own messages or staff moderate" ON public.messages;
CREATE POLICY "Users can soft-delete own messages or staff moderate"
  ON public.messages FOR UPDATE TO authenticated
  USING (auth.uid() = sender_id OR public.is_staff())
  WITH CHECK (auth.uid() = sender_id OR public.is_staff());

-- 8. Storage Bucket: chat-images (2 MB max)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-images',
  'chat-images',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public chat image read" ON storage.objects;
CREATE POLICY "Public chat image read"
  ON storage.objects FOR SELECT USING (bucket_id = 'chat-images');

DROP POLICY IF EXISTS "Users upload own chat images" ON storage.objects;
CREATE POLICY "Users upload own chat images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-images' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Users delete own chat images" ON storage.objects;
CREATE POLICY "Users delete own chat images"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'chat-images' AND auth.uid()::text = (storage.foldername(name))[1]);

-- 9. Realtime Subscriptions
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.matchmaking_queue;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.friendships;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- ==============================================================================
-- UNI PLAY â€” STAGE 10 MIGRATION: SOCIAL FEED, VOLUNTARY INVITATIONS & NOTIFICATIONS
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


NOTIFY pgrst, 'reload schema';

