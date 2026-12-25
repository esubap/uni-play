import type { RealtimeChannel } from '@supabase/supabase-js';
import { AuthServiceError } from '@/services/authService';
import { hydrateSessionPlayers } from '@/services/gameService';
import { supabase } from '@/services/supabase';
import type {
  ChatConversationSummary,
  ChatMessage,
  ChatMessageType,
  FriendshipItem,
  GameSession,
  GameSlug,
  ProfileSummary,
  UserProfile,
} from '@/types';
import { compressAvatarImage, validateAvatarFile } from '@/utils/avatar';

function requireClient() {
  if (!supabase) {
    throw new AuthServiceError('supabaseNotConfigured');
  }
  return supabase;
}

export async function searchUsersByUsername(
  queryText: string,
  excludeUserId: string
): Promise<UserProfile[]> {
  if (!supabase) return [];
  const clean = queryText.trim().replace(/^@/, '');
  let query = supabase
    .from('profiles')
    .select('*')
    .eq('status', 'active')
    .neq('id', excludeUserId)
    .order('full_name', { ascending: true })
    .limit(20);

  if (clean.length > 0) {
    query = query.or(`username.ilike.%${clean}%,full_name.ilike.%${clean}%`);
  }

  const { data, error } = await query;
  if (error || !data) return [];
  return data as UserProfile[];
}

export async function fetchFriendshipsAndBlocks(userId: string): Promise<{
  friends: FriendshipItem[];
  incomingRequests: FriendshipItem[];
  outgoingRequests: FriendshipItem[];
  blockedIds: string[];
}> {
  if (!supabase) {
    return { friends: [], incomingRequests: [], outgoingRequests: [], blockedIds: [] };
  }

  const [{ data: fsData }, { data: blockData }] = await Promise.all([
    supabase
      .from('friendships')
      .select('*')
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
      .order('updated_at', { ascending: false }),
    supabase.from('user_blocks').select('blocked_id').eq('blocker_id', userId),
  ]);

  const rows = (fsData ?? []) as FriendshipItem[];
  const otherIds = Array.from(
    new Set(
      rows.map((r) => (r.requester_id === userId ? r.addressee_id : r.requester_id))
    )
  );

  const profileMap = new Map<string, UserProfile>();
  if (otherIds.length > 0) {
    const { data: profilesData } = await supabase
      .from('profiles')
      .select('*')
      .in('id', otherIds);
    for (const p of (profilesData ?? []) as UserProfile[]) {
      profileMap.set(p.id, p);
    }
  }

  const hydrated = rows.map((r) => ({
    ...r,
    other_user:
      profileMap.get(r.requester_id === userId ? r.addressee_id : r.requester_id) ?? null,
  }));

  return {
    friends: hydrated.filter((r) => r.status === 'accepted'),
    incomingRequests: hydrated.filter(
      (r) => r.status === 'pending' && r.addressee_id === userId
    ),
    outgoingRequests: hydrated.filter(
      (r) => r.status === 'pending' && r.requester_id === userId
    ),
    blockedIds: (blockData ?? []).map((b) => b.blocked_id as string),
  };
}

