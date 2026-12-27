'use client';
import { InvestmentMatrixView } from './investment-matrix';
import type { ProjectMatrix } from '@/server/reporting/investment';

import { StatusDistribution } from './status-distribution';
import { MemberSummary } from './member-summary';
import { DetailRail } from './detail-rail';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useQueryStates } from 'nuqs';
import { useMemo, useRef, useState } from 'react';
import { useOpenItemDrawer } from '@/ui/item-detail/item-detail-drawer';
import type { Id, TypeFilter } from '@/shared/contracts';
import type {
  AnalyticsDetails,
  AnalyticsMemberRow,
  AnalyticsPeriod,
  AnalyticsUnit,
  DrilldownFilter,
  IterationAnalytics,
  StatusBreakdownSlice,
} from '@/server/reporting/analytics';
import type { Status } from '@/shared/work-item-types';
import {
  buildBurndownOption,
  buildBurnupOption,
  buildDailyTrendOption,
  formatDaysValue,
} from '@/ui/charts/chart-options';

import { useLocale } from '@/ui/i18n/locale-context';

import { EChart } from '@/ui/charts/echart';
import * as ws from '@/ui/workspace/styles';
import { cn } from '@/lib/utils';
import * as rs from './styles';
import { formatShortWeekRange, stepIsoDate, stepIsoMonth } from '@/ui/date/date-utils';
import { serializeStatsQuery, SERVER_QUERY_OPTIONS, statsQueryParsers } from '@/ui/workspace/query-parsers';
import { StatsAlertStrip } from './stats-alert-strip';
import { StatsDetailPanel } from './stats-detail-panel';
import { formatCompletionRate, formatDeltaBadge, getStatsTypeOptions, STATS_FILTER_LABEL_KEYS } from './summary';

export type StatsQueryState = {
  scope: Id;
  type: TypeFilter;
  period: AnalyticsPeriod;
  month?: string;
  week?: string;
  explicitUnit?: AnalyticsUnit;
  assigneeParam?: string;
  filter?: DrilldownFilter;
  cursor?: string;
};

type Props = {
  matrix: ProjectMatrix;
  project: { id: Id; code: string; name: string; archived?: boolean };
  analytics: IterationAnalytics;
  statuses: Status[];
  queryState: StatsQueryState;
  selectedMember: AnalyticsMemberRow | null;
  activeFilter: DrilldownFilter;
  drilldownActive: boolean;
  details: AnalyticsDetails | null;
};

type StatsQueryPatch = Partial<{
  type: TypeFilter;
  period: AnalyticsPeriod;
  month: string | null;
  week: string | null;
  unit: AnalyticsUnit | null;
  a: string | null;
  filter: DrilldownFilter | null;
  column: string | null;
  cursor: string | null;
  item: Id | null;
}>;

