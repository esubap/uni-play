import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Coffee,
  CupSoda,
  Flame,
  Heart,
  ImagePlus,
  Loader2,
  MessageCircle,
  Send,
  ShieldAlert,
  Sparkles,
  ThumbsUp,
  Trash2,
  Utensils,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import { searchUsersByUsername } from '@/services/chatService';
import {
  addPostComment,
  createSocialPost,
  deleteSocialPost,
  fetchInvitationsForUser,
  fetchSocialFeed,
  sendTreatInvitation,
  togglePostReaction,
  updateInvitationStatus,
} from '@/services/socialService';
import type {
  ReactionEmoji,
  SocialPostItem,
  TreatCategory,
  TreatInvitationItem,
  UserProfile,
} from '@/types';
import { cn } from '@/utils/cn';

const REACTIONS: Array<{ key: ReactionEmoji; icon: typeof ThumbsUp }> = [
  { key: 'like', icon: ThumbsUp },
  { key: 'love', icon: Heart },
  { key: 'gg', icon: Sparkles },
  { key: 'fire', icon: Flame },
];

export function SocialPage() {
  const { t } = useTranslation();
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();

  const initialTab = searchParams.get('tab') === 'invites' ? 'invites' : 'feed';
  const initialRecipient = searchParams.get('recipient') ?? '';

  const [tab, setTab] = useState<'feed' | 'invites'>(initialTab);
  const [posts, setPosts] = useState<SocialPostItem[]>([]);
  const [postContent, setPostContent] = useState('');
  const [postImage, setPostImage] = useState<File | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const postFileRef = useRef<HTMLInputElement | null>(null);

  // Voluntary invitations state
  const [invitations, setInvitations] = useState<TreatInvitationItem[]>([]);
  const [playersList, setPlayersList] = useState<UserProfile[]>([]);
  const [recipientId, setRecipientId] = useState(initialRecipient);
  const [category, setCategory] = useState<TreatCategory>('coffee');
  const [inviteMessage, setInviteMessage] = useState('');
  const [suggestedTime, setSuggestedTime] = useState('');
  const [meetingPlace, setMeetingPlace] = useState('');
  const [inviteSentNotice, setInviteSentNotice] = useState(false);

  const loadFeedAndInvites = useCallback(async () => {
    if (!user) return;
    const [feedData, invData, players] = await Promise.all([
      fetchSocialFeed(20),
      fetchInvitationsForUser(user.id),
      searchUsersByUsername('', user.id),
    ]);
    setPosts(feedData);
    setInvitations(invData);
    setPlayersList(players);
  }, [user]);

  useEffect(() => {
    void loadFeedAndInvites();
  }, [loadFeedAndInvites]);

  if (!user) return null;

  const isStaff = Boolean(
    profile && ['moderator', 'admin', 'super_admin'].includes(profile.role)
  );

  const handlePublishPost = async (e: FormEvent) => {
    e.preventDefault();
    if (!postContent.trim()) return;
    setPublishing(true);
    try {
      await createSocialPost({
        authorId: user.id,
        content: postContent,
        imageFile: postImage,
      });
      setPostContent('');
      setPostImage(null);
      if (postFileRef.current) postFileRef.current.value = '';
      await loadFeedAndInvites();
    } finally {
      setPublishing(false);
    }
  };

  const handleComment = async (postId: string, e: FormEvent) => {
    e.preventDefault();
    const text = (commentInputs[postId] ?? '').trim();
    if (!text) return;
    await addPostComment(postId, user.id, text);
    setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
    await loadFeedAndInvites();
  };

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!recipientId) return;
    await sendTreatInvitation({
      senderId: user.id,
      recipientId,
      category,
      message: inviteMessage,
      suggestedTime,
      meetingPlace,
    });
    setInviteMessage('');
    setSuggestedTime('');
    setMeetingPlace('');
    setInviteSentNotice(true);
    window.setTimeout(() => setInviteSentNotice(false), 3000);
    await loadFeedAndInvites();
  };

  const receivedInvites = invitations.filter((i) => i.recipient_id === user.id);
  const sentInvites = invitations.filter((i) => i.sender_id === user.id);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 dark:border-navy-700 md:flex-row md:items-end">
        <div className="space-y-1.5">
          <BackButton fallbackTo="/" />
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('social.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t('social.subtitle')}</p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('feed')}
            className={cn(
              'rounded-xl px-4 py-2 text-xs font-bold',
              tab === 'feed'
                ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                : 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
            )}
          >
            {t('social.tabFeed')}
          </button>
          <button
            type="button"
            onClick={() => setTab('invites')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold',
              tab === 'invites'
                ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                : 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
            )}
          >
            <Coffee className="h-3.5 w-3.5" />
            <span>{t('social.tabInvites')}</span>
          </button>
        </div>
      </div>

      {/* SOCIAL FEED TAB */}
      {tab === 'feed' && (
        <div className="mx-auto max-w-3xl space-y-6">
          <form onSubmit={handlePublishPost} className="uni-card space-y-3 p-5">
            <textarea
              rows={3}
              required
              maxLength={1200}
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              placeholder={t('social.postPlaceholder')}
              className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm dark:border-navy-700 dark:bg-navy-800 dark:text-white"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <input
                  ref={postFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    setPostImage(e.target.files?.[0] ?? null)
                  }
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => postFileRef.current?.click()}
                  className="uni-btn-secondary px-3 py-1.5 text-xs"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{postImage ? postImage.name : t('social.addPhoto')}</span>
                </button>
              </div>
              <button type="submit" disabled={publishing} className="uni-btn-primary text-xs">
                {publishing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{publishing ? t('social.publishing') : t('social.publishPost')}</span>
              </button>
            </div>
          </form>

          {posts.length === 0 ? (
            <div className="uni-card p-8 text-center text-sm text-slate-500">
              {t('social.noPosts')}
            </div>
          ) : (
            posts.map((post) => {
              const myReaction = post.reactions.find((r) => r.user_id === user.id);
              const canDelete = post.author_id === user.id || isStaff;

              return (
                <article key={post.id} className="uni-card space-y-4 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <Link
                      to={`/players/${post.author?.username ?? ''}`}
                      className="flex items-center gap-3"
                    >
                      <UserAvatar
                        name={post.author?.full_name ?? 'Member'}
                        avatarUrl={post.author?.avatar_url}
                        size="md"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {post.author?.full_name ?? 'Member'}
                          </p>
                          <RoleBadge role={post.author?.role} />
                        </div>
                        <p className="text-[11px] text-slate-500">
                          @{post.author?.username} · {new Date(post.created_at).toLocaleString()}
                        </p>
                      </div>
                    </Link>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() =>
                          void deleteSocialPost(post.id).then(loadFeedAndInvites)
                        }
                        className="rounded-lg p-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                    {post.content}
                  </p>

                  {post.image_url && (
                    <img
                      src={post.image_url}
                      alt="Post attachment"
                      className="max-h-80 w-full rounded-2xl object-cover"
                    />
                  )}

                  {/* Reactions */}
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-navy-700/70">
                    {REACTIONS.map(({ key, icon: Icon }) => {
                      const count = post.reactions.filter((r) => r.emoji === key).length;
                      const active = myReaction?.emoji === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() =>
                            void togglePostReaction(post.id, user.id, key, myReaction).then(
                              loadFeedAndInvites
                            )
                          }
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all',
                            active
                              ? 'bg-purple-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-200'
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{t(`social.reactions.${key}`)}</span>
                          {count > 0 && <span>({count})</span>}
                        </button>
                      );
                    })}
                  </div>

                  {/* Comments */}
                  <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-navy-700/70">
                    {post.comments.map((c) => (
                      <div key={c.id} className="uni-surface px-3.5 py-2 text-xs">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {c.author?.full_name ?? 'Member'}:{' '}
                        </span>
                        <span className="text-slate-700 dark:text-slate-200">{c.content}</span>
                      </div>
                    ))}
                    <form
                      onSubmit={(e) => void handleComment(post.id, e)}
                      className="flex gap-2 pt-1"
                    >
                      <input
                        type="text"
                        maxLength={500}
                        value={commentInputs[post.id] ?? ''}
                        onChange={(e) =>
                          setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))
                        }
                        placeholder={t('social.commentPlaceholder')}
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                      />
                      <button type="submit" className="uni-btn-secondary px-3 py-1.5 text-xs">
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>{t('social.commentSubmit')}</span>
                      </button>
                    </form>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* VOLUNTARY INVITATIONS TAB */}
      {tab === 'invites' && (
        <div className="space-y-6">
          <div className="flex items-start gap-3 rounded-2xl border border-purple-200 bg-purple-50/80 p-4 text-xs font-semibold text-purple-900 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-purple-600 dark:text-violet-400" />
            <span>{t('social.invites.voluntaryNotice')}</span>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleSendInvite}
              className="uni-card space-y-4 p-6 lg:col-span-5"
            >
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                <CupSoda className="h-5 w-5 text-purple-600 dark:text-violet-400" />
                <span>{t('social.invites.sendTitle')}</span>
              </h2>

              <label className="block text-xs font-semibold">
                {t('social.invites.recipientLabel')}
                <select
                  required
                  value={recipientId}
                  onChange={(e) => setRecipientId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                >
                  <option value="">--</option>
                  {playersList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} (@{p.username})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold">
                {t('social.invites.categoryLabel')}
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TreatCategory)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                >
                  {(['coffee', 'tea', 'juice', 'snacks', 'food', 'other'] as TreatCategory[]).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {t(`social.invites.categories.${cat}`)}
                      </option>
                    )
                  )}
                </select>
              </label>

              <label className="block text-xs font-semibold">
                {t('social.invites.timeLabel')}
                <input
                  type="text"
                  maxLength={100}
                  value={suggestedTime}
                  onChange={(e) => setSuggestedTime(e.target.value)}
                  placeholder={t('social.invites.timePlaceholder')}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                />
              </label>

              <label className="block text-xs font-semibold">
                {t('social.invites.placeLabel')}
                <input
                  type="text"
                  maxLength={120}
                  value={meetingPlace}
                  onChange={(e) => setMeetingPlace(e.target.value)}
                  placeholder={t('social.invites.placePlaceholder')}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                />
              </label>

              <label className="block text-xs font-semibold">
                {t('social.invites.messageLabel')}
                <textarea
                  rows={2}
                  maxLength={300}
                  value={inviteMessage}
                  onChange={(e) => setInviteMessage(e.target.value)}
                  placeholder={t('social.invites.messagePlaceholder')}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                />
              </label>

              <button type="submit" className="uni-btn-primary w-full">
                <Utensils className="h-4 w-4" />
                <span>{t('social.invites.sendBtn')}</span>
              </button>

              {inviteSentNotice && (
                <p className="text-center text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {t('social.invites.sentSuccess')}
                </p>
              )}
            </form>

            {/* Received & Sent Invitations */}
            <div className="space-y-6 lg:col-span-7">
              <section className="uni-card space-y-3 p-5">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {t('social.invites.received')}
                </h2>
                {receivedInvites.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('social.invites.empty')}</p>
                ) : (
                  receivedInvites.map((inv) => (
                    <div key={inv.id} className="uni-surface space-y-2 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">
                          {inv.sender?.full_name} —{' '}
                          {t(`social.invites.categories.${inv.category}`)}
                        </span>
                        <span className="rounded-full bg-purple-100 px-2.5 py-0.5 font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
                          {t(`social.invites.statuses.${inv.status}`)}
                        </span>
                      </div>
                      {inv.message && <p>{inv.message}</p>}
                      {(inv.suggested_time || inv.meeting_place) && (
                        <p className="text-slate-500 dark:text-slate-400">
                          {[inv.suggested_time, inv.meeting_place].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {inv.status === 'pending' && (
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              void updateInvitationStatus(inv.id, 'accepted').then(
                                loadFeedAndInvites
                              )
                            }
                            className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white"
                          >
                            {t('social.invites.accept')}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void updateInvitationStatus(inv.id, 'declined').then(
                                loadFeedAndInvites
                              )
                            }
                            className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white"
                          >
                            {t('social.invites.decline')}
                          </button>
                        </div>
                      )}
                      {inv.status === 'accepted' && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateInvitationStatus(inv.id, 'completed').then(
                              loadFeedAndInvites
                            )
                          }
                          className="uni-btn-secondary px-3 py-1 text-xs"
                        >
                          {t('social.invites.complete')}
                        </button>
                      )}
                    </div>
                  ))
                )}
              </section>

              <section className="uni-card space-y-3 p-5">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {t('social.invites.sent')}
                </h2>
                {sentInvites.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('social.invites.empty')}</p>
                ) : (
                  sentInvites.map((inv) => (
                    <div key={inv.id} className="uni-surface space-y-2 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">
                          → {inv.recipient?.full_name} (
                          {t(`social.invites.categories.${inv.category}`)})
                        </span>
                        <span className="rounded-full bg-slate-200 px-2.5 py-0.5 font-bold text-slate-700 dark:bg-navy-700 dark:text-slate-200">
                          {t(`social.invites.statuses.${inv.status}`)}
                        </span>
                      </div>
                      {inv.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateInvitationStatus(inv.id, 'cancelled').then(
                              loadFeedAndInvites
                            )
                          }
                          className="rounded-lg bg-slate-600 px-3 py-1 font-semibold text-white"
                        >
                          {t('social.invites.cancel')}
                        </button>
                      )}
                    </div>
                  ))
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
