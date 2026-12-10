import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
      <div className="uni-card p-8">
        <p className="text-4xl font-extrabold text-purple-600 dark:text-violet-400">404</p>
        <h1 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">
          {t('pages.notFound.title')}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          {t('pages.notFound.description')}
        </p>
        <Link to="/" className="uni-btn-primary mt-6">
          <ArrowLeft className="h-4 w-4" />
          <span>{t('pages.backHome')}</span>
        </Link>
      </div>
    </div>
  );
}
