'use client';

import Link from 'next/link';

import type { IterationAnalytics } from '@/server/reporting/analytics';
import { formatDaysValue } from '@/ui/charts/chart-options';
import { useLocale } from '@/ui/i18n/locale-context';
import { reportAlertLink } from './styles';

type StatsAlertStripProps = {
  alerts: IterationAnalytics['alerts'];

  unestimatedHref: string;
  unscheduledHref: string;
  defaultHref: string;
  archived?: boolean;
};

export function StatsAlertStrip({
  alerts,

  unestimatedHref,
  unscheduledHref,
  defaultHref,
  archived = false,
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
          <Link scroll={false} href={unestimatedHref} className={reportAlertLink}>
            {t('ins.rep.alert.unestimated', { count: alerts.unestimatedCount })}
          </Link>
        )}
        {alerts.unestimatedCount > 0 && alerts.unscheduledCount > 0 && (
          <span className="opacity-65" aria-hidden="true">
            ·
          </span>
        )}
        {alerts.unscheduledCount > 0 && (
          <Link scroll={false} href={unscheduledHref} className={reportAlertLink}>
            {t('ins.rep.alert.unscheduled', { count: alerts.unscheduledCount })}
            {alerts.unscheduledDays > 0
              ? t('ins.rep.alert.unscheduledDays', { days: formatDaysValue(alerts.unscheduledDays) })
              : ''}
          </Link>
        )}
      </div>
      <Link
        scroll={false}
        href={defaultHref}
        className="font-semibold whitespace-nowrap text-primary no-underline hover:underline"
      >
        {archived ? t('ins.rep.alert.ctaView') : t('ins.rep.alert.ctaFill')}
      </Link>
    </div>
  );
}
