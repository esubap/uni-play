import { useState } from 'react';
import {
  Brain,
  Calculator,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Crown,
  Dices,
  Gamepad2,
  Grid3X3,
  Hand,
  HelpCircle,
  Play,
  Sparkles,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { GameDefinition, GameSlug } from '@/types';
import { cn } from '@/utils/cn';

const GAME_ICONS: Record<GameSlug, typeof Gamepad2> = {
  'tic-tac-toe': Grid3X3,
  'rock-paper-scissors': Hand,
  'connect-four': Sparkles,
  checkers: Gamepad2,
  chess: Crown,
  'number-guessing': HelpCircle,
  'math-challenge': Calculator,
  ludo: Dices,
};

const PLAYABLE_SLUGS = new Set<GameSlug>([
  'tic-tac-toe',
  'rock-paper-scissors',
  'connect-four',
  'checkers',
  'chess',
  'number-guessing',
  'math-challenge',
  'ludo',
]);

interface GameCardProps {
  game: GameDefinition;
}

export function GameCard({ game }: GameCardProps) {
  const { t } = useTranslation();
  const [showRules, setShowRules] = useState(false);
  const Icon = GAME_ICONS[game.slug] ?? Brain;
  const isPlayable = PLAYABLE_SLUGS.has(game.slug);

  return (
    <article className="uni-card group flex flex-col justify-between p-5 hover:-translate-y-0.5 hover:border-purple-400/70 hover:shadow-glow dark:hover:border-violet-500/60">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div
            className={cn(
              'flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-sm transition-transform duration-200 group-hover:scale-105',
              game.accentGradient
            )}
          >
            <Icon className="h-6 w-6" />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {isPlayable && (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                {t('games.liveBadge')}
              </span>
            )}
            {game.isFeatured && (
              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-700 dark:bg-purple-500/20 dark:text-purple-200">
                {t('games.featuredBadge')}
              </span>
            )}
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-navy-800 dark:text-slate-300">
              {t(`games.categories.${game.category}`)}
            </span>
          </div>
        </div>

        <h3 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">
          {t(game.titleKey)}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {t(game.descriptionKey)}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5 text-purple-500 dark:text-violet-400" />
            {t(game.playersLabelKey)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-blue-500 dark:text-blue-400" />
            {game.durationLabel}
          </span>
        </div>

        {showRules && (
          <div className="mt-4 rounded-xl border border-purple-200/80 bg-purple-50/70 p-3 text-xs leading-relaxed text-slate-700 animate-fade-up dark:border-violet-500/30 dark:bg-navy-800/90 dark:text-slate-200">
            <p className="mb-1 font-bold text-purple-700 dark:text-violet-300">
              {t('games.rulesLabel')}
            </p>
            <p>{t(game.rulesKey)}</p>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] font-medium leading-snug text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
        <span className="inline-flex items-start gap-1.5">
          <Coffee className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{t('games.cardScenario')}</span>
        </span>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-navy-700/70">
        {isPlayable ? (
          <Link to={`/games/${game.slug}`} className="uni-btn-primary px-3.5 py-1.5 text-xs">
            <Play className="h-3.5 w-3.5" />
            <span>{t('games.playNow')}</span>
          </Link>
        ) : (
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {t('games.stageReady', { stage: game.stageNumber })}
          </span>
        )}

        <button
          type="button"
          onClick={() => setShowRules((prev) => !prev)}
          aria-expanded={showRules}
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-purple-700 transition-colors hover:bg-purple-50 dark:text-violet-300 dark:hover:bg-navy-800"
        >
          <span>{showRules ? t('games.hideRules') : t('games.previewRules')}</span>
          {showRules ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>
    </article>
  );
}