export function ProjectStatsDashboard({
  matrix,
  project,
  analytics,
  statuses,
  queryState,
  selectedMember,
  activeFilter,
  drilldownActive,
  details,
}: Props) {
  const { t, locale } = useLocale();
  const statsTypeOptions = useMemo(() => getStatsTypeOptions(t), [t]);
  const [{ order, axis, column, tag, share }, setStatsQuery] = useQueryStates(statsQueryParsers, SERVER_QUERY_OPTIONS);
  const { handleLinkClick: handleDrawerLinkClick } = useOpenItemDrawer();
  const [progressTab, setProgressTab] = useState<'burndown' | 'burnup' | 'daily'>('burndown');
  const hasMatrixFilter = Boolean(tag || column || axis || share);
  const [matrixOpen, setMatrixOpen] = useState(hasMatrixFilter || Object.keys(matrix.matrix.totals).length > 1);
  const [prevHasMatrixFilter, setPrevHasMatrixFilter] = useState(hasMatrixFilter);
  if (hasMatrixFilter !== prevHasMatrixFilter) {
    setPrevHasMatrixFilter(hasMatrixFilter);
    if (hasMatrixFilter) setMatrixOpen(true);
  }
  const progressExportRef = useRef<(() => void) | null>(null);
  const detailCardRef = useRef<HTMLElement | null>(null);
  const basePath = `/projects/${project.id}/stats`;

  const statsHref = (patch: StatsQueryPatch): string => {
    const nextPeriod = patch.period !== undefined ? patch.period : queryState.period;
    const nextType = patch.type !== undefined ? patch.type : queryState.type;
    const nextMonth = patch.month !== undefined ? patch.month : (queryState.month ?? null);
    const nextWeek = patch.week !== undefined ? patch.week : (queryState.week ?? null);
    const nextUnit = patch.unit !== undefined ? patch.unit : (queryState.explicitUnit ?? null);
    const nextA = patch.a !== undefined ? patch.a : (queryState.assigneeParam ?? null);
    const nextFilter = patch.filter !== undefined ? patch.filter : (queryState.filter ?? null);
    const resetCursor =
      patch.type !== undefined ||
      patch.period !== undefined ||
      patch.month !== undefined ||
      patch.week !== undefined ||
      patch.a !== undefined ||
      patch.filter !== undefined ||
      patch.column !== undefined;
    const nextCursor = patch.cursor !== undefined ? patch.cursor : resetCursor ? null : (queryState.cursor ?? null);

    return serializeStatsQuery(basePath, {
      order,
      axis,
      tag,
      share,
      column: patch.column !== undefined ? patch.column : patch.a !== undefined ? null : column,
      scope: queryState.scope,
      type: nextType,
      period: nextPeriod !== 'iteration' ? nextPeriod : null,
      month: nextPeriod === 'month' ? nextMonth : null,
      week: nextPeriod === 'week' ? nextWeek : null,
      unit: nextUnit,
      a: nextA,
      filter: nextFilter && nextFilter !== 'all' ? nextFilter : null,
      completed: null,
      cursor: nextCursor,
      item: patch.item ?? null,
    });
  };
  const unit = analytics.effectiveUnit;
  const { kpis, alerts, period, range, iteration } = analytics;
  const statusById = useMemo(() => new Map(statuses.map((s) => [s.id, s])), [statuses]);

  const highlightRange = useMemo(() => {
    if (period === 'iteration') return null;
    return {
      startDate: range.startDate,
      endDate: range.endDate,
      label:
        period === 'month' ? t('ins.rep.dash.monthRange', { month: range.month ?? '' }) : t('ins.rep.dash.weekRange'),
    };
  }, [period, range.endDate, range.month, range.startDate, t]);

  const progressOption = useMemo(() => {
    if (progressTab === 'daily') {
      return buildDailyTrendOption({ t, points: analytics.dailyTrend, unit });
    }
    if (progressTab === 'burnup') {
      return buildBurnupOption({ t, points: analytics.burndown, unit, highlightRange });
    }
    return buildBurndownOption({ t, points: analytics.burndown, unit, highlightRange });
  }, [analytics.burndown, analytics.dailyTrend, highlightRange, progressTab, unit, t]);

  const primaryCompletionRate = unit === 'days' ? kpis.completionRateDays : kpis.completionRateCount;
  const primaryCompletionPercent =
    primaryCompletionRate === null || !Number.isFinite(primaryCompletionRate)
      ? 0
      : Math.min(100, Math.max(0, primaryCompletionRate * 100));

  const periodPrefix = t(
    period === 'month'
      ? 'ins.rep.dash.prefixMonth'
      : period === 'week'
        ? 'ins.rep.dash.prefixWeek'
        : 'ins.rep.dash.prefixPeriod',
  );
  const deltaBadge =
    period === 'iteration'
      ? null
      : formatDeltaBadge(
          unit === 'days' ? kpis.deliveredDays : kpis.deliveredCount,
          unit === 'days' ? kpis.previousDeliveredDays : kpis.previousDeliveredCount,
          period,
          unit,
          t,
        );

  const statusFilterHref = (key: StatusBreakdownSlice['key']) => {
    const nextFilter: DrilldownFilter =
      key === 'started' ? 'started-normal' : key === 'unstarted' ? 'unstarted-normal' : key;
    return statsHref({ a: null, filter: nextFilter });
  };

  const defaultAnchor = analytics.today > iteration.endsOn ? iteration.endsOn : analytics.today;
  const activeMonth = range.month ?? iteration.startsOn.slice(0, 7);
  const teamQuery = new URLSearchParams({ view: 'overview' });
  if (period === 'month' && range.month) {
    teamQuery.set('month', range.month);
  }
  if (period === 'week' && range.weekStart) {
    teamQuery.set('period', 'week');
    teamQuery.set('week', range.weekStart);
  }
  if (queryState.assigneeParam) teamQuery.set('who', queryState.assigneeParam);
  const activeWeekStart = range.weekStart ?? iteration.startsOn;
  const hasAlerts = alerts.unestimatedCount > 0 || alerts.unscheduledCount > 0;
  const defaultAlertFilter: DrilldownFilter = alerts.unestimatedCount > 0 ? 'unestimated' : 'unscheduled';

  const progressExportName = `${project.code}-${iteration.name}-${progressTab}`;
  const hasProgressData = progressTab === 'daily' ? analytics.dailyTrend.length > 0 : analytics.burndown.length > 0;
  const filterLabel = t(STATS_FILTER_LABEL_KEYS[activeFilter]);
  const detailTitle =
    selectedMember || queryState.assigneeParam === 'unassigned'
      ? t('ins.rep.detail.titleMemberFilter', {
          name: !selectedMember?.assigneeId ? t('wl.dash.item.unassigned') : selectedMember.displayName,
          filter: filterLabel,
        })
      : drilldownActive
        ? t('ins.rep.detail.titleFilter', { filter: filterLabel })
        : t('ins.rep.detail.memberTitle');

  return (
    <div className={cn(rs.reportMain, drilldownActive && 'min-[1600px]:pr-[456px]')}>
      {/* 1. Top Global Control Bar */}
      <div role="region" aria-label={t('ins.rep.cfb.regionAria')}>
        <section className={cn(ws.appCard, rs.reportFilterBar)} aria-label={t('ins.rep.dash.filterBarAria')}>
          <div className="flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2.5">
            <div className={rs.reportControlsGroup}>
              <div className={ws.reportSegment} role="group" aria-label={t('ins.rep.dash.periodAria')}>
                <Link
                  href={statsHref({ period: 'week', month: null, week: null })}
                  className={ws.reportSegmentBtn}
                  aria-current={period === 'week' ? 'page' : undefined}
                >
                  {t('ins.rep.dash.thisWeek')}
                </Link>
                <Link
                  href={statsHref({ period: 'month', month: null, week: null })}
                  className={ws.reportSegmentBtn}
                  aria-current={period === 'month' ? 'page' : undefined}
                >
                  {t('ins.rep.dash.byMonth')}
                </Link>
                <Link
                  href={statsHref({ period: 'iteration', month: null, week: null })}
                  className={ws.reportSegmentBtn}
                  aria-current={period === 'iteration' ? 'page' : undefined}
                >
                  {t('ins.rep.dash.wholeIteration')}
                </Link>
              </div>

              {period !== 'iteration' && (defaultAnchor < range.startDate || defaultAnchor > range.endDate) && (
                <Link href={statsHref({ period, month: null, week: null })} className={rs.reportStepperLink}>
                  {locale === 'en' ? 'Current period' : '回到当期'}
                </Link>
              )}
              {period === 'month' && (
                <div className={rs.reportStepper} role="group" aria-label={t('ins.rep.dash.monthStepAria')}>
                  <Link
                    href={statsHref({ period: 'month', month: stepIsoMonth(activeMonth, -1) })}
                    className={rs.reportStepperLink}
                    aria-label={t('ins.rep.dash.prevMonth')}
                  >
                    {t('ins.rep.dash.prevMonthBtn')}
                  </Link>
                  <span className={rs.reportStepperLabel}>{activeMonth}</span>
                  <Link
                    href={statsHref({ period: 'month', month: stepIsoMonth(activeMonth, 1) })}
                    className={rs.reportStepperLink}
                    aria-label={t('ins.rep.dash.nextMonth')}
                  >
                    {t('ins.rep.dash.nextMonthBtn')}
                  </Link>
                </div>
              )}

              {period === 'week' && (
                <div className={rs.reportStepper} role="group" aria-label={t('ins.rep.dash.weekStepAria')}>
                  <Link
                    href={statsHref({
                      period: 'week',
                      week: stepIsoDate(activeWeekStart, -7),
                    })}
                    className={rs.reportStepperLink}
                    aria-label={t('ins.rep.dash.prevWeek')}
                  >
                    {t('ins.rep.dash.prevWeekBtn')}
                  </Link>
                  <span className={rs.reportStepperLabel}>{formatShortWeekRange(range.startDate, range.endDate)}</span>
                  <Link
                    href={statsHref({
                      period: 'week',
                      week: stepIsoDate(activeWeekStart, 7),
                    })}
                    className={rs.reportStepperLink}
                    aria-label={t('ins.rep.dash.nextWeek')}
                  >
                    {t('ins.rep.dash.nextWeekBtn')}
                  </Link>
                </div>
              )}

              <div className="inline-flex min-w-0 max-w-full items-center gap-2">
                <label
                  htmlFor="stats-type"
                  className="text-[12px] font-semibold whitespace-nowrap text-[var(--ws-text-secondary)]"
                >
                  {t('ins.rep.dash.statsType')}
                </label>
                <select
                  id="stats-type"
                  name="type"
                  value={queryState.type}
                  className={cn(ws.appSelect, 'h-8 min-w-[150px] max-w-full text-[13px] leading-[1.45]')}
                  onChange={(event) => {
                    const nextType = event.target.value as TypeFilter;
                    void setStatsQuery(
                      { scope: queryState.scope, type: nextType, column: null, cursor: null },
                      SERVER_QUERY_OPTIONS,
                    );
                  }}
                >
                  {statsTypeOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={rs.reportControlsGroup}>
              <div className={ws.reportSegment} role="group" aria-label={t('ins.rep.dash.unitAria')}>
                <Link
                  href={statsHref({ unit: 'days' })}
                  className={ws.reportSegmentBtn}
                  aria-current={unit === 'days' ? 'page' : undefined}
                >
                  {t('ins.rep.dash.byDays')}
                </Link>
                <Link
                  href={statsHref({ unit: 'count' })}
                  className={ws.reportSegmentBtn}
                  aria-current={unit === 'count' ? 'page' : undefined}
                >
                  {t('ins.rep.dash.byCount')}
                </Link>
              </div>
            </div>
          </div>

          {analytics.autoFallbackToCount && (
            <div
              className="report-info-banner mt-2.5 rounded-[var(--ws-radius-sm)] border border-[var(--ws-status-started-border)] bg-accent px-3 py-2 text-[12px] leading-normal text-[var(--ws-status-started-fg)]"
              role="status"
            >
              {project.archived ? t('ins.rep.dash.fallbackArchived') : t('ins.rep.dash.fallbackActive')}
            </div>
          )}

          {hasAlerts && (
            <StatsAlertStrip
              alerts={alerts}

              unestimatedHref={statsHref({ a: null, filter: 'unestimated' })}
              unscheduledHref={statsHref({ a: null, filter: 'unscheduled' })}
              defaultHref={statsHref({ a: null, filter: defaultAlertFilter })}
              archived={Boolean(project.archived)}
            />
          )}
        </section>
      </div>

      {/* 2. 4-Card KPI Summary Strip */}
      <section
        className={cn(ws.appCard, ws.kpiGridFrame, 'report-kpi-grid grid grid-cols-4 gap-0 divide-x divide-border')}
        aria-label={t('ins.rep.dash.kpiAria')}
      >
        <div className={rs.reportKpiCard}>
          <div className={rs.reportKpiTop}>
            <span className={rs.reportKpiLabel}>{t('ins.rep.dash.plannedTotal', { prefix: periodPrefix })}</span>
            <span className={ws.appChip()}>
              {statsTypeOptions.find((o) => o.value === queryState.type)?.label ?? t('ins.rep.type.task')}
            </span>
          </div>
          <div className={rs.reportKpiValueRow}>
            <span className={rs.reportKpiValue}>
              {unit === 'days' ? formatDaysValue(kpis.plannedDays) : kpis.totalCount}
              <span className={rs.reportKpiUnit}>
                {unit === 'days' ? t('ins.rep.dash.unitDay') : t('ins.rep.dash.unitItem')}
              </span>
            </span>
          </div>
          <span className={rs.reportKpiSub}>
            {unit === 'days'
              ? t('ins.rep.dash.totalItems', { count: kpis.totalCount })
              : t('ins.rep.dash.totalDays', { days: formatDaysValue(kpis.plannedDays) })}
          </span>
        </div>

        <div className={rs.reportKpiCard}>
          <div className={rs.reportKpiTop}>
            <span className={rs.reportKpiLabel}>{t('ins.rep.dash.completed')}</span>
            <span className="text-[13px] font-bold text-primary tabular-nums">
              {formatCompletionRate(primaryCompletionRate)}
            </span>
          </div>
          <div className={rs.reportKpiValueRow}>
            <Link
              scroll={false}
              className={cn(rs.reportKpiValue, 'hover:text-primary hover:underline')}
              href={statsHref({ filter: 'completed', a: null })}
            >
              {unit === 'days' ? formatDaysValue(kpis.completedDays) : kpis.completedCount}
              <span className={rs.reportKpiUnit}>
                {unit === 'days' ? t('ins.rep.dash.unitDay') : t('ins.rep.dash.unitItem')}
              </span>
            </Link>
          </div>
          <div className={rs.reportProgress} aria-hidden="true">
            <div className={rs.reportProgressFill} style={{ width: `${primaryCompletionPercent}%` }} />
          </div>
          <span className={rs.reportKpiSub}>
            {unit === 'days'
              ? t('ins.rep.dash.subItems', {
                  done: kpis.completedCount,
                  total: kpis.totalCount,
                  rate: formatCompletionRate(kpis.completionRateCount),
                })
              : t('ins.rep.dash.subDays', {
                  done: formatDaysValue(kpis.completedDays),
                  total: formatDaysValue(kpis.plannedDays),
                })}
          </span>
        </div>

        <div className={rs.reportKpiCard}>
          <div className={rs.reportKpiTop}>
            <span className={rs.reportKpiLabel}>{t('ins.rep.dash.open')}</span>
            {kpis.overdueCount > 0 && (
              <Link
                href={statsHref({ a: null, filter: 'overdue' })}
                className="inline-flex items-center rounded-full border border-danger-border bg-danger-surface px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-destructive no-underline hover:underline"
                scroll={false}
              >
                {t('ins.rep.dash.overdueBadge', { count: kpis.overdueCount })}
              </Link>
            )}
          </div>
          <div className={rs.reportKpiValueRow}>
            <Link
              scroll={false}
              className={cn(rs.reportKpiValue, 'hover:text-primary hover:underline')}
              href={statsHref({ filter: 'open', a: null })}
            >
              {unit === 'days' ? formatDaysValue(kpis.openDays) : kpis.openCount}
              <span className={rs.reportKpiUnit}>
                {unit === 'days' ? t('ins.rep.dash.unitDay') : t('ins.rep.dash.unitItem')}
              </span>
            </Link>
          </div>
          <span className={rs.reportKpiSub}>
            {unit === 'days'
              ? t('ins.rep.dash.openRemainItems', { count: kpis.openCount })
              : t('ins.rep.dash.openRemainDays', { days: formatDaysValue(kpis.openDays) })}
          </span>
        </div>

        <div className={rs.reportKpiCard}>
          <div className={rs.reportKpiTop}>
            <span className={rs.reportKpiLabel}>{t('ins.rep.dash.delivered', { prefix: periodPrefix })}</span>
            {period === 'iteration' ? (
              <span className={ws.appChip()}>
                {t('ins.rep.dash.workdaysLeft', { count: analytics.remainingWorkdays })}
              </span>
            ) : (
              deltaBadge && (
                <span className={rs.reportDeltaBadge} data-tone={deltaBadge.tone}>
                  {deltaBadge.text}
                </span>
              )
            )}
          </div>
          <div className={rs.reportKpiValueRow}>
            <Link
              scroll={false}
              className={cn(rs.reportKpiValue, 'hover:text-primary hover:underline')}
              href={statsHref({ filter: 'delivered', a: null })}
            >
              {unit === 'days' ? formatDaysValue(kpis.deliveredDays) : kpis.deliveredCount}
              <span className={rs.reportKpiUnit}>
                {unit === 'days' ? t('ins.rep.dash.unitDay') : t('ins.rep.dash.unitItem')}
              </span>
            </Link>
          </div>
          <span className={rs.reportKpiSub}>
            {period === 'iteration'
              ? unit === 'days'
                ? analytics.requiredDailyBurnDays !== null
                  ? t('ins.rep.dash.dailyDays', { value: formatDaysValue(analytics.requiredDailyBurnDays) })
                  : t('ins.rep.dash.iterationEnded')
                : analytics.requiredDailyBurnCount !== null
                  ? t('ins.rep.dash.dailyItems', { value: formatDaysValue(analytics.requiredDailyBurnCount) })
                  : t('ins.rep.dash.iterationEnded')
              : unit === 'days'
                ? t('ins.rep.dash.deliveredItems', { count: kpis.deliveredCount })
                : t('ins.rep.dash.deliveredDays', { days: formatDaysValue(kpis.deliveredDays) })}
          </span>
        </div>
      </section>

      <StatusDistribution slices={analytics.statusBreakdown} unit={unit} hrefFor={statusFilterHref} />
      <section className="grid min-w-0 grid-cols-1" aria-label={t('ins.rep.dash.chartsAria')}>
        {/* Card 1: Full-width Progress Curve */}
        <article className={cn(ws.appCard, rs.reportChartCard)}>
          <div className={cn(ws.appCardHeader, 'flex-wrap gap-x-3 gap-y-2.5')}>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1.5">
              <h2 className={ws.appCardTitle}>{t('ins.rep.dash.progressTitle')}</h2>
              <span className={ws.appCardMeta}>
                {iteration.startsOn} ~ {iteration.endsOn}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className={ws.reportSegment} role="group" aria-label={t('ins.rep.dash.curveAria')}>
                <button
                  type="button"
                  className={ws.reportSegmentBtn}
                  data-active={progressTab === 'burndown' ? 'true' : undefined}
                  aria-pressed={progressTab === 'burndown'}
                  onClick={() => setProgressTab('burndown')}
                >
                  {t('ins.rep.dash.burndown')}
                </button>
                <button
                  type="button"
                  className={ws.reportSegmentBtn}
                  data-active={progressTab === 'burnup' ? 'true' : undefined}
                  aria-pressed={progressTab === 'burnup'}
                  onClick={() => setProgressTab('burnup')}
                >
                  {t('ins.rep.dash.burnup')}
                </button>
                <button
                  type="button"
                  className={ws.reportSegmentBtn}
                  data-active={progressTab === 'daily' ? 'true' : undefined}
                  aria-pressed={progressTab === 'daily'}
                  onClick={() => setProgressTab('daily')}
                >
                  {t('ins.rep.dash.dailyTrend')}
                </button>
              </div>
              <button
                type="button"
                className={cn(ws.chartExportBtn, 'disabled:cursor-not-allowed disabled:opacity-50')}
                disabled={!hasProgressData}
                onClick={() => progressExportRef.current?.()}
              >
                <Download size={14} strokeWidth={1.75} aria-hidden="true" />
                {t('ins.rep.dash.exportImage')}
              </button>
            </div>
          </div>
          <div className={ws.appCardBody}>
            <EChart
              option={progressOption}
              height={172}
              ariaLabel={
                progressTab === 'burndown'
                  ? t('ins.rep.dash.burndownAria')
                  : progressTab === 'burnup'
                    ? t('ins.rep.dash.burnupAria')
                    : t('ins.rep.dash.dailyAria')
              }
              exportFilename={progressExportName}
              hideExportButton
              exportTriggerRef={progressExportRef}
            />
          </div>
        </article>
      </section>
      <section className={ws.appCard}>
        <div className={ws.appCardHeader}>
          <h2 className={ws.appCardTitle}>{t('ins.rep.dash.memberTableTitle')}</h2>
          <Link className={rs.reportNextLink} href={'/workload?' + teamQuery.toString()}>
            {locale === 'en' ? 'All visible projects →' : '查看跨项目负载 →'}
          </Link>
        </div>
        <MemberSummary
          rows={analytics.members}
          selected={queryState.assigneeParam}
          hrefFor={(a, filter) => statsHref({ a, filter })}
        />
      </section>
      <details
        className="min-w-0 border-t border-border"
        open={matrixOpen}
        onToggle={(e) => setMatrixOpen(e.currentTarget.open)}
      >
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold hover:text-primary">
          {locale === 'en' ? 'Member allocation' : '成员投入分析'}
          <span className="ml-3 text-xs font-normal text-muted-foreground">
            {locale === 'en'
              ? 'By type, priority or custom field'
              : matrix.tags.length
                ? '按标签、类型或优先级查看'
                : '按类型或优先级查看'}
          </span>
        </summary>
        <InvestmentMatrixView
          matrix={matrix.matrix}
          axis={matrix.axis}
          custom={matrix}
          members={Object.fromEntries(
            analytics.members.filter((m) => m.assigneeId).map((m) => [m.assigneeId, m.displayName]),
          )}
        />
      </details>
      {drilldownActive && details && (
        <DetailRail
          label={
            range.startDate +
            ' – ' +
            range.endDate +
            ' · ' +
            details.total +
            (locale === 'en' ? ' items · ' : ' 项 · ') +
            formatDaysValue(details.days) +
            (locale === 'en' ? ' days' : ' 人天')
          }
          onClose={() =>
            void setStatsQuery(
              { a: null, filter: null, completed: null, cursor: null, column: null },
              { scroll: false },
            )
          }
        >
          <StatsDetailPanel
            names={Object.fromEntries(
              analytics.members.filter((m) => m.assigneeId).map((m) => [m.assigneeId, m.displayName]),
            )}
            detailCardRef={detailCardRef}
            projectCode={project.code}
            projectArchived={project.archived}
            period={period}
            detailTitle={detailTitle}
            selectedMember={selectedMember}
            activeFilter={activeFilter}
            drilldownActive={drilldownActive}
            cursor={queryState.cursor}
            details={details}
            statusById={statusById}
            statsHref={statsHref}
            onItemLinkClick={handleDrawerLinkClick}
          />
        </DetailRail>
      )}
    </div>
  );
}
