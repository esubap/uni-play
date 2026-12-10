-- ==============================================================================
-- UNI PLAY — STAGE 9 MIGRATION: FRIENDS, BLOCKING, MATCHMAKING & REALTIME CHAT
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
