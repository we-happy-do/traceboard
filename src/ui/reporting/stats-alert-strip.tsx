'use client';

import Link from 'next/link';
import type { MouseEvent } from 'react';
import type { DrilldownFilter, IterationAnalytics } from '@/server/reporting/analytics';
import { formatDaysValue } from '@/ui/charts/chart-options';
import { useLocale } from '@/ui/i18n/locale-context';
import { reportAlertLink } from './styles';

export function isPlainLeftClick(event: MouseEvent): boolean {
  return !(
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

type StatsAlertStripProps = {
  alerts: IterationAnalytics['alerts'];
  defaultAlertFilter: DrilldownFilter;
  unestimatedHref: string;
  unscheduledHref: string;
  defaultHref: string;
  archived?: boolean;
  isFilterActive: (filter: DrilldownFilter) => boolean;
  onSelectFilter: (event: MouseEvent<HTMLAnchorElement>, alreadyActive: boolean) => void;
};

export function StatsAlertStrip({
  alerts,
  defaultAlertFilter,
  unestimatedHref,
  unscheduledHref,
  defaultHref,
  archived = false,
  isFilterActive,
  onSelectFilter,
}: StatsAlertStripProps) {
  const { t } = useLocale();
  return (
    <div
      className="report-alert-strip mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[var(--ws-radius-sm)] border border-warning-border bg-warning-surface px-3 py-2 text-[12px] leading-normal text-warning"
      role="region"
      aria-label={t('ins.rep.alert.aria')}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="font-semibold">{t('ins.rep.alert.prefix')}</span>
        {alerts.unestimatedCount > 0 && (
          <Link
            href={unestimatedHref}
            className={reportAlertLink}
            onClick={(event) => onSelectFilter(event, isFilterActive('unestimated'))}
          >
            {t('ins.rep.alert.unestimated', { count: alerts.unestimatedCount })}
          </Link>
        )}
        {alerts.unestimatedCount > 0 && alerts.unscheduledCount > 0 && (
          <span className="opacity-65" aria-hidden="true">
            ·
          </span>
        )}
        {alerts.unscheduledCount > 0 && (
          <Link
            href={unscheduledHref}
            className={reportAlertLink}
            onClick={(event) => onSelectFilter(event, isFilterActive('unscheduled'))}
          >
            {t('ins.rep.alert.unscheduled', { count: alerts.unscheduledCount })}
            {alerts.unscheduledDays > 0
              ? t('ins.rep.alert.unscheduledDays', { days: formatDaysValue(alerts.unscheduledDays) })
              : ''}
          </Link>
        )}
      </div>
      <Link
        href={defaultHref}
        className="font-semibold whitespace-nowrap text-primary no-underline hover:underline"
        onClick={(event) => onSelectFilter(event, isFilterActive(defaultAlertFilter))}
      >
        {archived ? t('ins.rep.alert.ctaView') : t('ins.rep.alert.ctaFill')}
      </Link>
    </div>
  );
}
