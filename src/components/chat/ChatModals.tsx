import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Forward,
  Loader2,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import type { ChatConversationSummary, UserProfile } from '@/types';
import { cn } from '@/utils/cn';

interface DeleteMessagesModalProps {
  open: boolean;
  count: number;
  otherUserName: string;
  canDeleteForEveryone: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (forEveryone: boolean) => void;
}

export function DeleteMessagesModal({
  open,
  count,
  otherUserName,
  canDeleteForEveryone,
  busy,
  onCancel,
  onConfirm,
}: DeleteMessagesModalProps) {
  const { t } = useTranslation();
  const [alsoForEveryone, setAlsoForEveryone] = useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-navy-700 dark:bg-navy-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <Trash2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {count > 1
                  ? t('chat.deleteSelectedTitle', { count })
                  : t('chat.deleteSingleTitle')}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t('chat.deleteConfirmDesc')}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {canDeleteForEveryone && (
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-100">
            <input
              type="checkbox"
              checked={alsoForEveryone}
              onChange={(e) => setAlsoForEveryone(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500"
            />
            <span>{t('chat.alsoDeleteFor', { name: otherUserName })}</span>
          </label>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setAlsoForEveryone(false);
              onCancel();
            }}
            className="uni-btn-secondary px-4 py-2 text-xs"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const choice = canDeleteForEveryone && alsoForEveryone;
              setAlsoForEveryone(false);
              onConfirm(choice);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            <span>{t('chat.deleteMessage')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface ForwardMessagesModalProps {
  open: boolean;
  count: number;
  conversations: ChatConversationSummary[];
  players: UserProfile[];
  blockedIds: string[];
  busy: boolean;
  onCancel: () => void;
  onConfirm: (targetConvIds: string[], newTargetUserIds: string[]) => void;
}

export function ForwardMessagesModal({
  open,
  count,
  conversations,
  players,
  blockedIds,
  busy,
  onCancel,
  onConfirm,
}: ForwardMessagesModalProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [selectedConvIds, setSelectedConvIds] = useState<string[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

  const existingUserIds = useMemo(
    () => new Set(conversations.map((c) => c.other_user.id)),
    [conversations]
  );

  const otherPlayers = useMemo(
    () =>
      players.filter(
        (p) => !existingUserIds.has(p.id) && !blockedIds.includes(p.id)
      ),
    [blockedIds, existingUserIds, players]
  );

  const q = query.trim().toLowerCase();
  const filteredConvs = conversations.filter(
    (c) =>
      !q ||
      c.other_user.full_name.toLowerCase().includes(q) ||
      c.other_user.username.toLowerCase().includes(q)
  );
  const filteredOtherPlayers = otherPlayers.filter(
    (p) =>
      !q ||
      p.full_name.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q)
  );

  if (!open) return null;

  const totalPicked = selectedConvIds.length + selectedUserIds.length;

  const toggleConv = (cid: string) => {
    setSelectedConvIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const toggleUser = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const closeAndReset = () => {
    setQuery('');
    setSelectedConvIds([]);
    setSelectedUserIds([]);
    onCancel();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!busy) closeAndReset();
      }}
    >
      <div
        className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-navy-700 dark:bg-navy-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-navy-700">
          <div className="flex items-center gap-2">
            <Forward className="h-4 w-4 text-purple-600 dark:text-violet-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              {t('chat.forwardTitle', { count })}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={closeAndReset}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-100 px-4 py-2.5 dark:border-navy-800">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('friends.searchPlaceholder')}
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-8 pr-3 text-base text-slate-900 dark:border-navy-700 dark:bg-navy-800 dark:text-white sm:text-xs"
            />
          </label>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
          {filteredConvs.map((conv) => {
            const checked = selectedConvIds.includes(conv.conversation_id);
            return (
              <button
                key={conv.conversation_id}
                type="button"
                onClick={() => toggleConv(conv.conversation_id)}
                className={cn(
                  'flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition-colors',
                  checked
                    ? 'bg-purple-50 ring-1 ring-purple-400 dark:bg-violet-500/15 dark:ring-violet-500/50'
                    : 'hover:bg-slate-50 dark:hover:bg-navy-800'
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <UserAvatar
                    name={conv.other_user.full_name}
                    avatarUrl={conv.other_user.avatar_url}
                    size="sm"
                    className="rounded-full"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {conv.other_user.full_name}
                      </span>
                      <RoleBadge role={conv.other_user.role} />
                    </div>
                    <p className="truncate text-[11px] text-slate-500">
                      @{conv.other_user.username}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                    checked
                      ? 'border-purple-600 bg-purple-600 text-white'
                      : 'border-slate-300 dark:border-navy-600'
                  )}
                >
                  {checked && <Check className="h-3 w-3" />}
                </span>
              </button>
            );
          })}

          {filteredOtherPlayers.length > 0 && (
            <>
              <p className="px-2 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t('chat.quickPlayers')}
              </p>
              {filteredOtherPlayers.map((p) => {
                const checked = selectedUserIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleUser(p.id)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition-colors',
                      checked
                        ? 'bg-purple-50 ring-1 ring-purple-400 dark:bg-violet-500/15 dark:ring-violet-500/50'
                        : 'hover:bg-slate-50 dark:hover:bg-navy-800'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar
                        name={p.full_name}
                        avatarUrl={p.avatar_url}
                        size="sm"
                        className="rounded-full"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                            {p.full_name}
                          </span>
                          <RoleBadge role={p.role} />
                        </div>
                        <p className="truncate text-[11px] text-slate-500">@{p.username}</p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                        checked
                          ? 'border-purple-600 bg-purple-600 text-white'
                          : 'border-slate-300 dark:border-navy-600'
                      )}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-4 py-3 dark:border-navy-700">
          <button
            type="button"
            disabled={busy}
            onClick={closeAndReset}
            className="uni-btn-secondary px-4 py-2 text-xs"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={busy || totalPicked === 0}
            onClick={() => {
              onConfirm(selectedConvIds, selectedUserIds);
              setQuery('');
              setSelectedConvIds([]);
              setSelectedUserIds([]);
            }}
            className="uni-btn-primary px-4 py-2 text-xs"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Forward className="h-3.5 w-3.5" />}
            <span>
              {t('chat.forwardSendBtn')} ({totalPicked})
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface ImageLightboxModalProps {
  imageUrl: string | null;
  onClose: () => void;
}

export function ImageLightboxModal({ imageUrl, onClose }: ImageLightboxModalProps) {
  const { t } = useTranslation();
  if (!imageUrl) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="mb-3 flex w-full max-w-3xl items-center justify-between"
        onClick={(e) => e.stopPropagation()}
      >
        <a
          href={imageUrl}
          target="_blank"
          rel="noopener noreferrer"
          download
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{t('chat.downloadFile')}</span>
        </a>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('nav.closeMenu')}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <img
        src={imageUrl}
        alt="Full attachment"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[80dvh] max-w-full rounded-2xl object-contain shadow-2xl"
      />
    </div>
  );
}
