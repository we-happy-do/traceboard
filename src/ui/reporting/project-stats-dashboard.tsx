'use client';

import { Download } from 'lucide-react';
import Link from 'next/link';
import { useQueryStates } from 'nuqs';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useOpenItemDrawer } from '@/ui/item-detail/item-detail-drawer';
import type { Id, Page, TypeFilter } from '@/shared/contracts';
import type {
  AnalyticsDrilldownItem,
  AnalyticsMemberRow,
  AnalyticsPeriod,
  AnalyticsUnit,
  DrilldownFilter,
  IterationAnalytics,
  StatusBreakdownSlice,
} from '@/server/reporting/analytics';
import type { Status } from '@/shared/work-item-types';
import {
  BREAKDOWN_SLICE_COLORS,
  buildBreakdownDonutOption,
  buildBurndownOption,
  buildBurnupOption,
  buildDailyTrendOption,
  buildMemberStackedBarOption,
  buildStatusDonutOption,
  formatDaysValue,
  STATUS_SLICE_COLORS,
} from '@/ui/charts/chart-options';
import { domainLabel } from '@/shared/i18n/domain';
import { useLocale } from '@/ui/i18n/locale-context';
import { PROJECT_PALETTE } from '@/ui/charts/project-colors';
import { EChart, type EChartDatumClick } from '@/ui/charts/echart';
import * as ws from '@/ui/workspace/styles';
import { cn } from '@/lib/utils';
import * as rs from './styles';
import { formatShortWeekRange, stepIsoDate, stepIsoMonth } from '@/ui/date/date-utils';
import { serializeStatsQuery, SERVER_QUERY_OPTIONS, statsQueryParsers } from '@/ui/workspace/query-parsers';
import { isPlainLeftClick, StatsAlertStrip } from './stats-alert-strip';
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
  project: { id: Id; code: string; name: string; archived?: boolean };
  analytics: IterationAnalytics;
  statuses: Status[];
  queryState: StatsQueryState;
  selectedMember: AnalyticsMemberRow | null;
  activeFilter: DrilldownFilter;
  drilldownActive: boolean;
  details: Page<AnalyticsDrilldownItem> | null;
};

type StatsQueryPatch = Partial<{
  type: TypeFilter;
  period: AnalyticsPeriod;
  month: string | null;
  week: string | null;
  unit: AnalyticsUnit | null;
  a: string | null;
  filter: DrilldownFilter | null;
  cursor: string | null;
  item: Id | null;
}>;

