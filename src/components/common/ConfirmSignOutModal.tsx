import { LogOut, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ConfirmSignOutModalProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmSignOutModal({
  open,
  onCancel,
  onConfirm,
}: ConfirmSignOutModalProps) {
  const { t } = useTranslation();

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-navy-700 dark:bg-navy-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <LogOut className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {t('auth.confirmLogoutTitle')}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {t('auth.confirmLogoutBody')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('nav.closeMenu')}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="uni-btn-secondary flex-1 justify-center py-2 text-xs font-bold"
          >
            {t('auth.no')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-rose-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t('auth.yes')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
