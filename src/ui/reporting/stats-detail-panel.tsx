'use client';

import { statusLabel } from '@/shared/i18n/status';
import Link from 'next/link';
import type { MouseEvent, RefObject } from 'react';
import type { Id, Page } from '@/shared/contracts';
import type {
  AnalyticsDrilldownItem,
  AnalyticsMemberRow,
  AnalyticsPeriod,
  DrilldownFilter,
} from '@/server/reporting/analytics';
import type { Status } from '@/shared/work-item-types';
import { formatDaysValue } from '@/ui/charts/chart-options';
import { formatItemDateRange } from '@/ui/date/date-utils';
import { useLocale } from '@/ui/i18n/locale-context';
import { cn } from '@/lib/utils';
import {
  appCard,
  appCardBody,
  appCardFooter,
  appCardHeader,
  appCardTitle,
  reportSegment,
  reportSegmentBtn,
  wsStatusPill,
} from '@/ui/workspace/styles';
import { resolveStatusColor } from '@/ui/workspace/status-colors';
import { reportEmptyText, reportNextLink } from './styles';

type StatsDetailPanelProps = {
  detailCardRef: RefObject<HTMLElement | null>;
  names: Record<string, string>;
  projectCode: string;
  projectArchived?: boolean;
  period: AnalyticsPeriod;
  detailTitle: string;
  selectedMember: AnalyticsMemberRow | null;
  activeFilter: DrilldownFilter;
  drilldownActive: boolean;
  cursor?: string;
  details: Page<AnalyticsDrilldownItem> | null;
  statusById: ReadonlyMap<Id, Status>;
  statsHref: (patch: {
    a?: string | null;
    filter?: DrilldownFilter | null;
    cursor?: string | null;
    item?: Id | null;
  }) => string;
  onItemLinkClick: (event: MouseEvent<HTMLAnchorElement>, itemId: Id) => void;
};

