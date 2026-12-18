-- ==============================================================================
-- UNI PLAY — STAGE 17 MIGRATION: TELEGRAM-STYLE CHAT, MEDIA, RECEIPTS & ACTIONS
-- ==============================================================================

-- 1. Upgrade public.messages for rich media, read receipts, edits, forwarding & per-user delete
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS message_type text NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS file_name text,
  ADD COLUMN IF NOT EXISTS file_size bigint,
  ADD COLUMN IF NOT EXISTS mime_type text,
  ADD COLUMN IF NOT EXISTS duration_seconds integer,
  ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS read_at timestamptz,
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_for uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS forwarded_from_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

DO $$
BEGIN
  ALTER TABLE public.messages
    ADD CONSTRAINT messages_message_type_check
    CHECK (message_type IN ('text', 'image', 'document', 'voice', 'video'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_messages_conv_unread
  ON public.messages(conversation_id, sender_id, is_read)
  WHERE NOT is_deleted;

CREATE INDEX IF NOT EXISTS idx_messages_forwarded_from
  ON public.messages(forwarded_from_id)
  WHERE forwarded_from_id IS NOT NULL;

-- Backfill existing photo rows cleanly
UPDATE public.messages
SET message_type = 'image',
    media_url = image_url
WHERE image_url IS NOT NULL
  AND media_url IS NULL
  AND NOT is_deleted;

-- 2. Updated SELECT policy so "Delete only for me" hides messages only for that user
DROP POLICY IF EXISTS "Members can view messages" ON public.messages;
CREATE POLICY "Members can view messages"
  ON public.messages FOR SELECT TO authenticated
  USING (
    (public.is_conversation_member(conversation_id) AND NOT (auth.uid() = ANY(deleted_for)))
    OR public.is_staff()
  );

-- Ensure Realtime delivers full rows on UPDATE / DELETE
ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.conversation_participants REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_participants;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. Storage Bucket: chat-media (5 MB max for free tier: photos, docs, voice & video notes)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-media',
  'chat-media',
  true,
  5242880,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'audio/webm',
    'audio/mp4',
    'audio/ogg',
    'audio/mpeg',
    'audio/wav',
    'video/webm',
    'video/mp4',
    'video/quicktime'
  ]
)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public chat media read" ON storage.objects;
CREATE POLICY "Public chat media read"
  ON storage.objects FOR SELECT USING (bucket_id = 'chat-media');

DROP POLICY IF EXISTS "Users upload own chat media" ON storage.objects;
CREATE POLICY "Users upload own chat media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-media' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Users delete own chat media" ON storage.objects;
CREATE POLICY "Users delete own chat media"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'chat-media' AND auth.uid()::text = (storage.foldername(name))[1]);

-- 4. Trigger: Create a real-time notification when a user receives a new chat message
CREATE OR REPLACE FUNCTION public.notify_on_chat_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_name text;
  v_preview text;
  v_recipient_id uuid;
