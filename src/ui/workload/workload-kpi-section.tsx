'use client';

import { ArrowRight } from 'lucide-react';
import type { TeamWorkloadResult } from '@/server/reporting/workload';
import { formatDaysValue } from '@/ui/charts/chart-options';
import { useLocale } from '@/ui/i18n/locale-context';
import type { WorkloadAlertFilter } from '@/ui/workspace/query-parsers';
import { cn } from '@/lib/utils';
import { appCard, kpiGridFrame } from '@/ui/workspace/styles';
import { formatDeltaBadge, type WorkloadNavigate } from './workload-dashboard-shared';
import {
  wlDeltaTone,
  wlKpiCard,
  wlKpiCardBtn,
  wlKpiLabel,
  wlKpiSub,
  wlKpiTop,
  wlKpiValue,
  wlProgressTone,
} from './styles';

type Props = {
  workload: TeamWorkloadResult;
  alertFilter: WorkloadAlertFilter | null;
  navigate: WorkloadNavigate;
};

export function WorkloadKpiSection({ workload, alertFilter, navigate }: Props) {
  const { t } = useLocale();
  const { kpis, alerts } = workload;
  const scheduledDelta = formatDeltaBadge(t, kpis.totalScheduledDays, kpis.previousScheduledDays, workload.period);
  const teamLoadPercent = kpis.teamLoadRate !== null ? kpis.teamLoadRate * 100 : null;
  const teamLoadTone =
    teamLoadPercent === null
      ? 'neutral'
      : teamLoadPercent > 100
        ? 'overloaded'
        : teamLoadPercent >= 80
          ? 'healthy'
          : 'available';
  const showAlertBanner = alerts.unscheduledCount > 0 || alerts.unestimatedCount > 0;
  const toggleOverloaded = () => navigate({ onlyOverloaded: !workload.onlyOverloaded, member: null, weekIdx: null });

  return (
    <>
      {/* 4 KPI Cards */}
      <section
        className={cn(appCard, kpiGridFrame, 'wl-kpi-grid grid grid-cols-4 gap-0 divide-x divide-border')}
        aria-label={t('wl.dash.kpi.aria')}
      >
        <article className={wlKpiCard}>
          <div className={wlKpiTop}>
            <span className={wlKpiLabel}>{t('wl.dash.kpi.available')}</span>
          </div>
          <div className={wlKpiValue}>
            {t('wl.dash.kpi.personDays', { value: formatDaysValue(kpis.totalAvailableDays) })}
          </div>
          <div className={wlKpiSub}>
            {t('wl.dash.kpi.members', { n: kpis.activeMemberCount })}
            {kpis.overriddenMemberCount > 0 ? t('wl.dash.kpi.leave', { n: kpis.overriddenMemberCount }) : ''}
          </div>
        </article>

        <article className={wlKpiCard}>
          <div className={wlKpiTop}>
            <span className={wlKpiLabel}>{t('wl.dash.kpi.scheduled')}</span>
          </div>
          <div className={wlKpiValue}>
            {t('wl.dash.kpi.personDays', { value: formatDaysValue(kpis.totalScheduledDays) })}
          </div>
          <div className={wlKpiSub}>
            {kpis.unassignedDays > 0 && (
              <span>{t('wl.dash.kpi.unassigned', { days: formatDaysValue(kpis.unassignedDays) })}</span>
            )}
            <span className={wlDeltaTone[scheduledDelta.tone]}>{scheduledDelta.text}</span>
          </div>
        </article>

        <article className={wlKpiCard}>
          <div className={wlKpiTop}>
            <span className={wlKpiLabel}>{t('wl.dash.kpi.loadRate')}</span>
            <span className="text-[11px] whitespace-nowrap text-muted-foreground">{t('wl.dash.kpi.threshold')}</span>
          </div>
          <div className={cn(wlKpiValue, teamLoadTone === 'overloaded' && 'text-destructive')}>
            {teamLoadPercent !== null ? `${teamLoadPercent.toFixed(1)}%` : '—'}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div
              className={cn('h-full rounded-full', wlProgressTone[teamLoadTone])}
              style={{ width: `${Math.min(100, Math.max(0, teamLoadPercent ?? 0))}%` }}
            />
          </div>
        </article>

        <button
          type="button"
          className={cn(
            wlKpiCard,
            wlKpiCardBtn,
            kpis.overloadedCount > 0 && 'bg-danger-surface',
            workload.onlyOverloaded && 'outline-2 -outline-offset-2 outline-destructive',
          )}
          aria-pressed={workload.onlyOverloaded}
          onClick={toggleOverloaded}
        >
          <div className={wlKpiTop}>
            <span className={wlKpiLabel}>{t('wl.dash.kpi.overloadedCount')}</span>
          </div>
          <div className={cn(wlKpiValue, kpis.overloadedCount > 0 && 'text-destructive')}>
            {t('wl.dash.kpi.people', { n: kpis.overloadedCount })}
          </div>
          <div className={cn(wlKpiSub, 'inline-flex items-center gap-1 font-medium text-[var(--ws-primary-hover)]')}>
            {workload.onlyOverloaded ? (
              t('wl.dash.kpi.filtered')
            ) : (
              <>
                {t('wl.dash.kpi.clickFilter')}
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </>
            )}
          </div>
        </button>
      </section>

      {/* Completeness Alert Banner */}
      {showAlertBanner && (
        <div
          className="wl-alert-banner flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[var(--ws-radius-md)] border border-[var(--ws-status-started-border)] bg-accent px-3.5 py-2.5 text-[13px] text-[var(--ws-status-started-fg)]"
          role="region"
          aria-label={t('wl.dash.alert.aria')}
        >
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span className="font-semibold">{t('wl.dash.alert.prefix')}</span>
            {alerts.unscheduledCount > 0 && (
              <button
                type="button"
                className={cn(
                  'cursor-pointer border-0 bg-transparent p-0 font-[inherit] font-semibold text-current underline underline-offset-2',
                  alertFilter === 'unscheduled' && 'text-foreground',
                )}
                onClick={() => navigate({ alert: 'unscheduled', member: null, weekIdx: null, projectId: null })}
              >
                {t('wl.dash.alert.unscheduled', {
                  n: alerts.unscheduledCount,
                  days: formatDaysValue(alerts.unscheduledDays),
                })}
              </button>
            )}
            {alerts.unscheduledCount > 0 && alerts.unestimatedCount > 0 && (
              <span className="opacity-60" aria-hidden="true">
                ·
              </span>
            )}
            {alerts.unestimatedCount > 0 && (
              <button
                type="button"
                className={cn(
                  'cursor-pointer border-0 bg-transparent p-0 font-[inherit] font-semibold text-current underline underline-offset-2',
                  alertFilter === 'unestimated' && 'text-foreground',
                )}
                onClick={() => navigate({ alert: 'unestimated', member: null, weekIdx: null, projectId: null })}
              >
                {t('wl.dash.alert.unestimated', { n: alerts.unestimatedCount })}
              </button>
            )}
          </div>
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[13px] font-semibold whitespace-nowrap text-primary hover:underline"
            onClick={() =>
              navigate({
                alert: alerts.unscheduledCount > 0 ? 'unscheduled' : 'unestimated',
                member: null,
                weekIdx: null,
                projectId: null,
              })
            }
          >
            {t('wl.dash.alert.expand')}
            <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
