'use client';

import { ItemTypeIcon, PriorityIcon } from '@/ui/workspace/item-icons';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { useMemo, type MouseEvent } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Id } from '@/shared/contracts';
import type { MyTaskItem, MyTasksCategory, MyTasksResult } from '@/server/work-items/my-tasks';
import { dueBucket, type DueBucket } from '@/shared/my-task-dates';
import { allowedStatusOptions } from '@/shared/workflow-helpers';
import type { Status } from '@/shared/work-item-types';
import type { MessageKey } from '@/shared/i18n';
import { statusLabel } from '@/shared/i18n/status';
import { useLocale } from '@/ui/i18n/locale-context';
import { getPriorityLabelsT, getTypeLabelsT } from '@/ui/table/config';
import { BlockedBadge } from '@/ui/workspace/blocked-badge';
import { StatusSelect } from '@/ui/workspace/status-select';
import { appCard, appCardHeader, appCardMeta, appCardTitle, wsBtn, wsProjectCode } from '@/ui/workspace/styles';
import {
  cancelItemDetailPrefetch,
  prefetchItemDetailNow,
  scheduleItemDetailPrefetch,
} from '@/ui/item-detail/detail-prefetch';

export type MyTasksDisplayOrder = 'agenda' | 'project' | 'dueDate';

const AGENDA_BUCKETS: readonly { key: DueBucket; labelKey: MessageKey; titleClass: string }[] = [
  { key: 'overdue', labelKey: 'mt.bucket.overdue', titleClass: 'text-destructive' },
  { key: 'today', labelKey: 'mt.bucket.today', titleClass: 'text-primary' },
  { key: 'soon', labelKey: 'mt.bucket.soon', titleClass: 'text-foreground' },
  { key: 'later', labelKey: 'mt.bucket.later', titleClass: 'text-foreground' },
  { key: 'none', labelKey: 'mt.bucket.none', titleClass: 'text-muted-foreground' },
];

type Props = {
  result: MyTasksResult;
  order: MyTasksDisplayOrder;
  category: MyTasksCategory;
  today: string;
  dueSoonLimit: string;
  activeItemId: Id | null;
  pendingIds: Record<Id, boolean>;
  hasActiveFilters: boolean;
  onOpenDrawer: (row: MyTaskItem) => void;
  onStatusChange: (row: MyTaskItem, nextStatusId: Id) => void;
  onResetFilters: () => void;
  onGuardedNavigate: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
};

