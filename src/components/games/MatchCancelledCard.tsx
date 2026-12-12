import { ArrowLeft, Ban, Gamepad2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

interface MatchCancelledCardProps {
  onBackToLobby: () => void;
}

export function MatchCancelledCard({ onBackToLobby }: MatchCancelledCardProps) {
  const { t } = useTranslation();

  return (
    <div className="uni-card mx-auto max-w-lg space-y-5 p-6 text-center sm:p-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-300">
        <Ban className="h-6 w-6" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
          {t('lobby.matchCancelledTitle')}
        </h2>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {t('lobby.matchCancelledBody')}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={onBackToLobby} className="uni-btn-primary text-xs">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t('lobby.backToLobby')}</span>
        </button>
        <Link to="/games" className="uni-btn-secondary text-xs">
          <Gamepad2 className="h-3.5 w-3.5" />
          <span>{t('matchResult.returnToCenter')}</span>
        </Link>
      </div>
    </div>
  );
}
