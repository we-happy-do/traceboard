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
import { buildProjectStackedWorkloadOption, type WorkloadChartProject } from '@/ui/charts/chart-options';
import { projectChartColors } from '@/ui/charts/project-colors';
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
import { appCard, appCardHeader, appCardTitle, wsBtn } from '@/ui/workspace/styles';
import { notifySuccess } from '@/ui/workspace/toast';
import { CapacityModal, type CapacityModalMember } from './capacity-modal';
import { wlEmptyBlock, wlShell } from './styles';
import { type WorkloadQueryPatch, type WorkloadQueryState } from './workload-dashboard-shared';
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
    if (next !== 'overview') q.delete('who');
    if (next !== 'investment') q.delete('share');
    if (view === 'overview' && next === 'schedule' && !spike && search.get('who')) {
      q.set('member', search.get('who')!);
    }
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
      base.set('view', view);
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

  const periodLabel =
    workload.period === 'month'
      ? workload.month
      : formatShortWeekRange(workload.range.startDate, workload.range.endDate);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const primaryView = view === 'investment' ? 'investment' : 'overview';
  const barChartHeight = Math.max(220, workload.members.length * 44 + 72);

  const railOpen = Boolean(overview && search.get('metric'));

  return (
    <div className={cn(wlShell, view === 'overview' && 'gap-3', railOpen && 'min-[1600px]:pr-[456px]')}>
      {/* Page Title */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5">
        <div className="flex flex-wrap items-baseline gap-x-4">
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
        {(['overview', 'investment'] as const).map((key, i) => (
          <Link
            key={key}
            className={cn(
              'border-b-2 px-1 pb-2 hover:text-primary',
              key === primaryView ? 'border-primary text-primary' : 'border-transparent text-muted-foreground',
            )}
            aria-current={key === primaryView ? 'page' : undefined}
            href={viewHref(key)}
          >
            {(en ? ['Members & schedule', 'Project allocation'] : ['成员与排期', '项目投入'])[i]}
          </Link>
        ))}
        <Link href={'/workload?' + currentPeriod.toString()} className="ml-auto pb-2 text-xs text-primary">
          {en ? 'Current period' : '回到当期'}
        </Link>
        {view === 'schedule' && workload.period === 'month' && (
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
        canOpenCapacityModal={view !== 'investment' && canOpenCapacityModal}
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
          {view !== 'investment' && (
            <WorkloadKpiSection
              home={
                view === 'overview' && overview
                  ? {
                      days: overview.deliveredDays,
                      previous: overview.previousDays,
                      count: overview.deliveries.length,
                      deliveredHref: viewHref('overview') + '&metric=delivered',
                      spikeCount,
                      spikesHref: viewHref('schedule', true),
                    }
                  : undefined
              }
              workload={workload}
              alertFilter={queryState.alert}
              navigate={navigate}
            />
          )}

          {overview ? (
            <TeamOverviewPanel
              data={overview}
              scheduleHref={viewHref('schedule')}
              investment={view === 'investment'}
              onOpen={openDrawer}
              onlyOverloaded={workload.onlyOverloaded}
            />
          ) : (
            <>
              <Link
                href={viewHref('overview')}
                className="justify-self-start text-sm font-medium text-primary hover:underline"
              >
                {en ? '← Back to members' : '← 返回成员表'}
              </Link>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(320px,30%)] items-start gap-4">
                <div className="flex min-w-0 flex-col gap-4">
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

                  <details
                    key={workload.period}
                    open={workload.period === 'week'}
                    onToggle={(e) => setBreakdownOpen(e.currentTarget.open)}
                  >
                    <summary className="cursor-pointer border-t border-border px-4 py-3 text-sm font-semibold hover:text-primary">
                      {en ? 'Schedule by project' : '按项目查看排期'}
                    </summary>
                    {(breakdownOpen || workload.period === 'week') && (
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
                    )}
                  </details>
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