export async function sendFriendRequest(
  requesterId: string,
  addresseeId: string
): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('friendships').insert({
    requester_id: requesterId,
    addressee_id: addresseeId,
    status: 'pending',
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function respondToFriendRequest(
  friendshipId: string,
  status: 'accepted' | 'rejected'
): Promise<void> {
  const client = requireClient();
  if (status === 'rejected') {
    await client.from('friendships').delete().eq('id', friendshipId);
    return;
  }
  const { error } = await client
    .from('friendships')
    .update({ status: 'accepted' })
    .eq('id', friendshipId);
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  const client = requireClient();
  await client.from('friendships').delete().eq('id', friendshipId);
}

export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  const client = requireClient();
  await client.from('user_blocks').upsert({ blocker_id: blockerId, blocked_id: blockedId });
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<void> {
  const client = requireClient();
  await client
    .from('user_blocks')
    .delete()
    .eq('blocker_id', blockerId)
    .eq('blocked_id', blockedId);
}

export async function inviteFriendToGame(
  friendId: string,
  gameSlug: GameSlug
): Promise<GameSession> {
  const client = requireClient();
  const { data, error } = await client.rpc('invite_friend_to_game', {
    p_friend_id: friendId,
    p_game_slug: gameSlug,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return hydrateSessionPlayers(data as GameSession);
}

export async function joinRandomMatchmaking(gameSlug: GameSlug): Promise<{
  status: 'matched' | 'waiting';
  session_id: string | null;
  queue_id: string;
}> {
  const client = requireClient();
  const { data, error } = await client.rpc('find_or_join_matchmaking', {
    p_game_slug: gameSlug,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return data as { status: 'matched' | 'waiting'; session_id: string | null; queue_id: string };
}

export async function cancelRandomMatchmaking(gameSlug?: GameSlug): Promise<void> {
  if (!supabase) return;
  await supabase.rpc('cancel_matchmaking', {
    p_game_slug: gameSlug ?? null,
  });
}

export function subscribeToMatchmakingQueue(
  queueId: string,
  onMatched: (sessionId: string) => void
): () => void {
  if (!supabase) return () => {};
  const channel = supabase
    .channel(`mm_queue_${queueId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'matchmaking_queue',
        filter: `id=eq.${queueId}`,
      },
      (payload) => {
        const row = payload.new as { status?: string; session_id?: string | null };
        if (row.status === 'matched' && row.session_id) {
          onMatched(row.session_id);
        }
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

export async function getOrCreateDmConversation(otherUserId: string): Promise<string> {
  const client = requireClient();
  const { data, error } = await client.rpc('get_or_create_dm_conversation', {
    p_other_user_id: otherUserId,
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return data as string;
}

const MAX_CHAT_MEDIA_BYTES = 5 * 1024 * 1024; // 5 MB free-tier cap

export async function hydrateMessagesWithForwardProfiles(
  rows: ChatMessage[]
): Promise<ChatMessage[]> {
  if (!supabase || rows.length === 0) return rows;
  const forwardIds = Array.from(
    new Set(
      rows
        .map((m) => m.forwarded_from_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  );
  if (forwardIds.length === 0) return rows;

  const { data } = await supabase
    .from('profiles')
    .select('id, full_name, username, avatar_url, role')
    .in('id', forwardIds);

  const map = new Map<string, ProfileSummary>();
  for (const p of (data ?? []) as ProfileSummary[]) {
    map.set(p.id, p);
  }

  return rows.map((m) =>
    m.forwarded_from_id
      ? { ...m, forwarded_from: map.get(m.forwarded_from_id) ?? m.forwarded_from ?? null }
      : m
  );
}

export async function fetchConversationsForUser(
  userId: string
): Promise<ChatConversationSummary[]> {
  if (!supabase) return [];

  const { data: myParts } = await supabase
    .from('conversation_participants')
    .select('conversation_id, last_read_at')
    .eq('user_id', userId);

  if (!myParts || myParts.length === 0) return [];
  const convIds = myParts.map((p) => p.conversation_id as string);
  const readMap = new Map<string, string>();
  for (const p of myParts) {
    readMap.set(p.conversation_id as string, p.last_read_at as string);
  }

  const [{ data: otherParts }, { data: recentMsgs }] = await Promise.all([
    supabase
      .from('conversation_participants')
      .select('conversation_id, user_id')
      .in('conversation_id', convIds)
      .neq('user_id', userId),
    supabase
      .from('messages')
      .select('*')
      .in('conversation_id', convIds)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  const otherUserIds = Array.from(
    new Set((otherParts ?? []).map((p) => p.user_id as string))
  );
  if (otherUserIds.length === 0) return [];

  const { data: profiles } = await supabase
    .from('profiles')
    .select('*')
    .in('id', otherUserIds);

  const profileMap = new Map<string, UserProfile>();
  for (const prof of (profiles ?? []) as UserProfile[]) {
    profileMap.set(prof.id, prof);
  }

  const summaries: ChatConversationSummary[] = [];
  for (const op of otherParts ?? []) {
    const cid = op.conversation_id as string;
    const otherUser = profileMap.get(op.user_id as string);
    if (!otherUser) continue;

    const convMsgs = ((recentMsgs ?? []) as ChatMessage[]).filter(
      (m) =>
        m.conversation_id === cid &&
        !m.is_deleted &&
        !(m.deleted_for ?? []).includes(userId)
    );
    const lastRead = readMap.get(cid) ?? '1970-01-01T00:00:00Z';
    const unread = convMsgs.filter((m) => {
      if (m.sender_id === userId || m.is_deleted) return false;
      if (typeof m.is_read === 'boolean') return !m.is_read;
      return m.created_at > lastRead;
    }).length;

    summaries.push({
      conversation_id: cid,
      other_user: otherUser,
      last_message: convMsgs[0] ?? null,
      unread_count: unread,
    });
  }

  summaries.sort((a, b) => {
    const ta = a.last_message?.created_at ?? '';
    const tb = b.last_message?.created_at ?? '';
    return tb.localeCompare(ta);
  });

  return summaries;
}

export async function fetchConversationMessages(
  conversationId: string,
  limit = 100
): Promise<ChatMessage[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !data) return [];
  const chronological = (data as ChatMessage[]).reverse();
  return hydrateMessagesWithForwardProfiles(chronological);
}

export async function markConversationRead(
  conversationId: string,
  userId: string
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('mark_chat_conversation_read', {
    p_conversation_id: conversationId,
  });

  if (error) {
    // Fallback if Stage 17 migration hasn't run yet
    await supabase
      .from('conversation_participants')
      .update({ last_read_at: new Date().toISOString() })
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
  }
}

function getSafeFileExt(file: File, fallback: string): string {
  const parts = file.name.split('.');
  if (parts.length > 1) {
    const ext = parts[parts.length - 1].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ext) return ext;
  }
  if (file.type.includes('webm')) return 'webm';
  if (file.type.includes('mp4')) return 'mp4';
  if (file.type.includes('ogg')) return 'ogg';
  if (file.type.includes('pdf')) return 'pdf';
  return fallback;
}

export async function sendChatMessage(payload: {
  conversationId: string;
  senderId: string;
  content: string;
  imageFile?: File | null;
  mediaFile?: File | null;
  messageType?: ChatMessageType;
  durationSeconds?: number;
}): Promise<ChatMessage> {
  const client = requireClient();
  let imageUrl: string | null = null;
  let mediaUrl: string | null = null;
  let messageType: ChatMessageType = payload.messageType ?? 'text';
  let fileName: string | null = null;
  let fileSize: number | null = null;
  let mimeType: string | null = null;

  if (payload.imageFile) {
    messageType = 'image';
    const validation = validateAvatarFile(payload.imageFile);
    const fileToUpload = validation.valid
      ? await compressAvatarImage(payload.imageFile, 960)
      : payload.imageFile;
    const ext = validation.valid ? 'webp' : getSafeFileExt(payload.imageFile, 'jpg');
    const contentType = validation.valid ? 'image/webp' : payload.imageFile.type || 'image/jpeg';
    const path = `${payload.senderId}/img-${Date.now()}.${ext}`;

    const { error: upErr } = await client.storage
      .from('chat-images')
      .upload(path, fileToUpload, { contentType });

    if (!upErr) {
      imageUrl = client.storage.from('chat-images').getPublicUrl(path).data.publicUrl;
      mediaUrl = imageUrl;
    } else {
      const { error: fallbackErr } = await client.storage
        .from('chat-media')
        .upload(path, fileToUpload, { contentType });
      if (fallbackErr) {
        throw new AuthServiceError('unknown', fallbackErr.message);
      }
      imageUrl = client.storage.from('chat-media').getPublicUrl(path).data.publicUrl;
      mediaUrl = imageUrl;
    }
    fileName = payload.imageFile.name;
    fileSize = payload.imageFile.size;
    mimeType = contentType;
  } else if (payload.mediaFile) {
    if (payload.mediaFile.size > MAX_CHAT_MEDIA_BYTES) {
      throw new AuthServiceError('unknown', 'File size exceeds 5 MB limit.');
    }
    if (messageType === 'text') {
      if (payload.mediaFile.type.startsWith('audio/')) messageType = 'voice';
      else if (payload.mediaFile.type.startsWith('video/')) messageType = 'video';
      else if (payload.mediaFile.type.startsWith('image/')) messageType = 'image';
      else messageType = 'document';
    }

    const fallbackExt =
      messageType === 'voice' || messageType === 'video'
        ? 'webm'
        : messageType === 'image'
          ? 'webp'
          : 'pdf';
    const ext = getSafeFileExt(payload.mediaFile, fallbackExt);
    const path = `${payload.senderId}/${messageType}-${Date.now()}.${ext}`;
    const resolvedMime =
      payload.mediaFile.type ||
      (messageType === 'voice'
        ? 'audio/webm'
        : messageType === 'video'
          ? 'video/webm'
          : 'application/octet-stream');

    const { error: mediaErr } = await client.storage
      .from('chat-media')
      .upload(path, payload.mediaFile, { contentType: resolvedMime });

    if (mediaErr) {
      throw new AuthServiceError('unknown', mediaErr.message);
    }

    mediaUrl = client.storage.from('chat-media').getPublicUrl(path).data.publicUrl;
    fileName = payload.mediaFile.name;
    fileSize = payload.mediaFile.size;
    mimeType = resolvedMime;
  }

  const cleanText = payload.content.trim();
  const { data, error } = await client
    .from('messages')
    .insert({
      conversation_id: payload.conversationId,
      sender_id: payload.senderId,
      content: cleanText.length > 0 ? cleanText : null,
      image_url: imageUrl,
      message_type: messageType,
      media_url: mediaUrl,
      file_name: fileName,
      file_size: fileSize,
      mime_type: mimeType,
      duration_seconds:
        typeof payload.durationSeconds === 'number'
          ? Math.max(0, Math.round(payload.durationSeconds))
          : null,
      is_read: false,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return data as ChatMessage;
}

export async function editChatMessage(
  messageId: string,
  newContent: string
): Promise<ChatMessage> {
  const client = requireClient();
  const { data, error } = await client.rpc('edit_chat_message', {
    p_message_id: messageId,
    p_new_content: newContent.trim(),
  });
  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }
  return data as ChatMessage;
}

export async function deleteChatMessages(
  messageIds: string[],
  forEveryone: boolean
): Promise<void> {
  if (messageIds.length === 0) return;
  const client = requireClient();
  const { error } = await client.rpc('delete_chat_messages', {
    p_message_ids: messageIds,
    p_for_everyone: forEveryone,
  });
  if (error) {
    if (forEveryone) {
      await client
        .from('messages')
        .update({
          is_deleted: true,
          content: null,
          image_url: null,
          media_url: null,
          file_name: null,
        })
        .in('id', messageIds);
      return;
    }
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function forwardChatMessages(
  messageIds: string[],
  targetConversationIds: string[]
): Promise<number> {
  if (messageIds.length === 0 || targetConversationIds.length === 0) return 0;
  const client = requireClient();
  const { data, error } = await client.rpc('forward_chat_messages', {
    p_message_ids: messageIds,
    p_target_conversation_ids: targetConversationIds,
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
  return (data as number) ?? 0;
}

export async function deleteOwnMessage(messageId: string): Promise<void> {
  await deleteChatMessages([messageId], true);
}

export function subscribeToInboxUpdates(
  userId: string,
  onInboxChanged: () => void
): () => void {
  if (!supabase) return () => {};
  const suffix = Math.random().toString(36).slice(2, 7);
  const channel = supabase
    .channel(`chat_inbox_${userId}_${suffix}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'messages' },
      () => {
        onInboxChanged();
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'conversation_participants',
        filter: `user_id=eq.${userId}`,
      },
      () => {
        onInboxChanged();
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

export function subscribeToChatRoom(
  conversationId: string,
  currentUserId: string,
  callbacks: {
    onMessage: (msg: ChatMessage) => void;
    onTyping: (isTyping: boolean) => void;
  }
): { sendTyping: () => void; cleanup: () => void } {
  if (!supabase) {
    return { sendTyping: () => {}, cleanup: () => {} };
  }

  const channel: RealtimeChannel = supabase
    .channel(`chat_room_${conversationId}_${Math.random().toString(36).slice(2, 7)}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object' && 'id' in payload.new) {
          callbacks.onMessage(payload.new as ChatMessage);
        }
      }
    )
    .on('broadcast', { event: 'typing' }, (payload) => {
      const sender = (payload.payload as { user_id?: string } | undefined)?.user_id;
      if (sender && sender !== currentUserId) {
        callbacks.onTyping(true);
      }
    })
    .subscribe();

  const sendTyping = () => {
    void channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { user_id: currentUserId },
    });
  };

  return {
    sendTyping,
    cleanup: () => {
      void supabase?.removeChannel(channel);
    },
  };
}