/** Renders the /my-tasks task list in agenda-bucket, project-group, due-date, completed, or empty state. */
export function MyTasksList({
  result,
  order,
  category,
  today,
  dueSoonLimit,
  activeItemId,
  pendingIds,
  hasActiveFilters,
  onOpenDrawer,
  onStatusChange,
  onResetFilters,
  onGuardedNavigate,
}: Props) {
  const { t } = useLocale();
  const projectGroups = useMemo(() => {
    const map = new Map<Id, { projectId: Id; projectCode: string; projectName: string; items: MyTaskItem[] }>();
    for (const item of result.items) {
      let group = map.get(item.projectId);
      if (!group) {
        group = {
          projectId: item.projectId,
          projectCode: item.projectCode,
          projectName: item.projectName,
          items: [],
        };
        map.set(item.projectId, group);
      }
      group.items.push(item);
    }
    return [...map.values()];
  }, [result.items]);

  const agendaGroups = useMemo(() => {
    const grouped: Record<DueBucket, MyTaskItem[]> = {
      overdue: [],
      today: [],
      soon: [],
      later: [],
      none: [],
    };
    for (const item of result.items) {
      grouped[dueBucket(item.dueDate, today)].push(item);
    }
    return AGENDA_BUCKETS.map((bucket) => ({
      ...bucket,
      items: grouped[bucket.key],
    })).filter((bucket) => bucket.items.length > 0);
  }, [result.items, today]);

  const renderRow = (row: MyTaskItem, showProjectBadge: boolean) => {
    const projectStatuses = result.statusesByProject[row.projectId] ?? [];
    const projectWorkflow = result.workflowsByProject[row.projectId];
    const allowed = allowedStatusOptions(projectStatuses, projectWorkflow, row.type, row.statusId);
    const hasCurrent = allowed.some((s) => s.id === row.statusId);
    const currentFromProject = projectStatuses.find((s) => s.id === row.statusId);
    const options: Status[] = hasCurrent
      ? allowed
      : [
          currentFromProject ?? {
            id: row.statusId,
            name: statusLabel(row.statusName, t),
            category: row.statusCategory,
            color: null,
            position: 0,
            isDefault: false,
            enabled: false,
            applicableTypes: [row.type],
          },
          ...allowed,
        ];

    const isOpen = row.statusCategory !== 'completed';
    const completedTargets = isOpen ? allowed.filter((s) => s.category === 'completed') : [];
    const isOverdue = isOpen && Boolean(row.dueDate && row.dueDate < today);
    const isDueSoon = isOpen && !isOverdue && Boolean(row.dueDate && row.dueDate <= dueSoonLimit);
    const dueClass = isOverdue
      ? 'text-[12px] font-semibold whitespace-nowrap text-destructive tabular-nums'
      : isDueSoon
        ? 'text-[12px] font-semibold whitespace-nowrap text-warning tabular-nums'
        : 'text-[12px] whitespace-nowrap text-[var(--ws-text-secondary)] tabular-nums';
    const projectHref = `/projects/${row.projectId}`;
    const quickCompleteBtnClass =
      'inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--ws-radius-sm)] border border-[var(--ws-border)] bg-card text-muted-foreground transition-colors hover:border-[var(--ws-emerald-border)] hover:bg-[var(--ws-emerald-bg)] hover:text-[var(--ws-emerald-fg)] disabled:opacity-50';

    return (
      <li
        key={row.id}
        className="mt-row flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border px-1 py-[11px] last:border-b-0 hover:bg-[var(--ws-surface-subtle)] data-[detail-open=true]:bg-accent @max-[760px]:flex-col @max-[760px]:items-stretch @max-[760px]:gap-2"
        data-detail-open={activeItemId === row.id ? 'true' : undefined}
      >
        <div className="flex min-w-0 max-w-full flex-[1_1_24rem] items-center gap-2 @max-[760px]:flex-none @max-[760px]:flex-wrap">
          {showProjectBadge && (
            <Link
              href={projectHref}
              data-detail-guarded="true"
              onClick={(event) => onGuardedNavigate(event, projectHref)}
              className={wsProjectCode}
              title={row.projectName}
            >
              {row.projectCode}
            </Link>
          )}
          <span className="shrink-0 text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
            {row.projectCode}-{row.number}
          </span>
          <span
            className="inline-flex shrink-0 items-center gap-1 text-[12px] whitespace-nowrap text-[var(--ws-text-secondary)] data-[item-type=defect]:font-semibold data-[item-type=defect]:text-destructive data-[item-type=requirement]:text-[var(--ws-violet-fg)]"
            data-item-type={row.type}
          >
            <ItemTypeIcon type={row.type} />
            {getTypeLabelsT(t)[row.type]}
          </span>
          <button
            type="button"
            className="m-0 min-w-0 cursor-pointer border-0 bg-transparent p-0 text-left font-[inherit] text-[14px] font-medium text-foreground [overflow-wrap:anywhere] hover:text-primary hover:underline"
            data-detail-trigger={row.id}
            onMouseEnter={() => scheduleItemDetailPrefetch(row.projectId, row.id)}
            onMouseLeave={() => cancelItemDetailPrefetch(row.projectId, row.id)}
            onPointerDown={() => prefetchItemDetailNow(row.projectId, row.id)}
            onClick={() => onOpenDrawer(row)}
          >
            {row.title}
          </button>
          <BlockedBadge count={row.blockedByCount} compact />
        </div>
        <div className="mt-row-meta ml-auto flex max-w-full flex-[0_1_auto] flex-wrap items-center gap-2 @max-[760px]:ml-0 @max-[760px]:justify-start">
          <span className="max-w-[12rem] truncate text-[12px] whitespace-nowrap text-muted-foreground @max-[760px]:max-w-full">
            {row.scope.kind === 'backlog' ? t('mt.backlog') : (row.iterationName ?? t('mt.iteration'))}
          </span>
          <span
            className="inline-flex shrink-0 items-center gap-1 text-[12px] whitespace-nowrap text-[var(--ws-text-secondary)] data-[priority=high]:text-[var(--ws-orange-fg)] data-[priority=low]:text-muted-foreground data-[priority=normal]:text-[var(--ws-slate-fg)] data-[priority=urgent]:font-semibold data-[priority=urgent]:text-destructive"
            data-priority={row.priority}
          >
            <PriorityIcon priority={row.priority} />
            {getPriorityLabelsT(t)[row.priority]}
          </span>
          {row.dueDate && (
            <span className={dueClass}>
              {isOverdue ? t('mt.list.overdueDate', { date: row.dueDate }) : row.dueDate}
            </span>
          )}
          <StatusSelect
            compact
            statuses={options}
            value={row.statusId}
            ariaLabel={t('mt.list.changeStatus', { ref: `${row.projectCode}-${row.number}` })}
            disabled={Boolean(pendingIds[row.id])}
            className="ml-auto max-w-[10rem]"
            onValueChange={(nextStatusId) => onStatusChange(row, nextStatusId)}
          />
          {completedTargets.length === 1 && (
            <button
              type="button"
              className={quickCompleteBtnClass}
              aria-label={t('mt.list.quickComplete', { ref: `${row.projectCode}-${row.number}` })}
              title={t('mt.list.markAs', { name: statusLabel(completedTargets[0].name, t) })}
              disabled={Boolean(pendingIds[row.id])}
              onClick={() => onStatusChange(row, completedTargets[0].id)}
            >
              <Check size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
          {completedTargets.length >= 2 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                type="button"
                className={quickCompleteBtnClass}
                aria-label={t('mt.list.quickComplete', { ref: `${row.projectCode}-${row.number}` })}
                title={t('mt.list.pickCompleted')}
                disabled={Boolean(pendingIds[row.id])}
              >
                <Check size={14} strokeWidth={2} aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>{t('mt.list.pickCompleted')}</DropdownMenuLabel>
                  {completedTargets.map((target) => (
                    <DropdownMenuItem key={target.id} onClick={() => onStatusChange(row, target.id)}>
                      {statusLabel(target.name, t)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </li>
    );
  };

  if (result.items.length === 0) {
    return (
      <div className={`${appCard} mt-empty flex flex-col items-center gap-3 px-5 py-10 text-center`}>
        <p className="m-0 text-sm text-[var(--ws-text-secondary)]">
          {hasActiveFilters ? t('mt.list.emptyFiltered') : t('mt.list.empty')}
        </p>
        {hasActiveFilters ? (
          <button type="button" className={wsBtn()} onClick={onResetFilters}>
            {t('mt.list.resetFilters')}
          </button>
        ) : (
          <Link
            href="/projects"
            data-detail-guarded="true"
            onClick={(event) => onGuardedNavigate(event, '/projects')}
            className={wsBtn()}
          >
            {t('mt.list.toProjects')}
          </Link>
        )}
      </div>
    );
  }

  if (order === 'project') {
    return (
      <div className="flex flex-col gap-3.5">
        {projectGroups.map((group) => {
          const groupHref = `/projects/${group.projectId}`;
          return (
            <section key={group.projectId} className={appCard}>
              <header className={appCardHeader}>
                <div className="inline-flex min-w-0 items-center gap-2">
                  <span className={wsProjectCode}>{group.projectCode}</span>
                  <Link
                    href={groupHref}
                    data-detail-guarded="true"
                    onClick={(event) => onGuardedNavigate(event, groupHref)}
                    className="text-sm font-semibold text-foreground no-underline [overflow-wrap:anywhere] hover:text-primary hover:underline"
                  >
                    {group.projectName}
                  </Link>
                </div>
                <span className={appCardMeta}>{t('mt.list.count', { count: group.items.length })}</span>
              </header>
              <ul className="m-0 list-none p-0">{group.items.map((row) => renderRow(row, false))}</ul>
            </section>
          );
        })}
      </div>
    );
  }

  if (order === 'dueDate') {
    return (
      <section className={appCard}>
        <header className={appCardHeader}>
          <h2 className={appCardTitle}>{t('mt.list.sortedByDue')}</h2>
          <span className={appCardMeta}>{t('mt.list.count', { count: result.items.length })}</span>
        </header>
        <ul className="m-0 list-none p-0">{result.items.map((row) => renderRow(row, true))}</ul>
      </section>
    );
  }

  if (category === 'completed') {
    return (
      <section className={appCard}>
        <header className={appCardHeader}>
          <h2 className={appCardTitle}>{t('mt.list.completed')}</h2>
          <span className={appCardMeta}>{t('mt.list.count', { count: result.items.length })}</span>
        </header>
        <ul className="m-0 list-none p-0">{result.items.map((row) => renderRow(row, true))}</ul>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      {agendaGroups.map((bucket) => (
        <section key={bucket.key} className={appCard} data-agenda-bucket={bucket.key}>
          <header className={appCardHeader}>
            <h2 className={`m-0 text-[15px] leading-snug font-semibold ${bucket.titleClass}`}>{t(bucket.labelKey)}</h2>
            <span className={appCardMeta}>{t('mt.list.count', { count: bucket.items.length })}</span>
          </header>
          <ul className="m-0 list-none p-0">{bucket.items.map((row) => renderRow(row, true))}</ul>
        </section>
      ))}
    </div>
  );
}
