import { useEffect, useState, type FormEvent } from 'react';
import {
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  History,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Moon,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { ConfirmSignOutModal } from '@/components/common/ConfirmSignOutModal';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { useTheme } from '@/hooks/useTheme';
import { AuthServiceError, changePasswordWithCurrent } from '@/services/authService';
import { syncUserPreferences } from '@/services/profileService';
import type { LanguageCode, ThemeMode } from '@/types';
import { cn } from '@/utils/cn';
import {
  DEVICE_NOTIF_EVENT,
  getDeviceNotificationPermission,
  isDeviceNotificationsEnabled,
  requestDeviceNotificationPermission,
  setDeviceNotificationsEnabled,
  showDeviceNotification,
} from '@/utils/pwaNotifications';

const PASSWORD_REGEX = /^.{8,}$/;

export function SettingsPage() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { currentLanguage, setLanguage, languages } = useLanguage();
  const { user, profile, signOut } = useAuth();
  const [syncedNotice, setSyncedNotice] = useState(false);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [devicePerm, setDevicePerm] = useState(() => getDeviceNotificationPermission());
  const [deviceNotifOn, setDeviceNotifOn] = useState(() => isDeviceNotificationsEnabled());

  useEffect(() => {
    const sync = () => {
      setDevicePerm(getDeviceNotificationPermission());
      setDeviceNotifOn(isDeviceNotificationsEnabled());
    };
    window.addEventListener(DEVICE_NOTIF_EVENT, sync);
    return () => window.removeEventListener(DEVICE_NOTIF_EVENT, sync);
  }, []);

  const handleToggleDeviceNotifications = async () => {
    if (devicePerm === 'unsupported' || devicePerm === 'denied') return;
    if (devicePerm === 'default') {
      const result = await requestDeviceNotificationPermission();
      if (result === 'granted') {
        void showDeviceNotification({
          title: t('pwaNotifications.testTitle'),
          body: t('pwaNotifications.testBody'),
          url: '/settings',
          tag: 'uniplay-enabled',
        });
      }
      return;
    }
    const next = !deviceNotifOn;
    setDeviceNotificationsEnabled(next);
    if (next) {
      void showDeviceNotification({
        title: t('pwaNotifications.testTitle'),
        body: t('pwaNotifications.testBody'),
        url: '/settings',
        tag: 'uniplay-enabled',
      });
    }
  };

  const isStaff = Boolean(
    profile && ['moderator', 'admin', 'super_admin'].includes(profile.role)
  );

  // Change Password form state (requires current password when signed in)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState(false);

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;

    setPwError(null);
    setPwSuccess(false);

    if (!currentPassword) {
      setPwError(t('auth.errors.invalidCurrentPassword'));
      return;
    }
    if (!PASSWORD_REGEX.test(newPassword)) {
      setPwError(t('auth.errors.passwordWeak'));
      return;
    }
    if (newPassword === currentPassword) {
      setPwError(t('auth.errors.samePassword'));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError(t('auth.errors.passwordsMismatch'));
      return;
    }

    setPwSubmitting(true);
    try {
      await changePasswordWithCurrent(user.email, currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPwSuccess(true);
    } catch (err) {
      const code = err instanceof AuthServiceError ? err.code : 'unknown';
      const translated = t(`auth.errors.${code}`, { defaultValue: t('auth.errors.unknown') });
      if (code === 'unknown' && err instanceof Error && err.message) {
        setPwError(`${translated} (${err.message})`);
      } else {
        setPwError(translated);
      }
    } finally {
      setPwSubmitting(false);
    }
  };

  const handleThemeSelect = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    if (user) {
      void syncUserPreferences(user.id, { preferred_theme: nextTheme }).then(() => {
        setSyncedNotice(true);
        window.setTimeout(() => setSyncedNotice(false), 2000);
      });
    }
  };

  const handleLanguageSelect = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    if (user) {
      void syncUserPreferences(user.id, { preferred_language: nextLang }).then(() => {
        setSyncedNotice(true);
        window.setTimeout(() => setSyncedNotice(false), 2000);
      });
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <BackButton fallbackTo="/" />
          <div className="inline-flex items-center gap-2 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
            <SettingsIcon className="h-3.5 w-3.5" />
            <span>{t('nav.settings')}</span>
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('pages.settings.title')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {t('pages.settings.description')}
          </p>
        </div>

        {syncedNotice && (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            <span>{t('dashboard.syncedPreference')}</span>
          </div>
        )}
      </div>

      {/* Account & Quick Navigation Hub */}
      {user ? (
        <section className="uni-card space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <UserAvatar
                name={profile?.full_name ?? t('lobby.guestName')}
                avatarUrl={profile?.avatar_url}
                size="lg"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-lg font-extrabold text-slate-900 dark:text-white">
                    {profile?.full_name ?? t('lobby.guestName')}
                  </h2>
                  <RoleBadge role={profile?.role} />
                </div>
                <p className="truncate text-xs font-semibold text-purple-600 dark:text-violet-400">
                  @{profile?.username ?? 'member'}
                  {profile?.department ? ` · ${profile.department}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setConfirmLogoutOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t('nav.logout')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {[
              { to: '/profile', label: t('nav.profile'), icon: User },
              { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
              { to: '/matches', label: t('matches.navLabel'), icon: History },
              { to: '/leaderboard', label: t('nav.leaderboard'), icon: Trophy },
              { to: '/social', label: t('nav.social'), icon: Users },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="uni-surface flex items-center gap-2.5 px-3.5 py-3 text-xs font-bold text-slate-800 transition-colors hover:border-purple-300 hover:bg-purple-50/70 dark:text-slate-100 dark:hover:border-violet-500/40 dark:hover:bg-navy-700"
                >
                  <Icon className="h-4 w-4 shrink-0 text-purple-600 dark:text-violet-400" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
            {isStaff && (
              <Link
                to="/admin"
                className="flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-purple-600 via-violet-600 to-amber-500 px-3.5 py-3 text-xs font-extrabold text-white shadow-glow transition-all hover:brightness-110"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span className="truncate">{t('nav.admin')}</span>
              </Link>
            )}
          </div>
        </section>
      ) : (
        <section className="uni-card flex flex-wrap items-center justify-between gap-4 p-6">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {t('profilePreview.guestTitle')}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {t('profilePreview.subtitle')}
            </p>
          </div>
          <div className="flex gap-2">
            <Link to="/auth?tab=login" className="uni-btn-secondary px-4 py-2 text-xs">
              {t('nav.login')}
            </Link>
            <Link to="/auth?tab=register" className="uni-btn-primary px-4 py-2 text-xs">
              {t('nav.register')}
            </Link>
          </div>
        </section>
      )}

      {/* Theme selection */}
      <section className="uni-card p-6">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t('theme.label')}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleThemeSelect('dark')}
            className={cn(
              'flex items-start justify-between rounded-2xl border p-4 text-left transition-all',
              theme === 'dark'
                ? 'border-violet-500 bg-navy-800/90 ring-2 ring-violet-500/30'
                : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-navy-700 dark:bg-navy-800/40'
            )}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Moon className="h-4 w-4 text-violet-400" />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('theme.dark')}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {t('theme.darkDescription')}
              </p>
            </div>
            {theme === 'dark' && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleThemeSelect('light')}
            className={cn(
              'flex items-start justify-between rounded-2xl border p-4 text-left transition-all',
              theme === 'light'
                ? 'border-purple-500 bg-purple-50/70 ring-2 ring-purple-500/25'
                : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-navy-700 dark:bg-navy-800/40'
            )}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Sun className="h-4 w-4 text-amber-500" />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('theme.light')}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {t('theme.lightDescription')}
              </p>
            </div>
            {theme === 'light' && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-600 text-white">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>
        </div>
      </section>

      {/* Language selection */}
      <section className="uni-card p-6">
        <div className="flex items-center gap-2">
          <Globe className="h-5 w-5 text-purple-600 dark:text-violet-400" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {t('language.label')}
          </h2>
        </div>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {t('language.instantSwitch')}
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t('language.select')}>
          {languages.map((lang) => {
            const isActive = currentLanguage === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleLanguageSelect(lang.code)}
                className={cn(
                  'rounded-xl px-4 py-2 text-xs font-semibold transition-all',
                  isActive
                    ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                    : 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700'
                )}
              >
                {lang.nativeLabel}
              </button>
            );
          })}
        </div>
      </section>

      {/* Phone & Browser Alerts */}
      <section className="uni-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {deviceNotifOn ? (
                <BellRing className="h-5 w-5 text-emerald-500" />
              ) : (
                <BellOff className="h-5 w-5 text-purple-600 dark:text-violet-400" />
              )}
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {t('pwaNotifications.title')}
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {t('pwaNotifications.subtitle')}
            </p>
            <p
              className={cn(
                'pt-1 text-xs font-semibold',
                devicePerm === 'denied'
                  ? 'text-rose-600 dark:text-rose-300'
                  : deviceNotifOn
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-400'
              )}
            >
              {devicePerm === 'unsupported'
                ? t('pwaNotifications.statusUnsupported')
                : devicePerm === 'denied'
                  ? t('pwaNotifications.statusBlocked')
                  : deviceNotifOn
                    ? t('pwaNotifications.statusEnabled')
                    : devicePerm === 'granted'
                      ? t('pwaNotifications.statusDisabled')
                      : t('pwaNotifications.statusPrompt')}
            </p>
          </div>

          {devicePerm !== 'unsupported' && devicePerm !== 'denied' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleDeviceNotifications()}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-all',
                  deviceNotifOn
                    ? 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700'
                    : 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                )}
              >
                {deviceNotifOn ? (
                  <>
                    <BellOff className="h-3.5 w-3.5" />
                    <span>{t('pwaNotifications.disableBtn')}</span>
                  </>
                ) : (
                  <>
                    <BellRing className="h-3.5 w-3.5" />
                    <span>{t('pwaNotifications.enableBtn')}</span>
                  </>
                )}
              </button>

              {deviceNotifOn && (
                <button
                  type="button"
                  onClick={() =>
                    void showDeviceNotification({
                      title: t('pwaNotifications.testTitle'),
                      body: t('pwaNotifications.testBody'),
                      url: '/',
                      tag: `uniplay-test-${Date.now()}`,
                    })
                  }
                  className="uni-btn-secondary px-3.5 py-2 text-xs"
                >
                  {t('pwaNotifications.testBtn')}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {user && (
        <section className="uni-card p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-purple-600 dark:text-violet-400" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {t('passwordSecurity.title')}
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {t('passwordSecurity.subtitle')}
          </p>

          <form onSubmit={handlePasswordChange} className="mt-5 max-w-md space-y-4">
            {pwError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                {pwError}
              </div>
            )}
            {pwSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{t('passwordSecurity.success')}</span>
              </div>
            )}

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t('passwordSecurity.currentPassword')}
              <div className="relative mt-1.5">
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={t('passwordSecurity.currentPasswordPlaceholder')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:focus:border-violet-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((prev) => !prev)}
                  className="absolute inset-y-0 right-3 flex items-center text-slate-500 dark:text-slate-400"
                  aria-label="Toggle password visibility"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t('passwordSecurity.newPassword')}
              <input
                type={showPw ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t('auth.fields.passwordPlaceholder')}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:focus:border-violet-400"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t('passwordSecurity.confirmNewPassword')}
              <input
                type={showPw ? 'text' : 'password'}
                required
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder={t('auth.fields.confirmPasswordPlaceholder')}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:focus:border-violet-400"
              />
            </label>

            <button type="submit" disabled={pwSubmitting} className="uni-btn-primary px-5 py-2.5">
              {pwSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{pwSubmitting ? t('passwordSecurity.saving') : t('passwordSecurity.submit')}</span>
            </button>
          </form>
        </section>
      )}

      <ConfirmSignOutModal
        open={confirmLogoutOpen}
        onCancel={() => setConfirmLogoutOpen(false)}
        onConfirm={() => {
          setConfirmLogoutOpen(false);
          void signOut();
        }}
      />
    </div>
  );
}
