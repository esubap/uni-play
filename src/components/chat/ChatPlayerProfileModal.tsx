import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  ExternalLink,
  Flag,
  Gamepad2,
  GraduationCap,
  Loader2,
  Trophy,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RoleBadge } from '@/components/common/RoleBadge';
import { fetchPlayerProfileByUsername } from '@/services/profileService';
import type { ProfileSummary, PublicPlayerView, UserProfile } from '@/types';
import { getInitials } from '@/utils/avatar';

interface ChatPlayerProfileModalProps {
  username: string | null;
  fallbackProfile?: ProfileSummary | UserProfile | null;
  isCurrentUser?: boolean;
  onClose: () => void;
  onChallenge?: (profile: UserProfile) => void;
  onReport?: (userId: string) => void;
  onBlock?: (userId: string) => void;
}

const PLACEHOLDER_BIOS = new Set(['no', 'none', 'n/a', 'na', 'nil', '-', '.', '..']);

function cleanBio(bio: string | null | undefined): string | null {
  if (!bio) return null;
  const trimmed = bio.trim();
  if (!trimmed) return null;
  if (PLACEHOLDER_BIOS.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

export function ChatPlayerProfileModal({
  username,
  fallbackProfile,
  isCurrentUser = false,
  onClose,
  onChallenge,
  onReport,
  onBlock,
}: ChatPlayerProfileModalProps) {
  const { t } = useTranslation();
  const [data, setData] = useState<PublicPlayerView | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!username) {
      setData(null);
      return;
    }
    let active = true;
    setLoading(true);
    void fetchPlayerProfileByUsername(username)
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [username]);

  if (!username) return null;

  const profile = data?.profile ?? (fallbackProfile as UserProfile | undefined) ?? null;
  const stats = data?.stats ?? null;
  const unlockedAchievements = (data?.achievements ?? []).filter((a) => a.earned);
  const validBio = cleanBio(profile?.bio);
  const displayName = profile?.full_name ?? `@${username}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-navy-700 dark:bg-navy-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar with Back arrow and X */}
        <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 dark:border-navy-700">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('common.back')}</span>
          </button>
          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t('chat.playerInfo')}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('nav.closeMenu')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-300 dark:hover:bg-navy-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Full rectangular avatar */}
          {profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={displayName}
              className="h-52 w-full rounded-2xl object-cover ring-1 ring-slate-200 dark:ring-navy-700 sm:h-56"
            />
          ) : (
            <div className="flex h-44 w-full items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 via-violet-600 to-blue-600 text-5xl font-extrabold text-white shadow-inner">
              {getInitials(displayName)}
            </div>
          )}

          {/* Identity (no private email/phone shown) */}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {displayName}
              </h3>
              <RoleBadge role={profile?.role} />
            </div>
            <p className="text-xs font-semibold text-purple-600 dark:text-violet-400">
              @{profile?.username ?? username}
            </p>
            {profile?.university && (
              <p className="inline-flex items-center gap-1.5 pt-1 text-xs text-slate-600 dark:text-slate-300">
                <GraduationCap className="h-3.5 w-3.5 shrink-0 text-purple-500" />
                <span>
                  {profile.university}
                  {profile.department ? ` · ${profile.department}` : ''}
                  {profile.academic_year ? ` (${profile.academic_year})` : ''}
                </span>
              </p>
            )}
            {validBio && (
              <p className="mt-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200">
                {validBio}
              </p>
            )}
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-6 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-purple-600" />
              <span>{t('common.loading')}</span>
            </div>
          ) : (
            <>
              {/* Stats grid */}
              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: t('profilePreview.wins'), value: stats?.wins ?? 0 },
                  { label: t('profilePreview.losses'), value: stats?.losses ?? 0 },
                  { label: t('profilePreview.draws'), value: stats?.draws ?? 0 },
                  { label: t('profilePreview.points'), value: stats?.points ?? 0 },
                ].map((stat) => (
                  <div key={stat.label} className="uni-surface px-2 py-2.5 text-center">
                    <p className="text-base font-extrabold text-slate-900 dark:text-white">
                      {stat.value}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {stat.label}
                    </p>
                  </div>
                ))}
              </div>

              {/* Unlocked Achievements */}
              {unlockedAchievements.length > 0 && (
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Trophy className="h-3.5 w-3.5 text-amber-500" />
                    <span>
                      {t('chat.achievementsLabel')} ({unlockedAchievements.length})
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {unlockedAchievements.map((item) => (
                      <span
                        key={item.achievement.id}
                        className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-semibold text-purple-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200"
                      >
                        <Trophy className="h-3 w-3 text-amber-500" />
                        <span>{t(item.achievement.title_key)}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Action buttons */}
          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              to={`/players/${profile?.username ?? username}`}
              onClick={onClose}
              className="uni-btn-secondary flex-1 justify-center py-2 text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{t('chat.openFullProfile')}</span>
            </Link>

            {!isCurrentUser && data?.profile && onChallenge && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onChallenge(data.profile);
                }}
                className="uni-btn-primary flex-1 justify-center py-2 text-xs"
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                <span>{t('chat.challengePlayer')}</span>
              </button>
            )}
          </div>

          {!isCurrentUser && profile?.id && (onReport || onBlock) && (
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-navy-800">
              {onReport && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReport(profile.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-800"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{t('chat.reportUser')}</span>
                </button>
              )}
              {onBlock && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onBlock(profile.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>{t('friends.block')}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
