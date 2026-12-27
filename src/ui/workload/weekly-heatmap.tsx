'use client';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { MonthWeekBucket } from '@/server/reporting/capacity-math';
import type { WorkloadMemberRow } from '@/server/reporting/workload';
import { formatDaysValue } from '@/ui/charts/chart-options';
import { formatShortWeekRange } from '@/ui/date/date-utils';
import { cn } from '@/lib/utils';
import { useLocale } from '@/ui/i18n/locale-context';
import { appCard, appCardHeader, appCardTitle, wsScrollX } from '@/ui/workspace/styles';
import {
  wlEmptyBlock,
  wlHeatmapTable,
  wlHeatTone,
  wlHmCellClass,
  wlHmMemberBtn,
  wlMiniTagInfo,
  wlMiniTagMuted,
} from './styles';

type Props = {
  month: string;
  weekColumns: readonly MonthWeekBucket[];
  members: readonly WorkloadMemberRow[];
  selectedMemberKey: string | null;
  selectedWeekIdx: number | null;
  onSelectCell: (memberKey: string, weekIndex: number) => void;
  onSelectMember: (memberKey: string) => void;
};

export function WeeklyHeatmap({
  month,
  weekColumns,
  members,
  selectedMemberKey,
  selectedWeekIdx,
  onSelectCell,
  onSelectMember,
}: Props) {
  const { t, locale } = useLocale();
  if (weekColumns.length === 0) return null;

  const lastWeekIdx = weekColumns[weekColumns.length - 1]?.index ?? weekColumns.length;

  const legendItemClass = 'inline-flex items-center gap-[5px] whitespace-nowrap';
  const swatchBase = 'inline-block size-3 rounded-[3px]';

  return (
    <section className={appCard} aria-label={t('wl.hm.ariaMatrix')}>
      <header className={cn(appCardHeader, 'gap-x-4 gap-y-2')}>
        <h2 className={appCardTitle}>{t('wl.hm.title', { month, last: lastWeekIdx })}</h2>
        <div
          className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[12px] text-[var(--ws-text-secondary)]"
          aria-label={t('wl.hm.ariaLegend')}
        >
          <span className={legendItemClass}>
            <span className={cn(swatchBase, wlHeatTone.available)} aria-hidden="true" />
            <span>{t('wl.hm.legendAvailable')}</span>
          </span>
          <span className={legendItemClass}>
            <span className={cn(swatchBase, wlHeatTone.healthy)} aria-hidden="true" />
            <span>{t('wl.hm.legendHealthy')}</span>
          </span>
          <span className={legendItemClass}>
            <span className={cn(swatchBase, wlHeatTone.overloaded)} aria-hidden="true" />
            <span>{t('wl.hm.legendOverloaded')}</span>
          </span>
        </div>
      </header>

      {members.length === 0 ? (
        <div className={wlEmptyBlock}>{t('wl.hm.empty')}</div>
      ) : (
        <div className={wsScrollX}>
          <table className={wlHeatmapTable}>
            <thead>
              <tr>
                <th scope="col" className="!pl-3 !text-left">
                  {t('wl.hm.colMember')}
                </th>
                {weekColumns.map((bucket) => (
                  <th key={bucket.index} scope="col">
                    <div className="text-[12px] font-semibold text-foreground">
                      {bucket.label} · {t('wl.hm.workdays', { n: bucket.workdaysInMonth })}
                    </div>
                    <div className="text-[11px] font-normal text-muted-foreground tabular-nums">
                      {formatShortWeekRange(bucket.clippedStart, bucket.clippedEnd)}
                    </div>
                  </th>
                ))}
                <th scope="col" className="!pr-3 !text-right">
                  {t('wl.hm.colTotal')}
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const memberKey = member.assigneeId ?? 'unassigned';
                const rowSelected = selectedMemberKey === memberKey && selectedWeekIdx === null;
                return (
                  <tr key={memberKey} className={rowSelected ? 'bg-accent' : undefined}>
                    <th scope="row" className="!pl-3 text-left font-medium whitespace-nowrap">
                      {member.capacityNote ? (
                        <Tooltip>
                          <TooltipTrigger
                            type="button"
                            className={wlHmMemberBtn}
                            onClick={() => onSelectMember(memberKey)}
                          >
                            <span className="max-w-[88px] truncate">
                              {member.assigneeId === null ? t('wl.dash.item.unassigned') : member.displayName}
                            </span>
                            {member.assigneeId === null ? (
                              <span className={wlMiniTagMuted}>{t('wl.hm.tagUnassigned')}</span>
                            ) : !member.active ? (
                              <span className={wlMiniTagMuted}>{t('wl.hm.tagInactive')}</span>
                            ) : member.hasPersonalOverride ? (
                              <span className={wlMiniTagInfo}>{t('wl.hm.tagOverride')}</span>
                            ) : null}
                          </TooltipTrigger>
                          <TooltipContent>{t('wl.hm.overrideNote', { note: member.capacityNote })}</TooltipContent>
                        </Tooltip>
                      ) : (
                        <button type="button" className={wlHmMemberBtn} onClick={() => onSelectMember(memberKey)}>
                          <span className="max-w-[88px] truncate">
                            {member.assigneeId === null ? t('wl.dash.item.unassigned') : member.displayName}
                          </span>
                          {member.assigneeId === null ? (
                            <span className={wlMiniTagMuted}>{t('wl.hm.tagUnassigned')}</span>
                          ) : !member.active ? (
                            <span className={wlMiniTagMuted}>{t('wl.hm.tagInactive')}</span>
                          ) : member.hasPersonalOverride ? (
                            <span className={wlMiniTagInfo}>{t('wl.hm.tagOverride')}</span>
                          ) : null}
                        </button>
                      )}
                    </th>

                    {member.weeks.map((cell) => {
                      const isSelected = selectedMemberKey === memberKey && selectedWeekIdx === cell.weekIndex;
                      const toneKey =
                        cell.status === 'overloaded'
                          ? 'overloaded'
                          : cell.status === 'healthy'
                            ? 'healthy'
                            : cell.status === 'available'
                              ? cell.assignedDays === 0
                                ? 'zero'
                                : 'available'
                              : 'neutral';

                      const capText =
                        cell.capacityDays !== null
                          ? t('wl.hm.daysSpaced', { n: formatDaysValue(cell.capacityDays) })
                          : '—';
                      const rateText =
                        cell.loadRate !== null
                          ? `${Math.round(cell.loadRate * 100)}%`
                          : cell.status === 'overloaded'
                            ? t('wl.hm.overCap')
                            : '—';

                      return (
                        <td key={cell.weekIndex} className="text-center">
                          <Tooltip>
                            <TooltipTrigger
                              type="button"
                              className={wlHmCellClass(toneKey, isSelected)}
                              aria-pressed={isSelected}
                              onClick={() => onSelectCell(memberKey, cell.weekIndex)}
                            >
                              <span>
                                {formatDaysValue(cell.assignedDays)} / {capText}
                              </span>
                              {cell.status === 'overloaded' && (
                                <span className="block font-bold">
                                  {t('wl.hm.spike')}{' '}
                                  {cell.assignedDays === 0
                                    ? locale === 'en'
                                      ? 'Unestimated'
                                      : '未填预估'
                                    : '+' + formatDaysValue(cell.assignedDays - (cell.capacityDays ?? 0))}
                                </span>
                              )}
                            </TooltipTrigger>
                            <TooltipContent>
                              {t('wl.hm.cellTip', {
                                name: member.assigneeId === null ? t('wl.dash.item.unassigned') : member.displayName,
                                label: cell.label,
                                assigned: formatDaysValue(cell.assignedDays),
                                cap: capText,
                                rate: rateText,
                              })}
                            </TooltipContent>
                          </Tooltip>
                        </td>
                      );
                    })}

                    <td
                      className={cn(
                        'wl-hm-total-cell !pr-3 text-right text-[12px] font-semibold whitespace-nowrap text-[var(--ws-text-secondary)] tabular-nums',
                        member.status === 'overloaded' && 'wl-hm-total-overloaded text-destructive',
                      )}
                    >
                      {member.capacityDays !== null ? (
                        <>
                          {t('wl.hm.days', { n: formatDaysValue(member.assignedDays) })} (
                          {member.loadRate !== null ? `${Math.round(member.loadRate * 100)}%` : t('wl.hm.overCap')})
                        </>
                      ) : (
                        <>{t('wl.hm.days', { n: formatDaysValue(member.assignedDays) })}</>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
