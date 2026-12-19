'use client';

import { ArrowRight, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import type { TeamWorkloadResult, WorkloadDrilldownItem } from '@/server/reporting/workload';
import { formatDaysValue } from '@/ui/charts/chart-options';
import { formatItemDateRange } from '@/ui/date/date-utils';
import { statusLabel } from '@/shared/i18n/status';
import { useLocale } from '@/ui/i18n/locale-context';
import { resolveStatusColor } from '@/ui/workspace/status-colors';
import {
  cancelItemDetailPrefetch,
  prefetchItemDetailNow,
  scheduleItemDetailPrefetch,
} from '@/ui/item-detail/detail-prefetch';
import { cn } from '@/lib/utils';
import { appCard, wsProjectCode, wsStatusPill } from '@/ui/workspace/styles';
import { ITEM_TYPE_KEYS, type WorkloadNavigate, type WorkloadQueryState } from './workload-dashboard-shared';
import { wlEmptyBlock, wlLinkBtn, wlLoadBadge, wlLoadBadgeTone } from './styles';

type Props = {
  workload: TeamWorkloadResult;
  queryState: WorkloadQueryState;
  effectiveMemberKey: string | null;
  drilldownItems: WorkloadDrilldownItem[];
  periodLabel: string;
  navigate: WorkloadNavigate;
  onOpenItem: (item: WorkloadDrilldownItem) => void;
};

export function WorkloadDrilldownPanel({
  workload,
  queryState,
  effectiveMemberKey,
  drilldownItems,
  periodLabel,
  navigate,
  onOpenItem,
}: Props) {
  const { t } = useLocale();

  const selectedMemberRow = useMemo(() => {
    if (!effectiveMemberKey) return null;
    return workload.members.find((m) => (m.assigneeId ?? 'unassigned') === effectiveMemberKey) ?? null;
  }, [effectiveMemberKey, workload.members]);

  const selectedWeekBucket = useMemo(() => {
    if (queryState.weekIdx === null || workload.period !== 'month') return null;
    return workload.weekColumns.find((w) => w.index === queryState.weekIdx) ?? null;
  }, [queryState.weekIdx, workload.period, workload.weekColumns]);

  const selectedWeekCell = useMemo(() => {
    if (!selectedMemberRow || queryState.weekIdx === null || workload.period !== 'month') return null;
    return selectedMemberRow.weeks.find((w) => w.weekIndex === queryState.weekIdx) ?? null;
  }, [queryState.weekIdx, selectedMemberRow, workload.period]);

  const drilldownLoadMetrics = selectedWeekCell ?? selectedMemberRow;

  const selectedProjectRef = useMemo(() => {
    if (!queryState.projectId) return null;
    return workload.visibleProjects.find((p) => p.id === queryState.projectId) ?? null;
  }, [queryState.projectId, workload.visibleProjects]);

  const hasExplicitDrilldown = Boolean(
    queryState.alert || queryState.member || queryState.weekIdx !== null || queryState.projectId,
  );

  // Drilldown header text
  let drilldownTitle = t('wl.dash.drill.title.default', { period: periodLabel });
  let drilldownSubtitle = t('wl.dash.drill.sub.default');
  if (queryState.alert === 'unscheduled') {
    drilldownTitle = t('wl.dash.drill.title.unscheduled', { n: drilldownItems.length });
    drilldownSubtitle = t('wl.dash.drill.sub.unscheduled');
  } else if (queryState.alert === 'unestimated') {
    drilldownTitle = t('wl.dash.drill.title.unestimated', { n: drilldownItems.length });
    drilldownSubtitle = t('wl.dash.drill.sub.unestimated');
  } else if (selectedMemberRow) {
    drilldownTitle = t('wl.dash.drill.title.member', {
      name: selectedMemberRow.assigneeId === null ? t('wl.dash.item.unassigned') : selectedMemberRow.displayName,
      period: selectedWeekBucket ? `${workload.month} ${selectedWeekBucket.label}` : periodLabel,
    });
    const distinctProjects = new Set(drilldownItems.map((i) => i.projectId)).size;
    drilldownSubtitle = t('wl.dash.drill.sub.member', { n: distinctProjects });
  } else if (selectedProjectRef) {
    drilldownTitle = t('wl.dash.drill.title.project', {
      project: `${selectedProjectRef.code} ${selectedProjectRef.name}`,
      period: periodLabel,
    });
    drilldownSubtitle = t('wl.dash.drill.sub.project', { n: drilldownItems.length });
  }

  return (
    <aside
      className={cn(appCard, 'wl-drilldown-panel sticky top-[72px] flex max-h-[calc(100dvh-88px)] flex-col')}
      aria-label={t('wl.dash.drill.aria')}
    >
      <header className="flex flex-col gap-2 border-b border-border bg-[var(--ws-surface-subtle)] px-[18px] pt-4 pb-3">
        <div className="flex items-start justify-between gap-2">
          <h2 className="wl-drilldown-title m-0 text-[16px] leading-[1.35] font-bold text-foreground [overflow-wrap:anywhere]">
            {drilldownTitle}
          </h2>
          {hasExplicitDrilldown && (
            <button
              type="button"
              className={wlLinkBtn}
              onClick={() => navigate({ member: null, weekIdx: null, projectId: null, alert: null })}
            >
              {t('wl.dash.drill.reset')}
            </button>
          )}
        </div>

        {selectedMemberRow && drilldownLoadMetrics && !queryState.alert && (
          <div className="flex flex-wrap items-center gap-1.5">
            {drilldownLoadMetrics.capacityDays !== null ? (
              <span
                className={cn(
                  wlLoadBadge,
                  drilldownLoadMetrics.status === 'overloaded'
                    ? wlLoadBadgeTone.overloaded
                    : drilldownLoadMetrics.status === 'healthy'
                      ? wlLoadBadgeTone.healthy
                      : wlLoadBadgeTone.available,
                )}
              >
                {t('wl.dash.badge.load', {
                  week: selectedWeekCell ? `${selectedWeekCell.label} ` : '',
                  assigned: formatDaysValue(drilldownLoadMetrics.assignedDays),
                  cap: formatDaysValue(drilldownLoadMetrics.capacityDays),
                  rate:
                    drilldownLoadMetrics.loadRate !== null
                      ? `${Math.round(drilldownLoadMetrics.loadRate * 100)}%`
                      : t('wl.dash.badge.over'),
                })}
                {drilldownLoadMetrics.status === 'overloaded' && drilldownLoadMetrics.loadRate !== null
                  ? t('wl.dash.badge.overSuffix')
                  : ''}
              </span>
            ) : (
              <span className={cn(wlLoadBadge, wlLoadBadgeTone.neutral)}>
                {selectedWeekCell
                  ? t('wl.dash.badge.scheduledWeek', {
                      label: selectedWeekCell.label,
                      days: formatDaysValue(drilldownLoadMetrics.assignedDays),
                    })
                  : t('wl.dash.badge.scheduledPeriod', { days: formatDaysValue(drilldownLoadMetrics.assignedDays) })}
              </span>
            )}
            {selectedMemberRow.hasPersonalOverride && selectedMemberRow.capacityNote && (
              <span className="rounded-[4px] border border-border bg-card px-1.5 py-0.5 text-[12px] text-[var(--ws-text-secondary)]">
                {t('wl.dash.badge.note', { note: selectedMemberRow.capacityNote })}
              </span>
            )}
            {selectedProjectRef && (
              <button
                type="button"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--ws-status-started-border)] bg-accent px-2 py-0.5 text-[12px] font-semibold text-primary"
                onClick={() => navigate({ projectId: null })}
              >
                {t('wl.dash.badge.project', { code: selectedProjectRef.code })}
                <X size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <p className="m-0 text-[12px] text-muted-foreground">{drilldownSubtitle}</p>
      </header>

      <div className="flex-1 overflow-y-auto">
        {drilldownItems.length === 0 ? (
          <div className={wlEmptyBlock}>{t('wl.dash.item.empty')}</div>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {drilldownItems.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 border-b border-border bg-card p-3 hover:bg-[var(--ws-surface-subtle)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-1.5">
                    <span className={wsProjectCode}>{item.projectCode}</span>
                    <button
                      type="button"
                      className="wl-task-title-btn cursor-pointer border-0 bg-transparent p-0 text-left font-[inherit] text-[13px] leading-[1.4] font-semibold text-foreground [overflow-wrap:anywhere] hover:text-primary hover:underline"
                      onMouseEnter={() => scheduleItemDetailPrefetch(item.projectId, item.id)}
                      onMouseLeave={() => cancelItemDetailPrefetch(item.projectId, item.id)}
                      onPointerDown={() => prefetchItemDetailNow(item.projectId, item.id)}
                      onClick={() => onOpenItem(item)}
                    >
                      {item.projectCode}-{item.number} · {item.title}
                    </button>
                  </div>
                  <span
                    className={cn(
                      wsStatusPill,
                      'shrink-0 border-border px-[7px] py-0.5 text-[11px] leading-[1.4] font-semibold',
                    )}
                    data-category={item.statusCategory}
                    data-status-color={resolveStatusColor(item.statusColor, item.statusCategory)}
                  >
                    {statusLabel(item.statusName, t)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 text-[12px] text-[var(--ws-text-secondary)]">
                  <span className="tabular-nums">
                    {formatItemDateRange(item.startDate, item.dueDate, t) ?? t('wl.dash.item.unscheduledDate')}
                  </span>
                  {(!selectedMemberRow || queryState.alert) && (
                    <span className="text-muted-foreground">{item.assigneeName ?? t('wl.dash.item.unassigned')}</span>
                  )}
                  {item.suppressedByChildren ? (
                    <span className="rounded-[4px] border border-border bg-muted px-[7px] py-0.5 text-[11px] text-muted-foreground">
                      {t('wl.dash.item.suppressed', { n: item.childCount })}
                    </span>
                  ) : item.totalEstimateDays === null ? (
                    <span className="rounded-[4px] border border-warning-border bg-warning-surface px-[7px] py-0.5 text-[11px] font-semibold text-warning tabular-nums">
                      {t('wl.dash.item.noEstimate')}
                    </span>
                  ) : (
                    <span className="rounded-[4px] border border-border bg-[var(--ws-surface-subtle)] px-[7px] py-0.5 text-[11px] font-semibold text-foreground tabular-nums">
                      {t('wl.dash.item.days', {
                        total: formatDaysValue(item.totalEstimateDays),
                        period: formatDaysValue(item.periodDays),
                      })}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-[11px] text-muted-foreground">{t(ITEM_TYPE_KEYS[item.type])}</span>
                  <Link
                    href={`/projects/${item.projectId}`}
                    className="inline-flex items-center gap-1 font-medium text-primary no-underline hover:underline"
                  >
                    {t('wl.dash.item.enter')}
                    <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
