import { AlertOctagon, Bookmark, Bug, CheckSquare, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ItemType, Priority } from '@/shared/contracts';

const priorityBars = {
  low: { count: 1, color: 'text-[var(--ws-slate-dot)]' },
  normal: { count: 2, color: 'text-[var(--ws-slate-fg)]' },
  high: { count: 3, color: 'text-[var(--ws-orange-dot)]' },
} satisfies Record<Exclude<Priority, 'urgent'>, { count: number; color: string }>;

export function PriorityIcon({ priority, className }: { priority: Priority; className?: string }) {
  if (priority === 'urgent') {
    return (
      <AlertOctagon
        size={14}
        strokeWidth={2}
        aria-hidden="true"
        data-priority-icon="urgent"
        className={cn('shrink-0 text-[var(--ws-rose-dot)]', className)}
      />
    );
  }

  const { count, color } = priorityBars[priority];
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="currentColor"
      aria-hidden="true"
      data-priority-icon={priority}
      className={cn('shrink-0', color, className)}
    >
      <rect x="2" y="8" width="2" height="4" rx="1" />
      <rect x="6" y="5" width="2" height="7" rx="1" className={count < 2 ? 'text-border' : undefined} />
      <rect x="10" y="2" width="2" height="10" rx="1" className={count < 3 ? 'text-border' : undefined} />
    </svg>
  );
}

const itemTypes = {
  task: { Icon: CheckSquare, color: 'text-[var(--ws-slate-fg)]' },
  requirement: { Icon: Bookmark, color: 'text-[var(--ws-violet-fg)]' },
  defect: { Icon: Bug, color: 'text-[var(--ws-rose-fg)]' },
} satisfies Record<ItemType, { Icon: LucideIcon; color: string }>;

export function ItemTypeIcon({ type, className }: { type: ItemType; className?: string }) {
  const { Icon, color } = itemTypes[type];
  return (
    <Icon
      size={14}
      strokeWidth={2}
      aria-hidden="true"
      data-item-type-icon={type}
      className={cn('shrink-0', color, className)}
    />
  );
}
