import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AtSign,
  BookOpen,
  Building2,
  Camera,
  CheckCircle2,
  GraduationCap,
  Loader2,
  MessageSquareText,
  Pencil,
  Save,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { AchievementsGrid } from '@/components/profile/AchievementsGrid';
import { AvatarCropModal } from '@/components/profile/AvatarCropModal';
import { useAuth } from '@/hooks/useAuth';
import { AuthServiceError } from '@/services/authService';
import {
  removeMyAvatar,
  updateMyProfile,
  uploadMyAvatar,
} from '@/services/profileService';

const USERNAME_REGEX = /^[A-Za-z][A-Za-z0-9_]{2,19}$/;
const ALLOWED_CROP_INPUT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_CROP_INPUT_BYTES = 10 * 1024 * 1024; // 10 MB pre-crop limit

export function ProfilePage() {
  const { t } = useTranslation();
  const { user, profile, stats, achievements, refreshProfile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isEditing, setIsEditing] = useState(false);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [university, setUniversity] = useState('');
  const [department, setDepartment] = useState('');
  const [academicYear, setAcademicYear] = useState('Year 1');
  const [bio, setBio] = useState('');

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Sync saved profile into form state ONLY when NOT actively editing
  useEffect(() => {
    if (!profile || isEditing) return;
    setFullName(profile.full_name);
    setUsername(profile.username);
    setUniversity(profile.university);
    setDepartment(profile.department);
    setAcademicYear(profile.academic_year);
    setBio(profile.bio ?? '');
  }, [profile, isEditing]);

  if (!user || !profile) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-purple-600 dark:text-violet-400" />
      </div>
    );
  }

  const translateErr = (err: unknown) => {
    if (err instanceof AuthServiceError) {
      return t(`auth.errors.${err.code}`, { defaultValue: t('auth.errors.unknown') });
    }
    return t('auth.errors.unknown');
  };

  const handleToggleEdit = () => {
    setErrorMsg(null);
    if (isEditing) {
      setFullName(profile.full_name);
      setUsername(profile.username);
      setUniversity(profile.university);
      setDepartment(profile.department);
      setAcademicYear(profile.academic_year);
      setBio(profile.bio ?? '');
      setCropFile(null);
      setIsEditing(false);
    } else {
      setFullName(profile.full_name);
      setUsername(profile.username);
      setUniversity(profile.university);
      setDepartment(profile.department);
      setAcademicYear(profile.academic_year);
      setBio(profile.bio ?? '');
      setSuccessMsg(null);
      setIsEditing(true);
    }
  };

  const handleAvatarFilePicked = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    if (!ALLOWED_CROP_INPUT_TYPES.has(file.type)) {
      setErrorMsg(t('auth.errors.avatarInvalidType'));
      return;
    }
    if (file.size > MAX_CROP_INPUT_BYTES) {
      setErrorMsg(t('profile.avatarCropTooLarge'));
      return;
    }

    setCropFile(file);
  };

  const handleConfirmCroppedAvatar = async (croppedFile: File) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setUploadingAvatar(true);

    try {
      await uploadMyAvatar(user.id, croppedFile, profile.avatar_url);
      await refreshProfile();
      setCropFile(null);
      setSuccessMsg(t('profile.avatarUpdated'));
    } catch (err) {
      setErrorMsg(translateErr(err));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!profile.avatar_url) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setUploadingAvatar(true);

    try {
      await removeMyAvatar(user.id, profile.avatar_url);
      await refreshProfile();
      setSuccessMsg(t('profile.avatarRemoved'));
    } catch (err) {
      setErrorMsg(translateErr(err));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanName = fullName.trim();
    const cleanUsername = username.trim();
    const cleanUniversity = university.trim();
    const cleanDepartment = department.trim();

    if (cleanName.length < 2 || cleanName.length > 80) {
      setErrorMsg(t('auth.errors.fullNameInvalid'));
      return;
    }
    if (cleanUsername !== profile.username && !USERNAME_REGEX.test(cleanUsername)) {
      setErrorMsg(t('auth.errors.usernameInvalid'));
      return;
    }
    if (cleanUniversity.length < 2) {
      setErrorMsg(t('auth.errors.universityRequired'));
      return;
    }
    if (cleanDepartment.length < 2) {
      setErrorMsg(t('auth.errors.departmentRequired'));
      return;
    }

    setSaving(true);
    try {
      await updateMyProfile(user.id, profile.username, {
        fullName: cleanName,
        username: cleanUsername,
        university: cleanUniversity,
        department: cleanDepartment,
        academicYear: academicYear.trim(),
        bio: bio.trim().slice(0, 300),
      });
      setIsEditing(false);
      await refreshProfile();
      setSuccessMsg(t('profile.savedSuccess'));
    } catch (err) {
      setErrorMsg(translateErr(err));
    } finally {
      setSaving(false);
    }
  };

  const totalGames = stats?.total_games ?? 0;
  const winRate = totalGames > 0 ? Math.round(((stats?.wins ?? 0) / totalGames) * 100) : 0;
  const trimmedBio = profile.bio?.trim() ?? '';

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[16px] text-slate-900 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:focus:border-violet-400 sm:text-sm';

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:space-y-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="space-y-1.5">
        <BackButton fallbackTo="/dashboard" />
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
          {t('profile.title')}
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300 sm:text-sm">
          {t('profile.subtitle')}
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Clean Social Profile Header + Match Summary */}
        <div className="space-y-6 lg:col-span-5">
          <section className="uni-card space-y-4 p-5 sm:p-6">
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <UserAvatar
                  name={profile.full_name}
                  avatarUrl={profile.avatar_url}
                  size="xl"
                  className="h-20 w-20 rounded-2xl text-2xl sm:h-24 sm:w-24 sm:text-3xl"
                />
                {/* Show camera overlay ONLY while editing */}
                {isEditing && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label={t('profile.changeAvatar')}
                    className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-purple-600 shadow-md hover:bg-slate-50 dark:border-navy-600 dark:bg-navy-800 dark:text-violet-300"
                  >
                    {uploadingAvatar ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="truncate text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
                  {profile.full_name}
                </h2>
                <p className="truncate text-xs font-semibold text-purple-600 dark:text-violet-400">
                  @{profile.username}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <RoleBadge role={profile.role} className="px-2 py-0.5 text-[10px]" />
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    <span>{profile.academic_year}</span>
                  </span>
                </div>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatarFilePicked}
              className="hidden"
            />

            {/* Header Action Slot: Only "Edit Profile" in read-only view; Change Photo + Remove + Cancel (X) in Edit mode */}
            <div className="flex flex-wrap items-center gap-2">
              {isEditing && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  className="uni-btn-secondary flex-1 justify-center px-3 py-2 text-xs"
                >
                  {uploadingAvatar ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {uploadingAvatar
                      ? t('profile.uploading')
                      : profile.avatar_url
                        ? t('profile.changeAvatar')
                        : t('profile.uploadAvatar')}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleEdit}
                aria-label={isEditing ? t('common.cancel') : t('profile.editProfile')}
                className={
                  isEditing
                    ? 'inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:border-navy-600 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-rose-500/15 dark:hover:text-rose-300'
                    : 'uni-btn-primary w-full justify-center px-4 py-2 text-xs'
                }
              >
                {isEditing ? (
                  <>
                    <X className="h-3.5 w-3.5" />
                    <span>{t('common.cancel')}</span>
                  </>
                ) : (
                  <>
                    <Pencil className="h-3.5 w-3.5" />
                    <span>{t('profile.editProfile')}</span>
                  </>
                )}
              </button>

              {isEditing && profile.avatar_url && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={handleRemoveAvatar}
                  title={t('profile.removeAvatar')}
                  aria-label={t('profile.removeAvatar')}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {isEditing && (
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {t('profile.avatarHint')}
              </p>
            )}
          </section>

          <section className="uni-card p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {t('dashboard.statsSummary')}
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
              {[
                { label: t('profilePreview.wins'), value: stats?.wins ?? 0 },
                { label: t('profilePreview.losses'), value: stats?.losses ?? 0 },
                { label: t('profilePreview.draws'), value: stats?.draws ?? 0 },
                { label: t('dashboard.totalGames'), value: totalGames },
                { label: t('profilePreview.points'), value: stats?.points ?? 0 },
                { label: t('dashboard.winRate'), value: `${winRate}%` },
              ].map((item) => (
                <div key={item.label} className="uni-surface p-3 text-center">
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {item.value}
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {item.label}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Read-only Profile Cards by default, OR Editable Form when Edit Profile is active */}
        <section className="uni-card p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {t('profile.detailsTitle')}
            </h2>
          </div>

          {!isEditing ? (
            <div className="mt-5 space-y-3">
              <div className="uni-surface flex items-start gap-3 px-4 py-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-purple-600 dark:bg-violet-500/15 dark:text-violet-300">
                  <MessageSquareText className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('profile.bioLabel')}
                  </p>
                  {trimmedBio ? (
                    <p className="mt-0.5 break-words text-sm font-bold text-slate-900 dark:text-white">
                      {trimmedBio}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs italic text-slate-400/80 dark:text-slate-500">
                      {t('profile.noBioYet')}
                    </p>
                  )}
                </div>
              </div>

              {[
                {
                  icon: UserIcon,
                  label: t('auth.fields.fullName'),
                  value: profile.full_name,
                },
                {
                  icon: AtSign,
                  label: t('auth.fields.username'),
                  value: `@${profile.username}`,
                },
                {
                  icon: Building2,
                  label: t('auth.fields.university'),
                  value: profile.university,
                },
                {
                  icon: BookOpen,
                  label: t('auth.fields.department'),
                  value: profile.department,
                },
                {
                  icon: GraduationCap,
                  label: t('auth.fields.academicYear'),
                  value: profile.academic_year,
                },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <div
                    key={row.label}
                    className="uni-surface flex items-start gap-3 px-4 py-3"
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-purple-600 dark:bg-violet-500/15 dark:text-violet-300">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {row.label}
                      </p>
                      <p className="mt-0.5 break-words text-sm font-bold text-slate-900 dark:text-white">
                        {row.value}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t('auth.fields.fullName')}
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className={inputClass}
                  />
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {t('auth.fields.username')}
                    <input
                      type="text"
                      required
                      maxLength={20}
                      value={username}
                      onChange={(e) =>
                        setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))
                      }
                      className={inputClass}
                    />
                  </label>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                    {t('auth.fields.usernameHint')}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t('auth.fields.university')}
                  <input
                    type="text"
                    required
                    value={university}
                    onChange={(e) => setUniversity(e.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t('auth.fields.department')}
                  <input
                    type="text"
                    required
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('auth.fields.academicYear')}
                <select
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className={inputClass}
                >
                  <option value="Year 1">{t('auth.years.year1')}</option>
                  <option value="Year 2">{t('auth.years.year2')}</option>
                  <option value="Year 3">{t('auth.years.year3')}</option>
                  <option value="Year 4">{t('auth.years.year4')}</option>
                  <option value="Year 5+">{t('auth.years.year5')}</option>
                  <option value="Postgraduate">{t('auth.years.postgrad')}</option>
                  <option value="Community">{t('auth.years.community')}</option>
                </select>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t('profile.bioLabel')}
                  <textarea
                    rows={3}
                    maxLength={300}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={t('profile.bioPlaceholder')}
                    className={inputClass}
                  />
                </label>
                <p className="mt-1 text-right text-[11px] text-slate-500 dark:text-slate-400">
                  {t('profile.bioCounter', { count: bio.length })}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button type="submit" disabled={saving} className="uni-btn-primary">
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>{saving ? t('profile.saving') : t('profile.saveChanges')}</span>
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      <AchievementsGrid items={achievements} />

      <AvatarCropModal
        file={cropFile}
        uploading={uploadingAvatar}
        onCancel={() => setCropFile(null)}
        onConfirm={(croppedFile) => void handleConfirmCroppedAvatar(croppedFile)}
      />
    </div>
  );
}
