import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Save,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { UserAvatar } from '@/components/common/UserAvatar';
import { AchievementsGrid } from '@/components/profile/AchievementsGrid';
import { useAuth } from '@/hooks/useAuth';
import { AuthServiceError } from '@/services/authService';
import {
  removeMyAvatar,
  updateMyProfile,
  uploadMyAvatar,
} from '@/services/profileService';

const USERNAME_REGEX = /^[A-Za-z0-9_]{3,24}$/;

export function ProfilePage() {
  const { t } = useTranslation();
  const { user, profile, stats, achievements, refreshProfile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [university, setUniversity] = useState('');
  const [department, setDepartment] = useState('');
  const [academicYear, setAcademicYear] = useState('Year 1');
  const [bio, setBio] = useState('');

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name);
    setUsername(profile.username);
    setUniversity(profile.university);
    setDepartment(profile.department);
    setAcademicYear(profile.academic_year);
    setBio(profile.bio ?? '');
  }, [profile]);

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

  const handleAvatarSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setSuccessMsg(null);
    setUploadingAvatar(true);

    try {
      await uploadMyAvatar(user.id, file, profile.avatar_url);
      await refreshProfile();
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

    if (cleanName.length < 2 || cleanName.length > 80) {
      setErrorMsg(t('auth.errors.fullNameInvalid'));
      return;
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setErrorMsg(t('auth.errors.usernameInvalid'));
      return;
    }
    if (university.trim().length < 2) {
      setErrorMsg(t('auth.errors.universityRequired'));
      return;
    }
    if (department.trim().length < 2) {
      setErrorMsg(t('auth.errors.departmentRequired'));
      return;
    }

    setSaving(true);
    try {
      await updateMyProfile(user.id, profile.username, {
        fullName: cleanName,
        username: cleanUsername,
        university,
        department,
        academicYear,
        bio: bio.slice(0, 300),
      });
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

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:focus:border-violet-400';

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-1.5">
        <BackButton fallbackTo="/dashboard" />
        <div className="inline-flex items-center gap-2 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
          <UserIcon className="h-3.5 w-3.5" />
          <span>@{profile.username}</span>
        </div>
        <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
          {t('profile.title')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">{t('profile.subtitle')}</p>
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
        {/* Left: Avatar & Stats */}
        <div className="space-y-6 lg:col-span-4">
          <section className="uni-card p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {t('profile.avatarTitle')}
            </h2>
            <div className="mt-4 flex flex-col items-center text-center">
              <UserAvatar
                name={profile.full_name}
                avatarUrl={profile.avatar_url}
                size="xl"
                className="h-24 w-24 text-3xl"
              />
              <p className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                {profile.full_name}
              </p>
              <p className="text-xs font-semibold text-purple-600 dark:text-violet-400">
                @{profile.username}
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarSelected}
                className="hidden"
              />

              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  className="uni-btn-primary px-4 py-2 text-xs"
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

                {profile.avatar_url && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={handleRemoveAvatar}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('profile.removeAvatar')}</span>
                  </button>
                )}
              </div>

              <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {t('profile.avatarHint')}
              </p>
            </div>
          </section>

          <section className="uni-card p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {t('dashboard.statsSummary')}
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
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

        {/* Right: Edit Form */}
        <section className="uni-card p-6 lg:col-span-8">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {t('profile.detailsTitle')}
          </h2>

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

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('auth.fields.username')}
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) =>
                    setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))
                  }
                  className={inputClass}
                />
              </label>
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

            <div className="pt-2">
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
        </section>
      </div>

      <AchievementsGrid items={achievements} />
    </div>
  );
}
