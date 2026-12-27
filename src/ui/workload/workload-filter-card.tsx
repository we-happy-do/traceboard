'use client';

import { ArrowLeft, ArrowRight, Calendar, ChevronDown, Settings } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Id, TypeFilter } from '@/shared/contracts';
import type { TeamWorkloadResult } from '@/server/reporting/workload';
import { formatDaysValue } from '@/ui/charts/chart-options';
import { stepIsoDate, stepIsoMonth } from '@/ui/date/date-utils';
import { useLocale } from '@/ui/i18n/locale-context';
import { cn } from '@/lib/utils';
import { appCard, appSelect, reportSegment, reportSegmentBtn, wsBtn, wsProjectCode } from '@/ui/workspace/styles';
import { TYPE_OPTION_KEYS, type WorkloadNavigate } from './workload-dashboard-shared';
import { wlLinkBtn, wlStepperBtn } from './styles';

type Props = {
  schedule: boolean;
  workload: TeamWorkloadResult;
  periodLabel: string;
  navigate: WorkloadNavigate;
  canOpenCapacityModal: boolean;
  onOpenCapacity: () => void;
};

export function WorkloadFilterCard({
  schedule,
  workload,
  periodLabel,
  navigate,
  canOpenCapacityModal,
  onOpenCapacity,
}: Props) {
  const { t } = useLocale();
  const [projectPopoverOpen, setProjectPopoverOpen] = useState(false);
  const [projectDraft, setProjectDraft] = useState<Id[]>(workload.selectedProjectIds);
  const { kpis } = workload;

  const allProjectsSelected =
    workload.visibleProjects.length > 0 && workload.selectedProjectIds.length === workload.visibleProjects.length;

  const projectButtonLabel = useMemo(() => {
    if (workload.visibleProjects.length === 0) return t('wl.dash.filter.projNone');
    if (allProjectsSelected) return t('wl.dash.filter.projAll', { n: workload.visibleProjects.length });
    if (workload.selectedProjectIds.length === 1) {
      const only = workload.visibleProjects.find((p) => p.id === workload.selectedProjectIds[0]);
      return only ? t('wl.dash.filter.projOne', { code: only.code }) : t('wl.dash.filter.projOneFallback');
    }
    return t('wl.dash.filter.projSome', {
      n: workload.selectedProjectIds.length,
      total: workload.visibleProjects.length,
    });
  }, [allProjectsSelected, t, workload.selectedProjectIds, workload.visibleProjects]);

  const applyProjectFilter = () => {
    const nextIds =
      projectDraft.length === 0 || projectDraft.length === workload.visibleProjects.length ? [] : projectDraft;
    setProjectPopoverOpen(false);
    navigate({ projectsParam: nextIds, projectId: null });
  };

  const isMonth = workload.period === 'month';

  return (
    <div role="region" aria-label={t('wl.dash.filter.region')}>
      <section className={cn(appCard, 'overflow-visible py-1')} aria-label={t('wl.dash.filter.section')}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2.5 gap-y-2">
            <div className={reportSegment} role="group" aria-label={t('wl.dash.filter.periodGroup')}>
              <button
                type="button"
                className={reportSegmentBtn}
                data-active={isMonth ? 'true' : undefined}
                aria-pressed={isMonth}
                onClick={() => navigate({ period: 'month', weekIdx: null })}
              >
                {t('wl.dash.filter.month')}
              </button>
              <button
                type="button"
                className={reportSegmentBtn}
                data-active={workload.period === 'week' ? 'true' : undefined}
                aria-pressed={workload.period === 'week'}
                onClick={() => navigate({ period: 'week', weekIdx: null })}
              >
                {t('wl.dash.filter.week')}
              </button>
            </div>

            <div
              className="inline-flex max-w-full items-center gap-0.5 rounded-[var(--ws-radius-sm)] border border-border bg-card p-0.5"
              aria-label={t('wl.dash.filter.stepper')}
            >
              <button
                type="button"
                className={wlStepperBtn}
                onClick={() =>
                  isMonth
                    ? navigate({ month: stepIsoMonth(workload.month, -1), weekIdx: null })
                    : navigate({ week: stepIsoDate(workload.weekStart, -7), weekIdx: null })
                }
              >
                <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                {t(isMonth ? 'wl.dash.filter.prevMonth' : 'wl.dash.filter.prevWeek')}
              </button>
              <span className="wl-stepper-label inline-flex items-center gap-1.5 px-2 text-[12px] font-semibold whitespace-nowrap text-foreground tabular-nums">
                <Calendar size={14} strokeWidth={1.75} aria-hidden="true" />
                {t('wl.dash.filter.periodStd', {
                  period: periodLabel,
                  days: formatDaysValue(workload.companyStandardDays),
                })}
              </span>
              <button
                type="button"
                className={wlStepperBtn}
                onClick={() =>
                  isMonth
                    ? navigate({ month: stepIsoMonth(workload.month, 1), weekIdx: null })
                    : navigate({ week: stepIsoDate(workload.weekStart, 7), weekIdx: null })
                }
              >
                {t(isMonth ? 'wl.dash.filter.nextMonth' : 'wl.dash.filter.nextWeek')}
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            {/* Project multi-select popover */}
            <Popover
              open={projectPopoverOpen}
              onOpenChange={(nextOpen) => {
                if (nextOpen) setProjectDraft(workload.selectedProjectIds);
                setProjectPopoverOpen(nextOpen);
              }}
            >
              <PopoverTrigger
                type="button"
                className={wsBtn(undefined, 'inline-flex items-center gap-1.5 text-[13px]')}
                disabled={workload.visibleProjects.length === 0}
              >
                <span>{projectButtonLabel}</span>
                <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
              </PopoverTrigger>
              <PopoverContent
                align="start"
                aria-label={t('wl.dash.filter.projAria')}
                className="flex w-[280px] flex-col gap-2.5 px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[var(--ws-text-secondary)]">
                    {t('wl.dash.filter.projTitle')}
                  </span>
                  <button
                    type="button"
                    className={wlLinkBtn}
                    onClick={() => setProjectDraft(workload.visibleProjects.map((p) => p.id))}
                  >
                    {t('wl.dash.filter.selectAll')}
                  </button>
                </div>
                <div className="flex max-h-[220px] flex-col gap-1.5 overflow-y-auto">
                  {workload.visibleProjects.map((proj) => {
                    const checked = projectDraft.includes(proj.id);
                    return (
                      <label
                        key={proj.id}
                        className="flex cursor-pointer items-center gap-2 rounded-[var(--ws-radius-sm)] px-1.5 py-1 text-[13px] text-foreground hover:bg-muted"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setProjectDraft((prev) =>
                              e.target.checked ? [...prev, proj.id] : prev.filter((id) => id !== proj.id),
                            );
                          }}
                        />
                        <span className={wsProjectCode}>{proj.code}</span>
                        <span className="truncate">{proj.name}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-border pt-2">
                  <button type="button" className={wsBtn()} onClick={() => setProjectPopoverOpen(false)}>
                    {t('wl.dash.filter.cancel')}
                  </button>
                  <button type="button" className={wsBtn({ variant: 'primary' })} onClick={applyProjectFilter}>
                    {t('wl.dash.filter.apply')}
                  </button>
                </div>
              </PopoverContent>
            </Popover>

            {/* Type select */}
            <label className="inline-flex min-w-0 max-w-full items-center gap-1.5">
              <span className="text-[12px] font-semibold whitespace-nowrap text-[var(--ws-text-secondary)]">
                {t('wl.dash.filter.typeLabel')}
              </span>
              <select
                className={cn(appSelect, 'h-8 min-w-[144px] max-w-full text-[13px] leading-[1.45]')}
                aria-label={t('wl.dash.filter.typeAria')}
                value={workload.type}
                onChange={(e) => navigate({ type: e.target.value as TypeFilter })}
              >
                {TYPE_OPTION_KEYS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.key)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex min-w-0 max-w-full flex-auto flex-wrap items-center gap-x-2.5 gap-y-2">
            {schedule && (
              <div className={reportSegment} role="group" aria-label={t('wl.dash.filter.statusGroup')}>
                <button
                  type="button"
                  className={reportSegmentBtn}
                  data-active={workload.statusScope === 'active' ? 'true' : undefined}
                  aria-pressed={workload.statusScope === 'active'}
                  onClick={() => navigate({ status: 'active' })}
                >
                  {t('wl.dash.filter.withDone')}
                </button>
                <button
                  type="button"
                  className={reportSegmentBtn}
                  data-active={workload.statusScope === 'open' ? 'true' : undefined}
                  aria-pressed={workload.statusScope === 'open'}
                  onClick={() => navigate({ status: 'open' })}
                >
                  {t('wl.dash.filter.openOnly')}
                </button>
              </div>
            )}

            {schedule && (
              <button
                type="button"
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-danger-border bg-danger-surface px-3 text-[12px] font-semibold whitespace-nowrap text-destructive hover:brightness-97',
                  workload.onlyOverloaded && 'border-destructive bg-destructive text-destructive-foreground',
                )}
                aria-pressed={workload.onlyOverloaded}
                onClick={() => navigate({ onlyOverloaded: !workload.onlyOverloaded, member: null, weekIdx: null })}
              >
                <span className="size-[7px] rounded-full bg-current" aria-hidden="true" />
                <span>{t('wl.dash.filter.onlyOverloaded', { n: kpis.overloadedCount })}</span>
              </button>
            )}
            {canOpenCapacityModal && (
              <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center gap-x-2.5 gap-y-2">
                <button
                  type="button"
                  className={wsBtn()}
                  title={!isMonth ? t('wl.dash.filter.capacityTitle', { month: workload.month }) : undefined}
                  onClick={onOpenCapacity}
                >
                  <Settings size={14} strokeWidth={1.75} aria-hidden="true" />
                  {!isMonth
                    ? t('wl.dash.filter.capacityMonth', { month: workload.month })
                    : t('wl.dash.filter.capacity')}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
