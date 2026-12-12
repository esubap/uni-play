import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn } from '@/utils/cn';

interface BackButtonProps {
  fallbackTo?: string;
  label?: string;
  className?: string;
  onClick?: () => void;
}

export function BackButton({
  fallbackTo = '/',
  label,
  className,
  onClick,
}: BackButtonProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const handleBack = () => {
    if (onClick) {
      onClick();
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallbackTo);
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700',
        className
      )}
    >
      <ArrowLeft className="h-3.5 w-3.5" />
      <span>{label ?? t('common.back')}</span>
    </button>
  );
}
