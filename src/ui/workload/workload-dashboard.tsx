'use client';

import { Download } from 'lucide-react';
import Link from 'next/link';
import { TeamOverviewPanel } from './team-overview';
import type { TeamOverview } from '@/server/reporting/team-overview';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryStates } from 'nuqs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SaveCapacityConfigInput } from '@/actions/workload';
import type { ErrorCode, Id } from '@/shared/contracts';
import type { TeamWorkloadResult, WorkloadDrilldownItem } from '@/server/reporting/workload';
import type { ItemDetailPayload } from '@/server/work-items/detail';
import type { WorkItem, WorkItemEditPatch } from '@/shared/work-item-types';
import {
  BREAKDOWN_SLICE_COLORS,
  buildProjectStackedWorkloadOption,
  buildWorkloadDonutOption,
  formatDaysValue,
  type WorkloadChartProject,
} from '@/ui/charts/chart-options';
import { PROJECT_PALETTE, projectChartColors } from '@/ui/charts/project-colors';
import { EChart, type EChartDatumClick } from '@/ui/charts/echart';
import { formatShortWeekRange } from '@/ui/date/date-utils';

import { useLocale } from '@/ui/i18n/locale-context';
import { registerMultiProjectDetailPrefetchLoader } from '@/ui/item-detail/detail-prefetch';
import { ItemDetailDrawer } from '@/ui/item-detail/item-detail-drawer';
import {
  DRAWER_QUERY_OPTIONS,
  SERVER_QUERY_OPTIONS,
  workloadQueryParsers,
  serializeWorkloadQuery,
  type WorkloadAlertFilter,
} from '@/ui/workspace/query-parsers';
import { cn } from '@/lib/utils';
import { appCard, appCardHeader, appCardMeta, appCardTitle, wsBtn } from '@/ui/workspace/styles';
import { notifySuccess } from '@/ui/workspace/toast';
import { CapacityModal, type CapacityModalMember } from './capacity-modal';
import {
  wlDonutBody,
  wlDonutCard,
  wlDonutCenter,
  wlDonutChartWrap,
  wlDonutLegend,
  wlDonutLegendBtn,
  wlDonutLegendRow,
  wlEmptyBlock,
  wlShell,
} from './styles';
import { ITEM_TYPE_KEYS, type WorkloadQueryPatch, type WorkloadQueryState } from './workload-dashboard-shared';
import { WorkloadDrilldownPanel } from './workload-drilldown-panel';
import { WorkloadFilterCard } from './workload-filter-card';
import { WorkloadKpiSection } from './workload-kpi-section';
import { WeeklyHeatmap } from './weekly-heatmap';

export type { WorkloadAlertFilter, WorkloadQueryState };

type Props = {
  view: 'overview' | 'investment' | 'schedule';
  overview: TeamOverview | null;
  spikes: boolean;
  spikeCount: number;
  workload: TeamWorkloadResult;
  activeModalMembers: readonly CapacityModalMember[];
  queryState: WorkloadQueryState;
  effectiveMemberKey: string | null;
  drilldownItems: WorkloadDrilldownItem[];
  initialDrawerProjectId: Id | null;
  initialItemId: Id | null;
  initialDetail: ItemDetailPayload | null;
  saveCapacityAction: (input: SaveCapacityConfigInput) => Promise<{ ok: true } | { ok: false; error: string }>;
  loadDetailAction: (
    projectId: Id,
    itemId: Id,
  ) => Promise<{ ok: true; data: ItemDetailPayload } | { ok: false; code: ErrorCode }>;
  saveDetailAction: (
    projectId: Id,
    itemId: Id,
    version: number,
    raw: WorkItemEditPatch,
  ) => Promise<{ ok: true; item: WorkItem } | { ok: false; error: string }>;
  archiveDetailAction: (
    projectId: Id,
    itemId: Id,
    version: number,
    restore: boolean,
    statusId?: Id,
  ) => Promise<{ ok: true; item: WorkItem } | { ok: false; error: string }>;
};

