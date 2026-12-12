import { useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { useAuth } from '@/hooks/useAuth';
import { AuthServiceError, updatePassword } from '@/services/authService';
import { cn } from '@/utils/cn';

const PASSWORD_REGEX = /^.{8,}$/;

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session, clearRecoveryMode } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!PASSWORD_REGEX.test(newPassword)) {
      setErrorMsg(t('auth.errors.passwordWeak'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg(t('auth.errors.passwordsMismatch'));
      return;
    }

    setSubmitting(true);
    try {
      await updatePassword(newPassword);
      clearRecoveryMode();
      setDone(true);
      window.setTimeout(() => {
        navigate('/dashboard', { replace: true });
      }, 1000);
    } catch (err) {
      const code = err instanceof AuthServiceError ? err.code : 'unknown';
      const translated = t(`auth.errors.${code}`, { defaultValue: t('auth.errors.unknown') });
      if (code === 'unknown' && err instanceof Error && err.message) {
        setErrorMsg(`${translated} (${err.message})`);
      } else {
        setErrorMsg(translated);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-500/20 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:focus:border-violet-400';

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-14 sm:px-6">
      <BackButton fallbackTo="/auth" />
      <div className="uni-card p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 to-blue-600 text-white shadow-glow">
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">
            {t('auth.reset.title')}
          </h1>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
            {t('auth.reset.subtitle')}
          </p>
        </div>

        {!session ? (
          <div className="mt-6 space-y-4 text-center">
            <p className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              {t('auth.reset.noSession')}
            </p>
            <Link to="/auth" className="uni-btn-primary w-full justify-center">
              {t('auth.forgot.backToLogin')}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {errorMsg && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            {done && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{t('auth.reset.success')}</span>
              </div>
            )}

            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t('auth.reset.newPassword')}
              <div className="relative mt-1.5">
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('auth.fields.passwordPlaceholder')}
                  className={cn(inputClass, 'mt-0 pr-10')}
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
              {t('auth.reset.confirmNewPassword')}
              <input
                type={showPw ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('auth.fields.confirmPasswordPlaceholder')}
                className={inputClass}
              />
            </label>

            <button type="submit" disabled={submitting || done} className="uni-btn-primary w-full py-3">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? t('auth.reset.saving') : t('auth.reset.submit')}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
