import { ShieldCheck } from 'lucide-react';
import type { UserRole } from '@/types';
import { cn } from '@/utils/cn';

interface RoleBadgeProps {
  role?: UserRole | null;
  className?: string;
}

export function RoleBadge({ role, className }: RoleBadgeProps) {
  if (!role || role === 'user') return null;

  const isAdmin = role === 'admin' || role === 'super_admin';

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider',
        isAdmin
          ? 'bg-gradient-to-r from-purple-600 to-amber-500 text-white shadow-sm'
          : 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
        className
      )}
    >
      <ShieldCheck className="h-3 w-3" />
      <span>{isAdmin ? 'ADMIN' : 'MOD'}</span>
    </span>
  );
}
