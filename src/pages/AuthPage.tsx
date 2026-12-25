import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Loader2,
  Mail,
  MailCheck,
  MessageCircle,
  Phone,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { OtpInput } from '@/components/auth/OtpInput';
import { UniPlayLogo } from '@/components/branding/UniPlayLogo';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { useTheme } from '@/hooks/useTheme';
import {
  AuthServiceError,
  checkUsernameAvailable,
  resendSignupOtp,
  sendPasswordRecovery,
  signInWithEmail,
  signUpWithOtp,
  uploadInitialAvatar,
  verifyRecoveryOtp,
  verifySignupOtp,
} from '@/services/authService';
import { isSupabaseConfigured } from '@/services/supabase';
import { validateAvatarFile } from '@/utils/avatar';
import { cn } from '@/utils/cn';

type AuthView = 'login' | 'register' | 'otp' | 'forgot';

const USERNAME_REGEX = /^[A-Za-z][A-Za-z0-9_]{2,19}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_REGEX = /^.{8,}$/;
const RESEND_COOLDOWN_SECONDS = 60;

export function AuthPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: authLoading, isRecoveryMode, refreshProfile } = useAuth();
  const { currentLanguage } = useLanguage();
  const { theme } = useTheme();

  const initialTab = searchParams.get('tab') === 'register' ? 'register' : 'login';
  const [view, setView] = useState<AuthView>(initialTab);

  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested === 'register') setView('register');
    else if (requested === 'login') setView('login');
  }, [searchParams]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Register fields (no phone number requested)
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [university, setUniversity] = useState('');
  const [department, setDepartment] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // OTP verification state
  const [pendingEmail, setPendingEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [recoverySent, setRecoverySent] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) {
        URL.revokeObjectURL(avatarPreviewUrl);
      }
    };
  }, [avatarPreviewUrl]);

  // Debounced username availability check
  useEffect(() => {
    const clean = username.trim();
    if (!isSupabaseConfigured || !USERNAME_REGEX.test(clean)) {
      setUsernameStatus('idle');
      return;
    }

    let active = true;
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const available = await checkUsernameAvailable(clean);
        if (active) {
          setUsernameStatus(available ? 'available' : 'taken');
        }
      } catch {
        if (active) setUsernameStatus('idle');
      }
    }, 450);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [username]);

  if (!authLoading && user && view !== 'otp' && view !== 'forgot') {
    return <Navigate to={isRecoveryMode ? '/auth/reset-password' : '/dashboard'} replace />;
  }

  const translateError = (err: unknown): string => {
    if (err instanceof AuthServiceError) {
      const translated = t(`auth.errors.${err.code}`, { defaultValue: t('auth.errors.unknown') });
      if (
        (err.code === 'unknown' ||
          err.code === 'databaseSetupIncomplete' ||
          err.code === 'emailDeliveryFailed') &&
        err.message &&
        err.message !== err.code
      ) {
        return `${translated} (${err.message})`;
      }
      return translated;
    }
    return t('auth.errors.unknown');
  };

  const switchView = (nextView: AuthView) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setView(nextView);
  };

  const handleAvatarChange = (e: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateAvatarFile(file);
    if (!validation.valid) {
      setErrorMsg(
        t(validation.errorKey === 'tooLarge' ? 'auth.errors.avatarTooLarge' : 'auth.errors.avatarInvalidType')
      );
      e.target.value = '';
      return;
    }

    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const clearAvatar = () => {
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(null);
    setAvatarPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!EMAIL_REGEX.test(loginEmail.trim())) {
      setErrorMsg(t('auth.errors.emailInvalid'));
      return;
    }
    if (!loginPassword) {
      setErrorMsg(t('auth.errors.invalidCredentials'));
      return;
    }

    setSubmitting(true);
    try {
      await signInWithEmail(loginEmail, loginPassword);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      if (err instanceof AuthServiceError && err.code === 'emailNotConfirmed') {
        setPendingEmail(loginEmail.trim().toLowerCase());
        setOtpCode('');
        setView('otp');
      }
      setErrorMsg(translateError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedName = fullName.trim();
    const cleanUsername = username.trim();
    const cleanEmail = regEmail.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setErrorMsg(t('auth.errors.fullNameInvalid'));
      return;
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setErrorMsg(t('auth.errors.usernameInvalid'));
      return;
    }
    if (usernameStatus === 'taken') {
      setErrorMsg(t('auth.errors.usernameTaken'));
      return;
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setErrorMsg(t('auth.errors.emailInvalid'));
      return;
    }
    if (!PASSWORD_REGEX.test(regPassword)) {
      setErrorMsg(t('auth.errors.passwordWeak'));
      return;
    }
    if (regPassword !== confirmPassword) {
      setErrorMsg(t('auth.errors.passwordsMismatch'));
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
    if (!academicYear.trim()) {
      setErrorMsg(t('auth.fields.academicYearPlaceholder'));
      return;
    }

    setSubmitting(true);
    try {
      await signUpWithOtp({
        fullName: trimmedName,
        username: cleanUsername,
        email: cleanEmail,
        password: regPassword,
        university: university.trim(),
        department: department.trim(),
        academicYear,
        preferredLanguage: currentLanguage,
        preferredTheme: theme,
      });

      setPendingEmail(cleanEmail);
      setOtpCode('');
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setView('otp');
    } catch (err) {
      setErrorMsg(translateError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (otpCode.trim().length !== 6) {
      setErrorMsg(t('auth.errors.otpIncomplete'));
      return;
    }

    setSubmitting(true);
    try {
      const userId = await verifySignupOtp(pendingEmail, otpCode);
      if (userId && avatarFile) {
        await uploadInitialAvatar(userId, avatarFile);
      }
      await refreshProfile();
      setSuccessMsg(t('auth.otp.verifiedSuccess'));
      window.setTimeout(() => {
        navigate('/dashboard', { replace: true });
      }, 650);
    } catch (err) {
      setErrorMsg(translateError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || submitting) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await resendSignupOtp(pendingEmail);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setSuccessMsg(t('auth.otp.resendSuccess'));
    } catch (err) {
      setErrorMsg(translateError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendRecovery = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!EMAIL_REGEX.test(forgotEmail.trim())) {
      setErrorMsg(t('auth.errors.emailInvalid'));
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordRecovery(forgotEmail);
      setRecoverySent(true);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setSuccessMsg(t('auth.forgot.sentNotice', { email: forgotEmail.trim() }));
    } catch (err) {
      setErrorMsg(translateError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyRecoveryOtp = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (recoveryCode.trim().length !== 6) {
      setErrorMsg(t('auth.errors.otpIncomplete'));
      return;
    }

    setSubmitting(true);
    try {
      await verifyRecoveryOtp(forgotEmail, recoveryCode);
      navigate('/auth/reset-password', { replace: true });
    } catch (err) {
      setErrorMsg(translateError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'mt-1.5 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[16px] text-slate-900 outline-none transition-colors focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:focus:border-violet-400 sm:text-sm';

  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex justify-center">
        <UniPlayLogo size="md" showTagline />
      </div>

      {!isSupabaseConfigured && (
        <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-bold">{t('auth.setupWarningTitle')}</p>
              <p className="mt-1 leading-relaxed">{t('auth.setupWarningBody')}</p>
            </div>
          </div>
        </div>
      )}

      <div className="uni-card p-6 sm:p-8">
        {(view === 'login' || view === 'register') && (
          <div className="mb-6 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-navy-800">
            <button
              type="button"
              onClick={() => switchView('login')}
              className={cn(
                'rounded-lg py-2 text-xs font-bold transition-all',
                view === 'login'
                  ? 'bg-white text-purple-700 shadow-sm dark:bg-navy-900 dark:text-violet-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              )}
            >
              {t('auth.tabs.login')}
            </button>
            <button
              type="button"
              onClick={() => switchView('register')}
              className={cn(
                'rounded-lg py-2 text-xs font-bold transition-all',
                view === 'register'
                  ? 'bg-white text-purple-700 shadow-sm dark:bg-navy-900 dark:text-violet-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              )}
            >
              {t('auth.tabs.register')}
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* LOGIN VIEW */}
        {view === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {t('auth.login.title')}
              </h1>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {t('auth.login.subtitle')}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('auth.fields.email')}
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder={t('auth.fields.emailPlaceholder')}
                  className={inputClass}
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('auth.fields.password')}
                <div className="relative mt-1.5">
                  <input
                    type={showLoginPw ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder={t('auth.fields.loginPasswordPlaceholder')}
                    className={cn(inputClass, 'mt-0 pr-10')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPw((prev) => !prev)}
                    className="absolute inset-y-0 right-3 flex items-center text-slate-500 hover:text-slate-700 dark:text-slate-400"
                    aria-label="Toggle password visibility"
                  >
                    {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
              <div className="mt-2 text-right">
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(loginEmail);
                    setRecoverySent(false);
                    setRecoveryCode('');
                    switchView('forgot');
                  }}
                  className="text-xs font-semibold text-purple-600 hover:underline dark:text-violet-400"
                >
                  {t('auth.login.forgotLink')}
                </button>
              </div>
            </div>

            <button type="submit" disabled={submitting} className="uni-btn-primary w-full py-3">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? t('auth.login.signingIn') : t('auth.login.submit')}</span>
            </button>

            <p className="pt-2 text-center text-xs text-slate-600 dark:text-slate-400">
              {t('auth.login.noAccount')}{' '}
              <button
                type="button"
                onClick={() => switchView('register')}
                className="font-bold text-purple-600 hover:underline dark:text-violet-400"
              >
                {t('auth.login.createAccountLink')}
              </button>
            </p>
          </form>
        )}

        {/* REGISTER VIEW */}
        {view === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {t('auth.register.title')}
              </h1>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {t('auth.register.subtitle')}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('auth.fields.fullName')}
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t('auth.fields.fullNamePlaceholder')}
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
                    onChange={(e) => setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))}
                    placeholder={t('auth.fields.usernamePlaceholder')}
                    className={inputClass}
                  />
                </label>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {usernameStatus === 'checking' && t('auth.fields.usernameChecking')}
                  {usernameStatus === 'available' && (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {t('auth.fields.usernameAvailable')}
                    </span>
                  )}
                  {usernameStatus === 'taken' && (
                    <span className="font-semibold text-rose-600 dark:text-rose-400">
                      {t('auth.errors.usernameTaken')}
                    </span>
                  )}
                  {usernameStatus === 'idle' && t('auth.fields.usernameHint')}
                </p>
              </div>
            </div>

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t('auth.fields.email')}
              <input
                type="email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder={t('auth.fields.emailPlaceholder')}
                className={inputClass}
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('auth.fields.password')}
                <div className="relative mt-1.5">
                  <input
                    type={showRegPw ? 'text' : 'password'}
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder={t('auth.fields.passwordPlaceholder')}
                    className={cn(inputClass, 'mt-0 pr-10')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPw((prev) => !prev)}
                    className="absolute inset-y-0 right-3 flex items-center text-slate-500 dark:text-slate-400"
                    aria-label="Toggle password visibility"
                  >
                    {showRegPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('auth.fields.confirmPassword')}
                <input
                  type={showRegPw ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t('auth.fields.confirmPasswordPlaceholder')}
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
                  placeholder={t('auth.fields.universityPlaceholder')}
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
                  placeholder={t('auth.fields.departmentPlaceholder')}
                  className={inputClass}
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('auth.fields.academicYear')}
                <select
                  required
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className={inputClass}
                >
                  <option value="" disabled>
                    {t('auth.fields.academicYearPlaceholder')}
                  </option>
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
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t('auth.fields.avatarOptional')}
                </span>
                <div className="mt-1.5 flex items-center gap-3">
                  {avatarPreviewUrl ? (
                    <img
                      src={avatarPreviewUrl}
                      alt="Avatar preview"
                      className="h-10 w-10 rounded-xl object-cover ring-2 ring-purple-500/30"
                    />
                  ) : null}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="uni-btn-secondary px-3 py-2 text-xs"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>{t('auth.fields.choosePhoto')}</span>
                  </button>
                  {avatarFile && (
                    <button
                      type="button"
                      onClick={clearAvatar}
                      className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t('auth.fields.removePhoto')}</span>
                    </button>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {t('auth.fields.avatarHint')}
                </p>
              </div>
            </div>

            <button type="submit" disabled={submitting} className="uni-btn-primary w-full py-3">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? t('auth.register.submitting') : t('auth.register.submit')}</span>
            </button>

            <p className="pt-1 text-center text-xs text-slate-600 dark:text-slate-400">
              {t('auth.register.alreadyHave')}{' '}
              <button
                type="button"
                onClick={() => switchView('login')}
                className="font-bold text-purple-600 hover:underline dark:text-violet-400"
              >
                {t('auth.register.signInLink')}
              </button>
            </p>
          </form>
        )}

        {/* 6-DIGIT EMAIL OTP VIEW */}
        {view === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-5">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 to-blue-600 text-white shadow-glow">
                <MailCheck className="h-6 w-6" />
              </div>
              <h1 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">
                {t('auth.otp.title')}
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {t('auth.otp.subtitle', { email: pendingEmail })}
              </p>
            </div>

            <OtpInput
              value={otpCode}
              onChange={setOtpCode}
              disabled={submitting}
              label={t('auth.otp.codeLabel')}
            />

            <button
              type="submit"
              disabled={submitting || otpCode.length !== 6}
              className="uni-btn-primary w-full py-3"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? t('auth.otp.verifying') : t('auth.otp.verify')}</span>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-xs dark:border-navy-700">
              <button
                type="button"
                disabled={cooldown > 0 || submitting}
                onClick={handleResendOtp}
                className="inline-flex items-center gap-1.5 font-semibold text-purple-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-violet-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>
                  {cooldown > 0
                    ? t('auth.otp.resendCountdown', { seconds: cooldown })
                    : t('auth.otp.resend')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => switchView('register')}
                className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{t('auth.otp.backToAuth')}</span>
              </button>
            </div>

            <p className="rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500 dark:bg-navy-800/70 dark:text-slate-400">
              {t('auth.otp.tip')}
            </p>
          </form>
        )}

        {/* FORGOT PASSWORD VIEW */}
        {view === 'forgot' && (
          <div className="space-y-5">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 to-blue-600 text-white shadow-glow">
                <KeyRound className="h-6 w-6" />
              </div>
              <h1 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">
                {t('auth.forgot.title')}
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {t('auth.forgot.subtitle')}
              </p>
            </div>

            <form onSubmit={handleSendRecovery} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('auth.fields.email')}
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder={t('auth.fields.emailPlaceholder')}
                  className={inputClass}
                />
              </label>

              <button
                type="submit"
                disabled={submitting || (recoverySent && cooldown > 0)}
                className="uni-btn-primary w-full py-3"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {submitting
                    ? t('auth.forgot.sending')
                    : recoverySent && cooldown > 0
                      ? t('auth.otp.resendCountdown', { seconds: cooldown })
                      : t('auth.forgot.send')}
                </span>
              </button>
            </form>

            {recoverySent && (
              <form
                onSubmit={handleVerifyRecoveryOtp}
                className="space-y-4 border-t border-slate-200 pt-5 dark:border-navy-700"
              >
                <OtpInput
                  value={recoveryCode}
                  onChange={setRecoveryCode}
                  disabled={submitting}
                  label={t('auth.forgot.recoveryCodeLabel')}
                />
                <button
                  type="submit"
                  disabled={submitting || recoveryCode.length !== 6}
                  className="uni-btn-secondary w-full py-2.5"
                >
                  {t('auth.forgot.verifyRecovery')}
                </button>
              </form>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 text-center dark:border-navy-700 dark:bg-navy-800/70">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {t('auth.forgot.needHelpTitle')}
              </p>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                {t('auth.forgot.needHelpBody')}
              </p>
              <div className="mt-2.5 flex flex-wrap justify-center gap-2">
                <a
                  href="mailto:sesuba21@gmail.com"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-purple-300 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
                >
                  <Mail className="h-3 w-3 text-purple-600 dark:text-violet-400" />
                  <span>sesuba21@gmail.com</span>
                </a>
                <a
                  href="tel:+251903974728"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-emerald-300 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
                >
                  <Phone className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  <span>+251903974728</span>
                </a>
                <a
                  href="https://t.me/esubap"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-sky-300 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
                >
                  <MessageCircle className="h-3 w-3 text-[#229ED9]" />
                  <span>Telegram @esubap</span>
                </a>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 text-center dark:border-navy-700">
              <button
                type="button"
                onClick={() => switchView('login')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 hover:underline dark:text-violet-400"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{t('auth.forgot.backToLogin')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
