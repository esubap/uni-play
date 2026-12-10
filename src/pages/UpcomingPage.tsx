import { ArrowLeft, Layers } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

interface UpcomingPageProps {
  titleKey: string;
  descriptionKey: string;
  stage: string;
}

export function UpcomingPage({ titleKey, descriptionKey, stage }: UpcomingPageProps) {
  const { t } = useTranslation();

  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="uni-card p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 via-violet-600 to-blue-600 text-white shadow-glow">
          <Layers className="h-7 w-7" />
        </div>

        <span className="mt-5 inline-block rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
          {t('pages.comingSoonBadge', { stage })}
        </span>

        <h1 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
          {t(titleKey)}
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {t(descriptionKey)}
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link to="/" className="uni-btn-primary">
            <ArrowLeft className="h-4 w-4" />
            <span>{t('pages.backHome')}</span>
          </Link>
          <Link to="/games" className="uni-btn-secondary">
            {t('nav.games')}
          </Link>
        </div>
      </div>
    </div>
  );
}
