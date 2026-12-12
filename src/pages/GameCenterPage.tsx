import { useMemo, useState } from 'react';
import { Coffee, CupSoda, Gamepad2, Utensils } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { GameCard } from '@/components/games/GameCard';
import { GAME_CATALOG } from '@/games/catalog';
import type { GameDefinition } from '@/types';
import { cn } from '@/utils/cn';

type CategoryFilter = 'all' | GameDefinition['category'];

export function GameCenterPage() {
  const { t } = useTranslation();
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');

  const filters: Array<{ key: CategoryFilter; label: string }> = [
    { key: 'all', label: t('games.filterAll') },
    { key: 'quick', label: t('games.filterQuick') },
    { key: 'strategy', label: t('games.filterStrategy') },
    { key: 'brain', label: t('games.filterBrain') },
  ];

  const filteredGames = useMemo(() => {
    if (selectedCategory === 'all') {
      return GAME_CATALOG;
    }
    return GAME_CATALOG.filter((game) => game.category === selectedCategory);
  }, [selectedCategory]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-6 border-b border-slate-200 pb-8 dark:border-navy-700 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <BackButton fallbackTo="/" />
          <div className="inline-flex items-center gap-2 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
            <Gamepad2 className="h-3.5 w-3.5" />
            <span>{t('hero.statGames')}</span>
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">
            {t('games.sectionTitle')}
          </h1>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            {t('games.sectionSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label={t('games.sectionTitle')}>
          {filters.map((filter) => {
            const isActive = selectedCategory === filter.key;
            return (
              <button
                key={filter.key}
                type="button"
                onClick={() => setSelectedCategory(filter.key)}
                className={cn(
                  'rounded-xl px-4 py-2 text-xs font-semibold transition-all',
                  isActive
                    ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                    : 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700'
                )}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-amber-300/60 bg-gradient-to-r from-amber-50/90 via-purple-50/70 to-blue-50/70 p-4 dark:border-amber-500/30 dark:from-amber-500/10 dark:via-violet-500/10 dark:to-blue-500/10">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              <Coffee className="h-3.5 w-3.5" />
              <span>{t('games.hangoutBannerTitle')}</span>
            </p>
            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {t('games.hangoutBannerBody')}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-amber-700 dark:bg-navy-800 dark:text-amber-300">
              <Coffee className="h-3 w-3" /> {t('treats.coffee')}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-emerald-700 dark:bg-navy-800 dark:text-emerald-300">
              <CupSoda className="h-3 w-3" /> {t('treats.tea')}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-purple-700 dark:bg-navy-800 dark:text-violet-300">
              <Utensils className="h-3 w-3" /> {t('social.invites.categories.snacks')}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filteredGames.map((game) => (
          <GameCard key={game.slug} game={game} />
        ))}
      </div>
    </div>
  );
}
