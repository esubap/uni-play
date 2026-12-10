import { Award, Calculator, Crown, Flame, Grid3X3, Heart, Lock, Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { UserAchievementItem } from '@/types';
import { cn } from '@/utils/cn';

const ICON_MAP: Record<string, typeof Award> = {
  award: Award,
  flame: Flame,
  crown: Crown,
  grid: Grid3X3,
  calculator: Calculator,
  shield: Shield,
  heart: Heart,
};

interface AchievementsGridProps {
  items: UserAchievementItem[];
}

export function AchievementsGrid({ items }: AchievementsGridProps) {
  const { t } = useTranslation();
  const earnedCount = items.filter((item) => item.earned).length;

  return (
    <section className="uni-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {t('achievements.title')}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {t('achievements.subtitle')}
          </p>
        </div>
        <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-200">
          {t('achievements.earnedCount', { earned: earnedCount, total: items.length })}
        </span>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(({ achievement, earned }) => {
          const Icon = ICON_MAP[achievement.icon] ?? Award;
          return (
            <div
              key={achievement.id}
              className={cn(
                'flex items-start gap-3 rounded-2xl border p-4 transition-all',
                earned
                  ? 'border-purple-300 bg-purple-50/70 dark:border-violet-500/40 dark:bg-violet-500/10'
                  : 'border-slate-200 bg-slate-50/70 opacity-75 dark:border-navy-700 dark:bg-navy-800/50'
              )}
            >
              <div
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                  earned
                    ? 'bg-gradient-to-br from-purple-600 to-blue-600 text-white shadow-sm'
                    : 'bg-slate-200 text-slate-500 dark:bg-navy-700 dark:text-slate-400'
                )}
              >
                {earned ? <Icon className="h-5 w-5" /> : <Lock className="h-4 w-4" />}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {t(achievement.title_key)}
                  </h3>
                  <span className="shrink-0 text-[11px] font-bold text-purple-600 dark:text-violet-300">
                    {t('achievements.pointsBadge', { points: achievement.points_reward })}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {t(achievement.description_key)}
                </p>
                <span
                  className={cn(
                    'mt-2 inline-block text-[10px] font-bold uppercase tracking-wider',
                    earned
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  )}
                >
                  {earned ? t('achievements.unlocked') : t('achievements.locked')}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