export function StatsDetailPanel({
  detailCardRef,
  names,
  projectCode,
  projectArchived = false,
  period,
  detailTitle,
  selectedMember,
  activeFilter,
  drilldownActive,
  cursor,
  details,
  statusById,
  statsHref,
  onItemLinkClick,
}: StatsDetailPanelProps) {
  const { t, locale } = useLocale();
  return (
    <section ref={detailCardRef} className={cn(appCard, 'report-detail-card scroll-mt-24 md:scroll-mt-16')}>
      {drilldownActive && details ? (
        <>
          <div className={cn(appCardHeader, 'flex-wrap gap-x-2.5 gap-y-2')}>
            <h2 className={appCardTitle}>{detailTitle}</h2>
            <div className="flex items-center gap-2">
              {selectedMember ? (
                <div className={reportSegment}>
                  <Link
                    href={statsHref({
                      a: selectedMember.assigneeId ?? 'unassigned',
                      filter: 'all',
                    })}
                    className={reportSegmentBtn}
                    aria-current={activeFilter === 'all' ? 'page' : undefined}
                  >
                    {t('ins.rep.detail.all')}
                  </Link>
                  <Link
                    href={statsHref({
                      a: selectedMember.assigneeId ?? 'unassigned',
                      filter: 'completed',
                    })}
                    className={reportSegmentBtn}
                    aria-current={activeFilter === 'completed' ? 'page' : undefined}
                  >
                    {t('ins.rep.detail.completed')}
                  </Link>
                  <Link
                    href={statsHref({
                      a: selectedMember.assigneeId ?? 'unassigned',
                      filter: 'open',
                    })}
                    className={reportSegmentBtn}
                    aria-current={activeFilter === 'open' ? 'page' : undefined}
                  >
                    {t('ins.rep.detail.open')}
                  </Link>
                </div>
              ) : (
                <Link
                  href={statsHref({ a: null, filter: null })}
                  className="text-[12px] font-medium whitespace-nowrap text-primary no-underline hover:underline"
                >
                  {t('ins.rep.detail.clear')}
                </Link>
              )}
            </div>
          </div>
          <div className={appCardBody}>
            {details.items.length ? (
              <ul className="m-0 flex list-none flex-col p-0">
                {details.items.map((item) => {
                  const stage = statusById.get(item.statusId);
                  const dateText = formatItemDateRange(item.startDate, item.dueDate, t);
                  return (
                    <li
                      key={item.id}
                      className="flex min-w-0 items-start justify-between gap-2.5 border-b border-border py-2.5 first:pt-0.5 last:border-b-0 last:pb-0.5"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <Link
                          href={statsHref({ item: item.id })}
                          scroll={false}
                          className="report-detail-link min-w-0 text-[13px] font-medium text-foreground no-underline [overflow-wrap:anywhere] hover:text-primary hover:underline"
                          onClick={(e) => onItemLinkClick(e, item.id)}
                        >
                          {projectCode}-{item.number} · {item.title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-muted-foreground tabular-nums">
                          {item.completionDate && (
                            <span>
                              {item.completionDate} · {locale === 'en' ? 'Delivered by ' : '交付负责人 '}
                              {item.completedById
                                ? (names[item.completedById] ?? '—')
                                : t('wl.dash.item.unassigned')} · {locale === 'en' ? 'Current owner ' : '当前负责人 '}
                              {item.assigneeId ? (names[item.assigneeId] ?? '—') : t('wl.dash.item.unassigned')}
                            </span>
                          )}
                          {dateText && (
                            <span
                              className="data-[overdue=true]:font-semibold data-[overdue=true]:text-destructive"
                              data-overdue={item.isOverdue ? 'true' : undefined}
                            >
                              {dateText}
                            </span>
                          )}
                          {item.estimateDays !== null && (
                            <span className="text-[var(--ws-text-secondary)]">
                              {t('ins.rep.detail.days', { value: formatDaysValue(item.estimateDays) })}
                              {period !== 'iteration' &&
                              !item.suppressedByChildren &&
                              item.allocatedDays !== item.estimateDays
                                ? t('ins.rep.detail.allocated', { value: formatDaysValue(item.allocatedDays) })
                                : ''}
                            </span>
                          )}
                          {item.suppressedByChildren && (
                            <span className="italic text-muted-foreground">
                              {t('ins.rep.detail.suppressed', { count: item.childCount })}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {stage && (
                          <span
                            className={wsStatusPill}
                            data-category={stage.category}
                            data-status-color={resolveStatusColor(stage.color, stage.category)}
                          >
                            {statusLabel(stage.name, t)}
                          </span>
                        )}
                        {item.isOverdue && (
                          <span className="inline-flex items-center rounded-full border border-danger-border bg-danger-surface px-[7px] py-px text-[11px] font-semibold whitespace-nowrap text-destructive">
                            {t('ins.rep.detail.overdue')}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={reportEmptyText}>{t('ins.rep.detail.empty')}</p>
            )}
          </div>
          {(cursor || details.nextCursor) && (
            <div className={cn(appCardFooter, 'justify-end gap-4')}>
              {cursor && (
                <Link href={statsHref({ cursor: null })} className={reportNextLink}>
                  {t('ins.rep.detail.firstPage')}
                </Link>
              )}
              {details.nextCursor && (
                <Link href={statsHref({ cursor: details.nextCursor })} className={reportNextLink}>
                  {t('ins.rep.detail.nextPage')}
                </Link>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className={appCardHeader}>
            <h2 className={appCardTitle}>{t('ins.rep.detail.memberTitle')}</h2>
          </div>
          <div className={appCardBody}>
            <p className={reportEmptyText}>
              {projectArchived ? t('ins.rep.detail.hintArchived') : t('ins.rep.detail.hintEditable')}
            </p>
          </div>
        </>
      )}
    </section>
  );
}