BEGIN
  IF NEW.is_deleted THEN
    RETURN NEW;
  END IF;

  SELECT full_name INTO v_sender_name FROM public.profiles WHERE id = NEW.sender_id;

  IF NEW.message_type = 'image' THEN
    v_preview := CASE
      WHEN NEW.content IS NOT NULL AND length(trim(NEW.content)) > 0
        THEN '📷 ' || left(trim(NEW.content), 80)
      ELSE '📷 Sent a photo'
    END;
  ELSIF NEW.message_type = 'document' THEN
    v_preview := '📄 ' || coalesce(NEW.file_name, 'Document');
  ELSIF NEW.message_type = 'voice' THEN
    v_preview := '🎤 Voice message';
  ELSIF NEW.message_type = 'video' THEN
    v_preview := '🎥 Video message';
  ELSE
    v_preview := left(coalesce(trim(NEW.content), 'New message'), 90);
  END IF;

  FOR v_recipient_id IN
    SELECT cp.user_id
    FROM public.conversation_participants cp
    WHERE cp.conversation_id = NEW.conversation_id
      AND cp.user_id <> NEW.sender_id
  LOOP
    IF NOT public.is_blocked_between(NEW.sender_id, v_recipient_id) THEN
      INSERT INTO public.notifications (user_id, type, title, body, link)
      VALUES (
        v_recipient_id,
        'message',
        coalesce(v_sender_name, 'Player') || ' sent you a message',
        v_preview,
        '/chat?conv=' || NEW.conversation_id::text
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_chat_message ON public.messages;
CREATE TRIGGER trg_notify_chat_message
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_chat_message();

-- 5. RPC: Mark conversation messages AND matching notifications as read (only called when user reaches bottom)
CREATE OR REPLACE FUNCTION public.mark_chat_conversation_read(p_conversation_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT public.is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'Not a member of this conversation.';
  END IF;

  UPDATE public.conversation_participants
  SET last_read_at = now()
  WHERE conversation_id = p_conversation_id
    AND user_id = auth.uid();

  UPDATE public.messages
  SET is_read = true,
      read_at = COALESCE(read_at, now())
  WHERE conversation_id = p_conversation_id
    AND sender_id <> auth.uid()
    AND is_read = false;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  UPDATE public.notifications
  SET is_read = true
  WHERE user_id = auth.uid()
    AND type = 'message'
    AND is_read = false
    AND (
      link = '/chat?conv=' || p_conversation_id::text
      OR link = '/chat'
    );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_chat_conversation_read(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_chat_conversation_read(uuid) TO authenticated;

-- 6. RPC: Edit own non-forwarded text message
CREATE OR REPLACE FUNCTION public.edit_chat_message(
  p_message_id uuid,
  p_new_content text
)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text;
  v_msg public.messages%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  v_clean := trim(coalesce(p_new_content, ''));
  IF char_length(v_clean) < 1 OR char_length(v_clean) > 2000 THEN
    RAISE EXCEPTION 'Message must be between 1 and 2000 characters.';
  END IF;

  SELECT * INTO v_msg FROM public.messages WHERE id = p_message_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found.';
  END IF;

  IF v_msg.sender_id <> auth.uid() THEN
    RAISE EXCEPTION 'You can only edit your own messages.';
  END IF;

  IF v_msg.is_deleted THEN
    RAISE EXCEPTION 'Cannot edit a deleted message.';
  END IF;

  IF v_msg.forwarded_from_id IS NOT NULL THEN
    RAISE EXCEPTION 'Forwarded messages cannot be edited.';
  END IF;

  IF v_msg.message_type <> 'text' THEN
    RAISE EXCEPTION 'Only text messages can be edited.';
  END IF;

  UPDATE public.messages
  SET content = v_clean,
      edited_at = now()
  WHERE id = p_message_id
  RETURNING * INTO v_msg;

  RETURN v_msg;
END;
$$;

REVOKE ALL ON FUNCTION public.edit_chat_message(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.edit_chat_message(uuid, text) TO authenticated;

-- 7. RPC: Delete one or more messages ("Delete only for me" vs "Also delete for everyone")
CREATE OR REPLACE FUNCTION public.delete_chat_messages(
  p_message_ids uuid[],
  p_for_everyone boolean DEFAULT false
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
  v_conv_id uuid;
  v_unread_left integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_message_ids IS NULL OR array_length(p_message_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  IF p_for_everyone THEN
    UPDATE public.messages
    SET is_deleted = true,
        content = NULL,
        image_url = NULL,
        media_url = NULL,
        file_name = NULL,
        file_size = NULL,
        mime_type = NULL,
        duration_seconds = NULL
    WHERE id = ANY(p_message_ids)
      AND public.is_conversation_member(conversation_id)
      AND (sender_id = auth.uid() OR public.is_staff());

    GET DIAGNOSTICS v_count = ROW_COUNT;

    -- Clean up unread notifications if no unread non-deleted messages remain
    FOR v_conv_id IN
      SELECT DISTINCT conversation_id FROM public.messages WHERE id = ANY(p_message_ids)
    LOOP
      SELECT count(*) INTO v_unread_left
      FROM public.messages
      WHERE conversation_id = v_conv_id
        AND NOT is_deleted
        AND is_read = false;

      IF v_unread_left = 0 THEN
        UPDATE public.notifications
        SET is_read = true
        WHERE type = 'message'
          AND is_read = false
          AND link = '/chat?conv=' || v_conv_id::text;
      END IF;
    END LOOP;
  ELSE
    UPDATE public.messages
    SET deleted_for = array_append(deleted_for, auth.uid())
    WHERE id = ANY(p_message_ids)
      AND public.is_conversation_member(conversation_id)
      AND NOT (auth.uid() = ANY(deleted_for));

    GET DIAGNOSTICS v_count = ROW_COUNT;
  END IF;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_chat_messages(uuid[], boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_chat_messages(uuid[], boolean) TO authenticated;

-- 8. RPC: Forward messages cleanly preserving media and original author
CREATE OR REPLACE FUNCTION public.forward_chat_messages(
  p_message_ids uuid[],
  p_target_conversation_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_src public.messages%ROWTYPE;
  v_target_conv uuid;
  v_inserted integer := 0;
  v_blocked boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_message_ids IS NULL OR p_target_conversation_ids IS NULL THEN
    RETURN 0;
  END IF;

  FOREACH v_target_conv IN ARRAY p_target_conversation_ids
  LOOP
    IF NOT public.is_conversation_member(v_target_conv) THEN
      CONTINUE;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.conversation_participants cp
      WHERE cp.conversation_id = v_target_conv
        AND cp.user_id <> auth.uid()
        AND public.is_blocked_between(auth.uid(), cp.user_id)
    ) INTO v_blocked;

    IF v_blocked THEN
      CONTINUE;
    END IF;

    FOR v_src IN
      SELECT * FROM public.messages
      WHERE id = ANY(p_message_ids)
        AND public.is_conversation_member(conversation_id)
        AND NOT is_deleted
        AND NOT (auth.uid() = ANY(deleted_for))
      ORDER BY created_at ASC
    LOOP
      INSERT INTO public.messages (
        conversation_id,
        sender_id,
        content,
        image_url,
        message_type,
        media_url,
        file_name,
        file_size,
        mime_type,
        duration_seconds,
        is_read,
        forwarded_from_id
      )
      VALUES (
        v_target_conv,
        auth.uid(),
        v_src.content,
        v_src.image_url,
        v_src.message_type,
        v_src.media_url,
        v_src.file_name,
        v_src.file_size,
        v_src.mime_type,
        v_src.duration_seconds,
        false,
        COALESCE(v_src.forwarded_from_id, v_src.sender_id)
      );

      v_inserted := v_inserted + 1;
    END LOOP;
  END LOOP;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.forward_chat_messages(uuid[], uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.forward_chat_messages(uuid[], uuid[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