export function ProjectStatsDashboard({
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
  const [, setStatsQuery] = useQueryStates(statsQueryParsers, SERVER_QUERY_OPTIONS);
  const { handleLinkClick: handleDrawerLinkClick } = useOpenItemDrawer();
  const [progressTab, setProgressTab] = useState<'burndown' | 'burnup' | 'daily'>('burndown');
  const progressExportRef = useRef<(() => void) | null>(null);
  const detailCardRef = useRef<HTMLElement | null>(null);
  const scrollToDetailRef = useRef(false);

  const triggerDetailScroll = useCallback((alreadyActive: boolean) => {
    if (alreadyActive && detailCardRef.current) {
      detailCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      scrollToDetailRef.current = false;
      return;
    }
    scrollToDetailRef.current = true;
  }, []);

  const requestDetailScroll = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, alreadyActive: boolean) => {
      if (!isPlainLeftClick(event)) return;
      triggerDetailScroll(alreadyActive);
    },
    [triggerDetailScroll],
  );

  useEffect(() => {
    if (!scrollToDetailRef.current || !drilldownActive || !details) return;
    scrollToDetailRef.current = false;
    detailCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [drilldownActive, details, activeFilter, queryState.assigneeParam]);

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
      patch.filter !== undefined;
    const nextCursor = patch.cursor !== undefined ? patch.cursor : resetCursor ? null : (queryState.cursor ?? null);

    return serializeStatsQuery(basePath, {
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

  const statusDonutOption = useMemo(
    () => buildStatusDonutOption({ t, slices: analytics.statusBreakdown, unit }),
    [analytics.statusBreakdown, unit, t],
  );

  const breakdownDonutOption = useMemo(
    () => buildBreakdownDonutOption({ t, slices: analytics.typeBreakdown.slices, unit }),
    [analytics.typeBreakdown.slices, unit, t],
  );

  const memberBarOption = useMemo(
    () =>
      buildMemberStackedBarOption({
        t,
        members: analytics.members,
        unit,
        benchmarkCapacityDays: analytics.benchmarkCapacityDays,
      }),
    [analytics.benchmarkCapacityDays, analytics.members, unit, t],
  );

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

  const breakdownTotal = useMemo(
    () => analytics.typeBreakdown.slices.reduce((sum, s) => sum + (unit === 'days' ? s.days : s.count), 0),
    [analytics.typeBreakdown.slices, unit],
  );

  const handleStatusSliceClick = useCallback(
    (params: EChartDatumClick) => {
      const data = params.data as { key?: StatusBreakdownSlice['key'] } | undefined;
      if (!data?.key) return;
      const nextFilter: DrilldownFilter =
        data.key === 'completed' ? 'completed' : data.key === 'overdue' ? 'overdue' : 'open';
      triggerDetailScroll(drilldownActive && activeFilter === nextFilter && !selectedMember);
      void setStatsQuery(
        { a: null, filter: nextFilter, completed: null, cursor: null },
        { ...SERVER_QUERY_OPTIONS, scroll: false },
      );
    },
    [activeFilter, drilldownActive, selectedMember, setStatsQuery, triggerDetailScroll],
  );
  const handleMemberBarClick = useCallback(
    (params: EChartDatumClick) => {
      const data = params.data as { assigneeId?: Id | null } | undefined;
      if (!data || !('assigneeId' in data)) return;
      const key = data.assigneeId ?? 'unassigned';
      const alreadyActive =
        drilldownActive &&
        selectedMember !== null &&
        (selectedMember.assigneeId ?? 'unassigned') === key &&
        activeFilter === 'all';
      triggerDetailScroll(alreadyActive);
      void setStatsQuery(
        { a: key, filter: null, completed: null, cursor: null },
        { ...SERVER_QUERY_OPTIONS, scroll: false },
      );
    },
    [activeFilter, drilldownActive, selectedMember, setStatsQuery, triggerDetailScroll],
  );

  const statusFilterHref = (key: StatusBreakdownSlice['key']) => {
    const nextFilter: DrilldownFilter = key === 'completed' ? 'completed' : key === 'overdue' ? 'overdue' : 'open';
    return statsHref({ a: null, filter: nextFilter });
  };

  const activeMonth = range.month ?? iteration.startsOn.slice(0, 7);
  const activeWeekStart = range.weekStart ?? iteration.startsOn;
  const hasAlerts = alerts.unestimatedCount > 0 || alerts.unscheduledCount > 0;
  const defaultAlertFilter: DrilldownFilter = alerts.unestimatedCount > 0 ? 'unestimated' : 'unscheduled';

  const progressExportName = `${project.code}-${iteration.name}-${progressTab}`;
  const hasProgressData = progressTab === 'daily' ? analytics.dailyTrend.length > 0 : analytics.burndown.length > 0;
  const memberChartHeight = Math.max(190, analytics.members.length * 40 + 64);

  const filterLabel = t(STATS_FILTER_LABEL_KEYS[activeFilter]);
  const detailTitle = selectedMember
    ? t('ins.rep.detail.titleMemberFilter', {
        name: selectedMember.assigneeId === null ? t('wl.dash.item.unassigned') : selectedMember.displayName,
        filter: filterLabel,
      })
    : drilldownActive
      ? t('ins.rep.detail.titleFilter', { filter: filterLabel })
      : t('ins.rep.detail.memberTitle');

  return (
    <>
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
                    void setStatsQuery({ scope: queryState.scope, type: nextType, cursor: null }, SERVER_QUERY_OPTIONS);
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
              defaultAlertFilter={defaultAlertFilter}
              unestimatedHref={statsHref({ a: null, filter: 'unestimated' })}
              unscheduledHref={statsHref({ a: null, filter: 'unscheduled' })}
              defaultHref={statsHref({ a: null, filter: defaultAlertFilter })}
              archived={Boolean(project.archived)}
              isFilterActive={(filter) => drilldownActive && activeFilter === filter && !selectedMember}
              onSelectFilter={requestDetailScroll}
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
            <span className={cn(rs.reportKpiValue, 'text-primary')}>
              {unit === 'days' ? formatDaysValue(kpis.completedDays) : kpis.completedCount}
              <span className={rs.reportKpiUnit}>
                {unit === 'days' ? t('ins.rep.dash.unitDay') : t('ins.rep.dash.unitItem')}
              </span>
            </span>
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
                onClick={(event) =>
                  requestDetailScroll(event, drilldownActive && activeFilter === 'overdue' && !selectedMember)
                }
              >
                {t('ins.rep.dash.overdueBadge', { count: kpis.overdueCount })}
              </Link>
            )}
          </div>
          <div className={rs.reportKpiValueRow}>
            <span className={rs.reportKpiValue}>
              {unit === 'days' ? formatDaysValue(kpis.openDays) : kpis.openCount}
              <span className={rs.reportKpiUnit}>
                {unit === 'days' ? t('ins.rep.dash.unitDay') : t('ins.rep.dash.unitItem')}
              </span>
            </span>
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
            <span className={rs.reportKpiValue}>
              {unit === 'days' ? formatDaysValue(kpis.deliveredDays) : kpis.deliveredCount}
              <span className={rs.reportKpiUnit}>
                {unit === 'days' ? t('ins.rep.dash.unitDay') : t('ins.rep.dash.unitItem')}
              </span>
            </span>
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

      {/* 3. Core Charts Grid */}
      <section className="grid grid-cols-2 gap-4" aria-label={t('ins.rep.dash.chartsAria')}>
        {/* Card 1: Full-width Progress Curve */}
        <article className={cn(ws.appCard, rs.reportChartCard, 'col-span-full')}>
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
              height={260}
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

        {/* Card 2: Status Distribution Donut */}
        <article className={cn(ws.appCard, rs.reportChartCard)}>
          <div className={ws.appCardHeader}>
            <h2 className={ws.appCardTitle}>{t('ins.rep.dash.statusTitle')}</h2>
            <span className={ws.appCardMeta}>{t('ins.rep.dash.statusMeta')}</span>
          </div>
          <div className={cn(ws.appCardBody, rs.reportDonutLayout)}>
            <div className={rs.reportDonutBox}>
              <EChart
                option={statusDonutOption}
                height={176}
                ariaLabel={t('ins.rep.dash.statusDonutAria')}
                onDatumClick={handleStatusSliceClick}
              />
              <div className={rs.reportDonutCenter} aria-hidden="true">
                <span className={rs.reportDonutCenterValue}>{formatCompletionRate(primaryCompletionRate)}</span>
                <span className={rs.reportDonutCenterLabel}>{t('ins.rep.dash.completed')}</span>
              </div>
            </div>
            <ul className={rs.reportDonutLegend}>
              {analytics.statusBreakdown.map((slice) => (
                <li key={slice.key} className="min-w-0">
                  <Link href={statusFilterHref(slice.key)} className={rs.reportDonutLegendLink}>
                    <span className={rs.reportLegendLeft}>
                      <span
                        className={rs.reportLegendDot}
                        style={{ backgroundColor: STATUS_SLICE_COLORS[slice.key] }}
                        aria-hidden="true"
                      />
                      <span className={rs.reportLegendName}>{domainLabel(slice.label, locale)}</span>
                    </span>
                    <span
                      className={rs.reportLegendVal}
                      data-danger={slice.key === 'overdue' && slice.count > 0 ? 'true' : undefined}
                    >
                      {t('ins.rep.dash.legendVal', { days: formatDaysValue(slice.days), count: slice.count })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </article>

        {/* Card 3: Effort / Type or Priority Breakdown Donut */}
        <article className={cn(ws.appCard, rs.reportChartCard)}>
          <div className={ws.appCardHeader}>
            <h2 className={ws.appCardTitle}>
              {analytics.typeBreakdown.mode === 'type'
                ? t('ins.rep.dash.breakdownByType')
                : t('ins.rep.dash.breakdownByPriority')}
            </h2>
            <span className={ws.appCardMeta}>
              {unit === 'days' ? t('ins.rep.dash.shareByDays') : t('ins.rep.dash.shareByCount')}
            </span>
          </div>
          <div className={cn(ws.appCardBody, rs.reportDonutLayout)}>
            <div className={rs.reportDonutBox}>
              <EChart
                option={breakdownDonutOption}
                height={176}
                ariaLabel={
                  analytics.typeBreakdown.mode === 'type'
                    ? t('ins.rep.dash.typeDonutAria')
                    : t('ins.rep.dash.priorityDonutAria')
                }
              />
              <div className={rs.reportDonutCenter} aria-hidden="true">
                <span className={rs.reportDonutCenterValue}>
                  {unit === 'days' ? formatDaysValue(breakdownTotal) : Math.round(breakdownTotal)}
                </span>
                <span className={rs.reportDonutCenterLabel}>
                  {unit === 'days' ? t('ins.rep.dash.totalDaysLabel') : t('ins.rep.dash.totalItemsLabel')}
                </span>
              </div>
            </div>
            <ul className={rs.reportDonutLegend}>
              {analytics.typeBreakdown.slices.map((slice, idx) => {
                const sliceVal = unit === 'days' ? slice.days : slice.count;
                const pct =
                  breakdownTotal > 0 && Number.isFinite(sliceVal)
                    ? `${Math.round((sliceVal / breakdownTotal) * 100)}%`
                    : '0%';
                const color = BREAKDOWN_SLICE_COLORS[slice.key] ?? PROJECT_PALETTE[idx % PROJECT_PALETTE.length];
                return (
                  <li key={slice.key} className="min-w-0">
                    <div className={rs.reportDonutLegendRow}>
                      <span className={rs.reportLegendLeft}>
                        <span className={rs.reportLegendDot} style={{ backgroundColor: color }} aria-hidden="true" />
                        <span className={rs.reportLegendName}>
                          {domainLabel(slice.label, locale)} {pct}
                        </span>
                      </span>
                      <span className={rs.reportLegendVal}>
                        {unit === 'days'
                          ? t('ins.rep.dash.valDays', { days: formatDaysValue(slice.days) })
                          : t('ins.rep.dash.valItems', { count: slice.count })}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </article>

        {/* Card 4: Full-width Member Stacked Bar */}
        <article className={cn(ws.appCard, rs.reportChartCard, 'col-span-full')}>
          <div className={ws.appCardHeader}>
            <h2 className={ws.appCardTitle}>{t('ins.rep.dash.memberBarTitle')}</h2>
            <span className={ws.appCardMeta}>
              {unit === 'days'
                ? t('ins.rep.dash.memberBarMetaDays', { days: formatDaysValue(analytics.benchmarkCapacityDays) })
                : t('ins.rep.dash.memberBarMeta')}
            </span>
          </div>
          <div className={ws.appCardBody}>
            {analytics.members.length > 0 ? (
              <EChart
                option={memberBarOption}
                height={memberChartHeight}
                ariaLabel={t('ins.rep.dash.memberBarAria')}
                onDatumClick={handleMemberBarClick}
              />
            ) : (
              <p className={rs.reportEmptyText}>{t('ins.rep.dash.memberBarEmpty')}</p>
            )}
          </div>
        </article>
      </section>

      {/* 4. Master-Detail Split: Member Table & Drilldown */}
      <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(300px,1fr)] items-start gap-4 [&>*]:min-w-0 [&>*]:max-w-full">
        <section className={ws.appCard}>
          <div className={ws.appCardHeader}>
            <h2 className={ws.appCardTitle}>{t('ins.rep.dash.memberTableTitle')}</h2>
            <span className={ws.appCardMeta}>{t('ins.rep.dash.memberCount', { count: analytics.members.length })}</span>
          </div>
          <div className={ws.wsScrollX}>
            <table className={cn(ws.appTable, 'min-w-[600px]')}>
              <thead>
                <tr>
                  <th>{t('ins.rep.dash.thAssignee')}</th>
                  <th className={rs.reportNumCol}>{t('ins.rep.dash.thLoad')}</th>
                  <th className={rs.reportNumCol}>{t('ins.rep.dash.thCompleted')}</th>
                  <th className={rs.reportNumCol}>{t('ins.rep.dash.thOpen')}</th>
                  <th className={rs.reportNumCol}>{t('ins.rep.dash.thTotal')}</th>
                  <th>{t('ins.rep.dash.thRate')}</th>
                </tr>
              </thead>
              <tbody>
                {analytics.members.length ? (
                  analytics.members.map((m) => {
                    const key = m.assigneeId ?? 'unassigned';
                    const isSelected = selectedMember !== null && selectedMember.assigneeId === m.assigneeId;
                    const ratePercent =
                      m.rate === null || !Number.isFinite(m.rate) ? 0 : Math.min(100, Math.max(0, m.rate * 100));
                    const initial =
                      m.assigneeId === null
                        ? '—'
                        : (Array.from(
                            (m.assigneeId === null ? t('wl.dash.item.unassigned') : m.displayName).trim(),
                          )[0] ?? '—');

                    let loadText = '—';
                    let loadTone: 'overloaded' | 'healthy' | 'available' | 'muted' = 'muted';
                    if (m.capacityDays !== null) {
                      if (m.status === 'overloaded') {
                        loadTone = 'overloaded';
                        loadText =
                          m.loadRate === null || !Number.isFinite(m.loadRate)
                            ? t('ins.rep.dash.overLimit')
                            : `${Math.round(m.loadRate * 100)}%`;
                      } else if (m.capacityDays === 0 && m.assignedDays === 0) {
                        loadTone = 'available';
                        loadText = t('ins.rep.dash.onLeave');
                      } else if (m.loadRate !== null && Number.isFinite(m.loadRate)) {
                        loadTone = m.status === 'healthy' ? 'healthy' : 'available';
                        loadText = `${Math.round(m.loadRate * 100)}%`;
                      }
                    }

                    return (
                      <tr
                        key={key}
                        data-selected={isSelected ? 'true' : undefined}
                        className={isSelected ? 'bg-accent' : undefined}
                      >
                        <th scope="row" className={isSelected ? 'shadow-[var(--ws-shadow-primary-inset)]' : undefined}>
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={cn(
                                rs.reportAvatar,
                                isSelected && 'border-primary bg-primary text-primary-foreground',
                              )}
                              aria-hidden="true"
                              data-unassigned={m.assigneeId === null ? 'true' : undefined}
                              data-inactive={!m.active ? 'true' : undefined}
                            >
                              {initial}
                            </span>
                            <span className="font-medium whitespace-nowrap text-foreground">
                              {m.assigneeId === null ? t('wl.dash.item.unassigned') : m.displayName}
                              {!m.active && t('ins.rep.dash.inactive')}
                            </span>
                          </div>
                        </th>
                        <td className={rs.reportNumCol}>
                          <span className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                            <span className="text-[13px] font-medium text-foreground">
                              {t('ins.rep.dash.assignedDays', { value: formatDaysValue(m.assignedDays) })}
                            </span>
                            <span className={rs.reportLoadRate} data-tone={loadTone}>
                              {loadText}
                            </span>
                          </span>
                        </td>
                        <td className={rs.reportNumCol}>
                          <Link href={statsHref({ a: key, filter: 'completed' })} className={rs.reportCountLink}>
                            {m.completed}
                          </Link>
                        </td>
                        <td className={rs.reportNumCol}>
                          <Link href={statsHref({ a: key, filter: 'open' })} className={rs.reportCountLink}>
                            {m.open}
                          </Link>
                        </td>
                        <td className={rs.reportNumCol}>
                          <Link href={statsHref({ a: key, filter: 'all' })} className={rs.reportCountLink}>
                            {m.total}
                          </Link>
                        </td>
                        <td>
                          <div className="flex min-w-[132px] items-center gap-2.5">
                            <div className={cn(rs.reportProgress, 'w-[72px] shrink-0')} aria-hidden="true">
                              <div className={rs.reportProgressFill} style={{ width: `${ratePercent}%` }} />
                            </div>
                            <span className="text-[13px] font-medium whitespace-nowrap text-foreground tabular-nums">
                              {formatCompletionRate(m.rate)}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="!px-3.5 !py-6 !text-center text-muted-foreground">
                      {t('ins.rep.dash.memberEmpty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <StatsDetailPanel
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
      </div>
    </>
  );
}
