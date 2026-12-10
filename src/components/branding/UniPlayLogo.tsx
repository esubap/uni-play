import { cn } from '@/utils/cn';

interface UniPlayLogoProps {
  className?: string;
  showTagline?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Custom Uni Play brand mark combining a game controller and social connection nodes.
 */
export function UniPlayLogo({
  className,
  showTagline = false,
  size = 'md',
}: UniPlayLogoProps) {
  const iconSize = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  const titleSize = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className={cn('inline-flex items-center gap-2.5', className)}>
      <div
        className={cn(
          'relative flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 via-violet-600 to-blue-600 p-1.5 text-white shadow-glow',
          iconSize
        )}
      >
        <svg
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full"
          aria-hidden="true"
        >
          {/* Social connection nodes and link arcs above controller */}
          <circle cx="10" cy="7.5" r="2.2" fill="currentColor" fillOpacity="0.95" />
          <circle cx="18" cy="5.5" r="2.5" fill="currentColor" />
          <circle cx="26" cy="7.5" r="2.2" fill="currentColor" fillOpacity="0.95" />
          <path
            d="M12 7.2L15.6 5.9M20.4 5.9L24 7.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeOpacity="0.85"
          />
          {/* Game controller silhouette */}
          <path
            d="M9.5 14.5C7.2 14.5 5.4 16.3 5 18.7L4.2 24.4C3.9 26.6 5.6 28.5 7.7 28.5C9.1 28.5 10.4 27.6 11 26.3L12.1 24H23.9L25 26.3C25.6 27.6 26.9 28.5 28.3 28.5C30.4 28.5 32.1 26.6 31.8 24.4L31 18.7C30.6 16.3 28.8 14.5 26.5 14.5H9.5Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* D-pad */}
          <path
            d="M10.5 18V22M8.5 20H12.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          {/* Action buttons */}
          <circle cx="24" cy="18.6" r="1.15" fill="currentColor" />
          <circle cx="26.5" cy="21" r="1.15" fill="currentColor" />
          <circle cx="21.5" cy="21" r="1.15" fill="currentColor" />
        </svg>
      </div>

      <div className="flex flex-col leading-none">
        <span
          className={cn(
            'font-extrabold tracking-tight bg-gradient-to-r from-purple-600 via-violet-600 to-blue-600 bg-clip-text text-transparent dark:from-purple-300 dark:via-violet-300 dark:to-blue-300',
            titleSize
          )}
        >
          Uni Play
        </span>
        {showTagline && (
          <span className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Play. Connect. Compete. Enjoy.
          </span>
        )}
      </div>
    </div>
  );
}
