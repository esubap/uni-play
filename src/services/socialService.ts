import { AuthServiceError } from '@/services/authService';
import { supabase } from '@/services/supabase';
import type {
  InvitationStatus,
  NotificationItem,
  PostCommentItem,
  PostReactionItem,
  ProfileSummary,
  ReactionEmoji,
  SocialPostItem,
  TreatCategory,
  TreatInvitationItem,
  UserProfile,
} from '@/types';
import { compressAvatarImage, validateAvatarFile } from '@/utils/avatar';

function requireClient() {
  if (!supabase) {
    throw new AuthServiceError('supabaseNotConfigured');
  }
  return supabase;
}

export async function fetchSocialFeed(limit = 20): Promise<SocialPostItem[]> {
  if (!supabase) return [];

  const { data: postsData, error } = await supabase
    .from('posts')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !postsData || postsData.length === 0) return [];

  const postIds = postsData.map((p) => p.id as string);
  const authorIds = Array.from(new Set(postsData.map((p) => p.author_id as string)));

  const [{ data: commentsData }, { data: reactionsData }] = await Promise.all([
    supabase
      .from('comments')
      .select('*')
      .in('post_id', postIds)
      .order('created_at', { ascending: true }),
    supabase.from('reactions').select('*').in('post_id', postIds),
  ]);

  const commentAuthorIds = (commentsData ?? []).map((c) => c.author_id as string);
  const allProfileIds = Array.from(new Set([...authorIds, ...commentAuthorIds]));

  const { data: profilesData } = await supabase
    .from('profiles')
    .select('*')
    .in('id', allProfileIds);

  const profileMap = new Map<string, UserProfile>();
  for (const p of (profilesData ?? []) as UserProfile[]) {
    profileMap.set(p.id, p);
  }

  return postsData.map((p) => {
    const pid = p.id as string;
    const comments: PostCommentItem[] = (commentsData ?? [])
      .filter((c) => c.post_id === pid)
      .map((c) => ({
        ...(c as PostCommentItem),
        author: profileMap.get(c.author_id as string) ?? null,
      }));
    const reactions: PostReactionItem[] = (reactionsData ?? []).filter(
      (r) => r.post_id === pid
    ) as PostReactionItem[];

    return {
      id: pid,
      author_id: p.author_id as string,
      content: p.content as string,
      image_url: (p.image_url as string | null) ?? null,
      created_at: p.created_at as string,
      author: profileMap.get(p.author_id as string) ?? null,
      comments,
      reactions,
    };
  });
}

export async function createSocialPost(payload: {
  authorId: string;
  content: string;
  imageFile?: File | null;
}): Promise<void> {
  const client = requireClient();
  let imageUrl: string | null = null;

  if (payload.imageFile) {
    const validation = validateAvatarFile(payload.imageFile);
    if (!validation.valid) {
      throw new AuthServiceError(
        validation.errorKey === 'tooLarge' ? 'avatarTooLarge' : 'avatarInvalidType'
      );
    }
    const compressed = await compressAvatarImage(payload.imageFile, 1200);
    const path = `${payload.authorId}/post-${Date.now()}.webp`;
    const { error: upErr } = await client.storage
      .from('social-post-images')
      .upload(path, compressed, { contentType: 'image/webp' });
    if (!upErr) {
      imageUrl = client.storage.from('social-post-images').getPublicUrl(path).data.publicUrl;
    }
  }

  const { error } = await client.from('posts').insert({
    author_id: payload.authorId,
    content: payload.content.trim(),
    image_url: imageUrl,
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function deleteSocialPost(postId: string): Promise<void> {
  const client = requireClient();
  await client.from('posts').delete().eq('id', postId);
}

export async function addPostComment(
  postId: string,
  authorId: string,
  content: string
): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('comments').insert({
    post_id: postId,
    author_id: authorId,
    content: content.trim(),
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function togglePostReaction(
  postId: string,
  userId: string,
  emoji: ReactionEmoji,
  existingReaction?: PostReactionItem | null
): Promise<void> {
  const client = requireClient();
  if (existingReaction && existingReaction.emoji === emoji) {
    await client.from('reactions').delete().eq('id', existingReaction.id);
    return;
  }
  await client
    .from('reactions')
    .upsert({ post_id: postId, user_id: userId, emoji }, { onConflict: 'post_id,user_id' });
}

export async function fetchInvitationsForUser(
  userId: string
): Promise<TreatInvitationItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('invitations')
    .select('*')
    .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(30);

  if (error || !data || data.length === 0) return [];

  const userIds = Array.from(
    new Set(data.flatMap((i) => [i.sender_id as string, i.recipient_id as string]))
  );
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, full_name, username, avatar_url')
    .in('id', userIds);

  const pMap = new Map<string, ProfileSummary>();
  for (const p of (profiles ?? []) as ProfileSummary[]) {
    pMap.set(p.id, p);
  }

  return data.map((inv) => ({
    ...(inv as TreatInvitationItem),
    sender: pMap.get(inv.sender_id as string) ?? null,
    recipient: pMap.get(inv.recipient_id as string) ?? null,
  }));
}

export async function sendTreatInvitation(payload: {
  senderId: string;
  recipientId: string;
  category: TreatCategory;
  message?: string;
  suggestedTime?: string;
  meetingPlace?: string;
}): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('invitations').insert({
    sender_id: payload.senderId,
    recipient_id: payload.recipientId,
    category: payload.category,
    message: payload.message?.trim() || null,
    suggested_time: payload.suggestedTime?.trim() || null,
    meeting_place: payload.meetingPlace?.trim() || null,
    status: 'pending',
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function updateInvitationStatus(
  invitationId: string,
  status: InvitationStatus
): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('invitations')
    .update({ status })
    .eq('id', invitationId);
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function fetchNotifications(userId: string): Promise<NotificationItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(25);
  if (error || !data) return [];
  return data as NotificationItem[];
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  if (!supabase) return;
  await supabase.from('notifications').update({ is_read: true }).eq('id', notificationId);
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
}

export function subscribeToUserNotifications(
  userId: string,
  onNew: (item: NotificationItem) => void,
  onChange?: (eventType: 'INSERT' | 'UPDATE' | 'DELETE', item: NotificationItem) => void
): () => void {
  if (!supabase) return () => {};
  const channelName = `notif_${userId}_${Math.random().toString(36).slice(2, 8)}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload.eventType === 'INSERT' && payload.new && 'id' in payload.new) {
          const item = payload.new as NotificationItem;
          onNew(item);
          onChange?.('INSERT', item);
        } else if (payload.eventType === 'UPDATE' && payload.new && 'id' in payload.new) {
          onChange?.('UPDATE', payload.new as NotificationItem);
        } else if (payload.eventType === 'DELETE' && payload.old && 'id' in payload.old) {
          onChange?.('DELETE', payload.old as NotificationItem);
        }
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}