export function WorkloadDashboard({
  view,
  overview,
  spikeCount,
  spikes,
  workload,
  activeModalMembers,
  queryState,
  effectiveMemberKey,
  drilldownItems,
  initialDrawerProjectId,
  initialItemId,
  initialDetail,
  saveCapacityAction,
  loadDetailAction,
  saveDetailAction,
  archiveDetailAction,
}: Props) {
  const search = useSearchParams();
  const router = useRouter();
  const en = useLocale().locale === 'en';
  function viewHref(next: string, spike = false) {
    const q = new URLSearchParams(search.toString());
    for (const key of [
      'member',
      'alert',
      'weekIdx',
      'status',
      'onlyOverloaded',
      'projectId',
      'spikes',
      'item',
      'drawerProject',
      'who',
      'person',
      'metric',
      'project',
      'group',
      'cell',
      'axis',
      'row',
      'column',
      'page',
      'order',
    ])
      q.delete(key);
    q.set('view', next);
    if (next === 'schedule' && queryState.status === 'open') q.set('status', 'open');
    if (spike) q.set('spikes', '1');
    return '/workload?' + q.toString();
  }

  const currentPeriod = new URLSearchParams(viewHref(view).split('?')[1]);
  currentPeriod.delete('month');
  currentPeriod.delete('week');
  const [workloadQuery, setWorkloadQuery] = useQueryStates(workloadQueryParsers, {
    ...SERVER_QUERY_OPTIONS,
    scroll: false,
  });
  const barExportRef = useRef<(() => void) | null>(null);
  const { t } = useLocale();

  const [capacityModalOpen, setCapacityModalOpen] = useState(false);

  useEffect(() => registerMultiProjectDetailPrefetchLoader(loadDetailAction), [loadDetailAction]);

  const navigate = useCallback(
    (patch: WorkloadQueryPatch) => {
      if (patch.alert || (patch.onlyOverloaded !== undefined && spikes)) {
        const q = new URLSearchParams(search.toString());
        q.set('view', 'schedule');
        q.delete('spikes');
        q.delete('member');
        q.delete('weekIdx');
        q.delete('projectId');
        if (patch.alert) q.set('alert', patch.alert);
        if (patch.onlyOverloaded) q.set('onlyOverloaded', '1');
        router.push('/workload?' + q.toString(), { scroll: false });
        return;
      }

      const nextPeriod = patch.period ?? queryState.period;
      const nextMonth = patch.month ?? queryState.month;
      const nextWeek = patch.week ?? queryState.week;
      const nextProjects = patch.projectsParam ?? queryState.projectsParam;
      const nextType = patch.type ?? queryState.type;
      const nextStatus = patch.status ?? queryState.status;
      const nextOnlyOverloaded = patch.onlyOverloaded ?? queryState.onlyOverloaded;
      const nextMember = patch.member !== undefined ? patch.member : queryState.member;
      const nextWeekIdx = patch.weekIdx !== undefined ? patch.weekIdx : queryState.weekIdx;
      const nextProjectId = patch.projectId !== undefined ? patch.projectId : queryState.projectId;
      const nextAlert = patch.alert !== undefined ? patch.alert : queryState.alert;

      const base = new URLSearchParams(search.toString());
      base.set('view', view === 'investment' && nextOnlyOverloaded ? 'overview' : view);
      for (const key of ['person', 'metric', 'project', 'column', 'page']) base.delete(key);
      router.push(
        serializeWorkloadQuery('/workload?' + base.toString(), {
          period: nextPeriod,
          month: nextPeriod === 'month' && nextMonth ? nextMonth : null,
          week: nextPeriod === 'week' && nextWeek ? nextWeek : null,
          projects: nextProjects,
          type: nextType,
          status: nextStatus,
          onlyOverloaded: nextOnlyOverloaded,
          alert: nextAlert,
          member: nextAlert ? null : nextMember,
          weekIdx: nextAlert || nextPeriod !== 'month' ? null : nextWeekIdx,
          projectId: nextAlert ? null : nextProjectId,
          item: null,
          drawerProject: null,
        }),
        { scroll: false },
      );
    },
    [queryState, view, spikes, router, search],
  );

  const projectColorMap = useMemo(() => projectChartColors(workload.visibleProjects), [workload.visibleProjects]);

  const chartProjects: WorkloadChartProject[] = useMemo(
    () =>
      workload.visibleProjects
        .filter((p) => workload.selectedProjectIds.includes(p.id))
        .map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          color: projectColorMap.get(p.id),
        })),
    [projectColorMap, workload.selectedProjectIds, workload.visibleProjects],
  );

  const stackedBarOption = useMemo(
    () =>
      buildProjectStackedWorkloadOption({
        t,
        members: workload.members,
        projects: chartProjects,
        companyStandardDays: workload.companyStandardDays,
      }),
    [chartProjects, t, workload.companyStandardDays, workload.members],
  );

  const projectDonutSlices = useMemo(
    () =>
      workload.projectBreakdown.map((p) => ({
        key: p.projectId,
        label: `${p.code} ${p.name}`,
        days: p.days,
        share: p.share,
        color: projectColorMap.get(p.projectId) ?? PROJECT_PALETTE[0],
      })),
    [projectColorMap, workload.projectBreakdown],
  );

  const projectDonutOption = useMemo(
    () => buildWorkloadDonutOption({ t, name: t('wl.dash.chart.byProject'), slices: projectDonutSlices }),
    [projectDonutSlices, t],
  );

  const typeDonutSlices = useMemo(
    () =>
      workload.typeBreakdown.map((ty) => ({
        key: ty.type,
        label: t(ITEM_TYPE_KEYS[ty.type]),
        days: ty.days,
        share: ty.share,
        color: BREAKDOWN_SLICE_COLORS[ty.type] ?? PROJECT_PALETTE[0],
      })),
    [t, workload.typeBreakdown],
  );

  const typeDonutOption = useMemo(
    () => buildWorkloadDonutOption({ t, name: t('wl.dash.chart.byType'), slices: typeDonutSlices }),
    [t, typeDonutSlices],
  );

  const requirementDeltaLabel = useMemo(() => {
    const req = workload.typeBreakdown.find((t) => t.type === 'requirement');
    if (!req || req.previousShare === null) return null;
    const diffPts = Math.round((req.share - req.previousShare) * 100);
    const prefix = t(workload.period === 'month' ? 'wl.dash.reqDelta.month' : 'wl.dash.reqDelta.week');
    if (diffPts === 0) return t('wl.dash.reqDelta.flat', { prefix });
    return t('wl.dash.reqDelta.pct', { prefix, pct: diffPts > 0 ? `+${diffPts}` : diffPts });
  }, [t, workload.period, workload.typeBreakdown]);

  const handleBarDatumClick = useCallback(
    (params: EChartDatumClick) => {
      const datum = params.data as { memberKey?: string; projectId?: Id } | undefined;
      if (!datum?.memberKey) return;
      navigate({
        member: datum.memberKey,
        projectId: datum.projectId ?? null,
        weekIdx: null,
        alert: null,
      });
    },
    [navigate],
  );

  const handleProjectDonutClick = useCallback(
    (params: EChartDatumClick) => {
      const datum = params.data as { key?: Id } | undefined;
      if (!datum?.key) return;
      navigate({
        projectId: datum.key,
        member: null,
        weekIdx: null,
        alert: null,
      });
    },
    [navigate],
  );

  const openDrawer = useCallback(
    (item: Pick<WorkloadDrilldownItem, 'id' | 'projectId'>) => {
      void setWorkloadQuery({ drawerProject: item.projectId, item: item.id }, DRAWER_QUERY_OPTIONS);
    },
    [setWorkloadQuery],
  );

  const activeDrawerProject = workloadQuery.drawerProject?.trim() || null;

  const boundLoadDetail = useCallback(
    (itemId: Id) => {
      if (!activeDrawerProject) return Promise.resolve({ ok: false as const, code: 'not_found' as const });
      return loadDetailAction(activeDrawerProject, itemId);
    },
    [activeDrawerProject, loadDetailAction],
  );

  const boundSaveDetail = useCallback(
    (itemId: Id, version: number, raw: WorkItemEditPatch) => {
      if (!activeDrawerProject) return Promise.resolve({ ok: false as const, error: t('wl.dash.projectInvisible') });
      return saveDetailAction(activeDrawerProject, itemId, version, raw);
    },
    [activeDrawerProject, saveDetailAction, t],
  );

  const boundArchiveDetail = useCallback(
    (itemId: Id, version: number, restore: boolean, statusId?: Id) => {
      if (!activeDrawerProject) return Promise.resolve({ ok: false as const, error: t('wl.dash.projectInvisible') });
      return archiveDetailAction(activeDrawerProject, itemId, version, restore, statusId);
    },
    [activeDrawerProject, archiveDetailAction, t],
  );

  const canOpenCapacityModal =
    workload.capacitySnapshot.canEditWorkspace || workload.capacitySnapshot.editableMemberIds.length > 0;

  const { kpis } = workload;
  const periodLabel =
    workload.period === 'month'
      ? workload.month
      : formatShortWeekRange(workload.range.startDate, workload.range.endDate);
  const barChartHeight = Math.max(220, workload.members.length * 44 + 72);

  const donutCenterLabel = 'text-[11px] text-muted-foreground';
  const donutCenterValue = 'text-[15px] font-bold text-foreground tabular-nums';
  const donutDot = 'size-[9px] shrink-0 rounded-[2px]';
  const donutName = 'min-w-0 flex-1 truncate';
  const donutPct = 'font-semibold whitespace-nowrap text-[var(--ws-text-secondary)] tabular-nums';

  return (
    <div className={wlShell}>
      {/* Page Title */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5">
        <div>
          <h1 className="m-0 text-[22px] leading-[1.3] font-semibold tracking-[-0.01em] text-foreground">
            {t('wl.dash.title')}
          </h1>
          <p className="mt-1 mb-0 text-[13px] text-[var(--ws-text-secondary)]">
            {workload.visibleProjects.length > 0
              ? t('wl.dash.subtitle.some', { n: workload.selectedProjectIds.length })
              : t('wl.dash.subtitle.none')}
          </p>
        </div>
      </div>

      <nav
        className="flex items-center gap-5 border-b border-border text-sm font-medium"
        aria-label={en ? 'Analysis' : '统计视角'}
      >
        {(['overview', 'schedule', 'investment'] as const).map((key, i) => (
          <Link
            key={key}
            className={cn(
              'border-b-2 px-1 pb-2 hover:text-primary',
              key === view ? 'border-primary text-primary' : 'border-transparent text-muted-foreground',
            )}
            aria-current={key === view ? 'page' : undefined}
            href={viewHref(key)}
          >
            {(en ? ['Overview', 'Schedule', 'Investment'] : ['综合概览', '人力排期', '投入分析'])[i]}
          </Link>
        ))}
        <Link href={'/workload?' + currentPeriod.toString()} className="ml-auto pb-2 text-xs text-primary">
          {en ? 'Current period' : '回到当期'}
        </Link>
        {workload.period === 'month' && (
          <Link
            href={viewHref('schedule', !spikes)}
            className={cn('pb-2 text-xs', spikeCount ? 'text-destructive' : 'text-muted-foreground')}
          >
            {spikes ? (en ? 'Show everyone' : '显示全部成员') : en ? 'Weekly overload' : '周撞期'} · {spikeCount}
          </Link>
        )}
      </nav>
      {workload.selectedProjectIds.length < workload.visibleProjects.length && (
        <div className="text-xs text-muted-foreground">
          {en ? 'Partial project load' : '仅显示所选项目占用，个人总负荷可能更高'}{' '}
          <Link className="text-primary" href={viewHref(view).replace(/([?&])projects=[^&]+/, '$1')}>
            {en ? 'All visible projects' : '恢复全部可见项目'}
          </Link>
        </div>
      )}
      <WorkloadFilterCard
        schedule={view === 'schedule'}
        workload={workload}
        periodLabel={periodLabel}
        navigate={navigate}
        canOpenCapacityModal={canOpenCapacityModal}
        onOpenCapacity={() => setCapacityModalOpen(true)}
      />

      {workload.visibleProjects.length === 0 ? (
        <section className={cn(appCard, 'flex flex-col items-center gap-2.5 px-6 py-9 text-center')}>
          <h2 className="m-0 text-[17px] font-semibold text-foreground">{t('wl.dash.empty.title')}</h2>
          <p className="m-0 max-w-[440px] text-[13px] text-[var(--ws-text-secondary)]">{t('wl.dash.empty.desc')}</p>
          <Link href="/projects" className={wsBtn({ variant: 'primary' })}>
            {t('wl.dash.empty.back')}
          </Link>
        </section>
      ) : (
        <>
          <WorkloadKpiSection workload={workload} alertFilter={queryState.alert} navigate={navigate} />

          {overview ? (
            <TeamOverviewPanel
              data={overview}
              investment={view === 'investment'}
              onOpen={openDrawer}
              onlyOverloaded={workload.onlyOverloaded}
            />
          ) : (
            <>
              {/* Asymmetric 65% / 35% Split */}
              <div className="grid grid-cols-[minmax(0,65fr)_minmax(300px,35fr)] items-start gap-4">
                <div className="flex min-w-0 flex-col gap-4">
                  {/* Chart 1: Project-stacked member workload ranking */}
                  <section className={cn(appCard, 'wl-chart-card min-w-0 max-w-full')}>
                    <header className={appCardHeader}>
                      <div>
                        <h2 className={appCardTitle}>{t('wl.dash.chart.rank')}</h2>
                      </div>
                      <button
                        type="button"
                        className={wsBtn(undefined, 'px-2.5 py-1 text-[12px]')}
                        disabled={workload.members.length === 0}
                        onClick={() => barExportRef.current?.()}
                      >
                        <Download size={14} strokeWidth={1.75} aria-hidden="true" />
                        {t('wl.dash.chart.export')}
                      </button>
                    </header>
                    <div className="max-h-[440px] overflow-y-auto px-4 pt-3 pb-4">
                      {workload.members.length === 0 ? (
                        <div className={wlEmptyBlock}>
                          {workload.onlyOverloaded ? t('wl.dash.chart.noOverloaded') : t('wl.dash.chart.noData')}
                        </div>
                      ) : (
                        <EChart
                          option={stackedBarOption}
                          height={barChartHeight}
                          ariaLabel={t('wl.dash.chart.rankAria')}
                          exportFilename={`team-workload-${workload.period === 'month' ? workload.month : workload.weekStart}`}
                          hideExportButton
                          exportTriggerRef={barExportRef}
                          onDatumClick={handleBarDatumClick}
                        />
                      )}
                    </div>
                  </section>

                  {/* Chart 2: W1-W5 Weekly Spike Heatmap (month view only) */}
                  {workload.period === 'month' && (
                    <WeeklyHeatmap
                      month={workload.month}
                      weekColumns={workload.weekColumns}
                      members={workload.members}
                      selectedMemberKey={effectiveMemberKey}
                      selectedWeekIdx={queryState.weekIdx}
                      onSelectCell={(memberKey, weekIndex) =>
                        navigate({ member: memberKey, weekIdx: weekIndex, projectId: null, alert: null })
                      }
                      onSelectMember={(memberKey) =>
                        navigate({ member: memberKey, weekIdx: null, projectId: null, alert: null })
                      }
                    />
                  )}

                  {/* Chart 3: 2-Column Donut Sub-Grid */}
                  <div className="grid grid-cols-2 gap-4">
                    {/* Project Breakdown Donut */}
                    <section className={cn(appCard, wlDonutCard)}>
                      <header className={appCardHeader}>
                        <h2 className={appCardTitle}>{t('wl.dash.chart.byProject')}</h2>
                        <span className={appCardMeta}>
                          {t(workload.period === 'month' ? 'wl.dash.chart.reviewMonth' : 'wl.dash.chart.reviewWeek')}
                        </span>
                      </header>
                      <div className={wlDonutBody}>
                        <div className={wlDonutChartWrap}>
                          <EChart
                            option={projectDonutOption}
                            height={168}
                            ariaLabel={t('wl.dash.chart.byProject')}
                            hideExportButton
                            onDatumClick={handleProjectDonutClick}
                          />
                          <div className={wlDonutCenter} aria-hidden="true">
                            <span className={donutCenterLabel}>{t('wl.dash.chart.total')}</span>
                            <span className={donutCenterValue}>
                              {t('wl.dash.chart.days', { days: formatDaysValue(kpis.totalScheduledDays) })}
                            </span>
                          </div>
                        </div>
                        <ul className={wlDonutLegend}>
                          {projectDonutSlices.length === 0 ? (
                            <li className="text-[13px] text-muted-foreground">{t('wl.dash.chart.noProjectDays')}</li>
                          ) : (
                            projectDonutSlices.map((slice) => (
                              <li key={slice.key}>
                                <button
                                  type="button"
                                  className={cn(
                                    wlDonutLegendBtn,
                                    queryState.projectId === slice.key &&
                                      'border-[var(--ws-status-started-border)] bg-accent',
                                  )}
                                  onClick={() =>
                                    navigate({ projectId: slice.key, member: null, weekIdx: null, alert: null })
                                  }
                                >
                                  <span className={donutDot} style={{ background: slice.color }} aria-hidden="true" />
                                  <span className={donutName}>{slice.label}</span>
                                  <span className={donutPct}>{Math.round(slice.share * 100)}%</span>
                                </button>
                              </li>
                            ))
                          )}
                        </ul>
                      </div>
                    </section>

                    {/* Type Breakdown Donut */}
                    <section className={cn(appCard, wlDonutCard)}>
                      <header className={appCardHeader}>
                        <h2 className={appCardTitle}>{t('wl.dash.chart.byType')}</h2>
                        {requirementDeltaLabel && (
                          <span className="text-[12px] font-semibold text-[var(--ws-status-completed-fg)]">
                            {requirementDeltaLabel}
                          </span>
                        )}
                      </header>
                      <div className={wlDonutBody}>
                        <div className={wlDonutChartWrap}>
                          <EChart
                            option={typeDonutOption}
                            height={168}
                            ariaLabel={t('wl.dash.chart.byType')}
                            hideExportButton
                          />
                          <div className={wlDonutCenter} aria-hidden="true">
                            <span className={donutCenterLabel}>{t('wl.dash.chart.scheduled')}</span>
                            <span className={donutCenterValue}>
                              {t('wl.dash.chart.days', { days: formatDaysValue(kpis.totalScheduledDays) })}
                            </span>
                          </div>
                        </div>
                        <ul className={wlDonutLegend}>
                          {typeDonutSlices.map((slice) => (
                            <li key={slice.key} className={wlDonutLegendRow}>
                              <span className={donutDot} style={{ background: slice.color }} aria-hidden="true" />
                              <span className={donutName}>{slice.label}</span>
                              <span className="text-[12px] whitespace-nowrap text-muted-foreground tabular-nums">
                                {t('wl.dash.chart.days', { days: formatDaysValue(slice.days) })}
                              </span>
                              <span className={donutPct}>{Math.round(slice.share * 100)}%</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </section>
                  </div>
                </div>

                <WorkloadDrilldownPanel
                  workload={workload}
                  queryState={queryState}
                  effectiveMemberKey={effectiveMemberKey}
                  drilldownItems={drilldownItems}
                  periodLabel={periodLabel}
                  navigate={navigate}
                  onOpenItem={openDrawer}
                />
              </div>
            </>
          )}
        </>
      )}

      {/* Capacity Settings Modal */}
      {canOpenCapacityModal && capacityModalOpen && (
        <CapacityModal
          key={`${workload.month}|open`}
          open={capacityModalOpen}
          month={workload.month}
          period={workload.period}
          snapshot={workload.capacitySnapshot}
          activeMembers={activeModalMembers}
          saveAction={saveCapacityAction}
          onClose={() => setCapacityModalOpen(false)}
          onSaved={() => {
            setCapacityModalOpen(false);
            notifySuccess(t('wl.dash.saved', { month: workload.month }));
            router.refresh();
          }}
        />
      )}

      {/* Cross-project Item Detail Drawer (keep mounted so dismissedInitialDetail survives close) */}
      <ItemDetailDrawer
        projectId={activeDrawerProject}
        initialItemId={activeDrawerProject === initialDrawerProjectId ? initialItemId : null}
        initialDetail={activeDrawerProject === initialDrawerProjectId ? initialDetail : null}
        loadDetailAction={boundLoadDetail}
        saveAction={boundSaveDetail}
        archiveAction={boundArchiveDetail}
      />
    </div>
  );
}
