import { z } from 'zod';
import {
  DomainError,
  idSchema,
  parse,
  typeFilterSchema,
  type Actor,
  type Id,
  type ItemType,
  type Page,
  type Priority,
  type TypeFilter,
} from '@/shared/contracts';
import { digestScope, makeCursor, parseCursor } from '../cursor';
import { db } from '../db';
import { LOCAL_ADMIN_LOGIN, requireProject } from '../projects/access';
import { eventSelect, type EventRow, type ItemSnapshot } from '../work-items/events';
import { toWorkItem, workItemFrom, workItemSelect, type WorkItem, type WorkItemRow } from '../work-items/types';
import {
  computeIterationBurndown,
  computePeriodDelivered,
  type BurndownItemMeta,
  type BurndownPoint,
  type DailyTrendPoint,
} from './burndown';
import {
  classifyLoadStatus,
  computeIterationCapacityDays,
  computeWeekPeriodCapacity,
  type LoadStatus,
  type MonthCapacityLookup,
} from './capacity-math';
import { buildIterationWaveQueryPlan, loadProjectCapacityResolver } from './workload-cache';
import { effectiveEstimate, evaluateIterationItems } from './iteration-items';
import { countWeekdays, round2 } from './interpolation';
import { reportingPageSize } from './queries';
import {
  dateRangeToUtcBounds,
  isoWeekBounds,
  monthBounds,
  previousMonth,
  previousWeek,
  resolveTimezone,
  todayInTimezone,
} from './timezone';

export type AnalyticsPeriod = 'iteration' | 'month' | 'week';
export type AnalyticsUnit = 'days' | 'count';
export type DrilldownFilter =
  | 'all'
  | 'completed'
  | 'open'
  | 'started-normal'
  | 'unstarted-normal'
  | 'delivered'
  | 'overdue'
  | 'unscheduled'
  | 'unestimated';

export type CapacityResolver = {
  defaultMonthlyDays: number;
  defaultWeeklyDays: number;
  lookupForMember: (userId: Id) => MonthCapacityLookup;
  lookupCompany: MonthCapacityLookup;
};

export const defaultCapacityResolver: CapacityResolver = {
  defaultMonthlyDays: 21,
  defaultWeeklyDays: 5,
  lookupForMember: () => () => ({ effectiveDays: 21, hasOverride: false }),
  lookupCompany: () => ({ effectiveDays: 21, hasOverride: false }),
};

export type AnalyticsRange = {
  startDate: string;
  endDate: string;
  label: string;
  month: string | null;
  weekStart: string | null;
  previousRange: { startDate: string; endDate: string; label: string } | null;
};

export type AnalyticsKpis = {
  plannedDays: number;
  completedDays: number;
  openDays: number;
  overdueDays: number;
  totalCount: number;
  completedCount: number;
  openCount: number;
  overdueCount: number;
  completionRateDays: number | null;
  completionRateCount: number | null;
  deliveredDays: number;
  deliveredCount: number;
  previousDeliveredDays: number | null;
  previousDeliveredCount: number | null;
};

export type AnalyticsAlerts = {
  unestimatedCount: number;
  unscheduledCount: number;
  unscheduledDays: number;
};

export type StatusBreakdownSlice = {
  key: 'completed' | 'started' | 'unstarted' | 'overdue';
  label: string;
  count: number;
  days: number;
};

export type TypeBreakdownSlice = {
  key: string;
  label: string;
  count: number;
  days: number;
};

export type AnalyticsMemberRow = {
  assigneeId: Id | null;
  displayName: string;
  active: boolean;
  total: number;
  completed: number;
  open: number;
  started: number;
  unstarted: number;
  overdue: number;
  overdueDays: number;
  deliveredDays: number;
  deliveredCount: number;
  previousDeliveredDays: number | null;
  rate: number | null;
  assignedDays: number;
  completedDays: number;
  startedDays: number;
  unstartedDays: number;
  openDays: number;
  capacityDays: number | null;
  loadRate: number | null;
  status: LoadStatus | null;
};

export type IterationAnalytics = {
  projectId: Id;
  iteration: { id: Id; name: string; startsOn: string; endsOn: string };
  period: AnalyticsPeriod;
  type: TypeFilter;
  effectiveUnit: AnalyticsUnit;
  autoFallbackToCount: boolean;
  tz: string;
  today: string;
  range: AnalyticsRange;
  benchmarkCapacityDays: number;
  remainingWorkdays: number;
  requiredDailyBurnDays: number | null;
  requiredDailyBurnCount: number | null;
  kpis: AnalyticsKpis;
  alerts: AnalyticsAlerts;
  statusBreakdown: StatusBreakdownSlice[];
  typeBreakdown: {
    mode: 'type' | 'priority';
    slices: TypeBreakdownSlice[];
  };
  burndown: BurndownPoint[];
  dailyTrend: DailyTrendPoint[];
  members: AnalyticsMemberRow[];
};

export type AnalyticsDrilldownItem = WorkItem & {
  completionDate?: string;
  completedById?: Id | null;
  allocatedDays: number;
  suppressedByChildren: boolean;
  childCount: number;
  isOverdue: boolean;
};

const periodSchema = z.enum(['iteration', 'month', 'week']);
const unitSchema = z.enum(['days', 'count']);
const drilldownFilterSchema = z.enum([
  'all',
  'completed',
  'open',
  'started-normal',
  'unstarted-normal',
  'delivered',
  'overdue',
  'unscheduled',
  'unestimated',
]);

const analyticsInputSchema = z.object({
  period: periodSchema.optional(),
  month: z.string().optional(),
  week: z.string().optional(),
  type: typeFilterSchema.optional(),
  unit: unitSchema.optional(),
  tz: z.string().optional(),
});

const drilldownInputSchema = z.object({
  period: periodSchema.optional(),
  month: z.string().optional(),
  week: z.string().optional(),
  type: typeFilterSchema.optional(),
  assigneeId: idSchema.nullable().optional(),
  filter: drilldownFilterSchema.optional(),
  tz: z.string().optional(),
  cursor: z.string().optional(),
});

const drilldownAnchor = z.object({
  number: z.number().int().min(1).max(2_147_483_647),
  id: idSchema,
});

const TYPE_LABELS: Record<ItemType, string> = {
  requirement: '需求',
  task: '任务',
  defect: '缺陷',
};

const PRIORITY_LABELS: Record<Priority, string> = {
  urgent: '紧急',
  high: '高',
  normal: '普通',
  low: '低',
};

type IterationMetaRow = {
  id: Id;
  name: string;
  startsOn: string;
  endsOn: string;
};

type ProjectMemberRow = { userId: Id; displayName: string; active: boolean; assignable: boolean };

type ItemMetaRow = {
  id: Id;
  parentId: Id | null;
  estimateDays: string | number | null;
};

function resolvePeriodRange(
  period: AnalyticsPeriod,
  iteration: IterationMetaRow,
  today: string,
  requestedMonth?: string,
  requestedWeek?: string,
): AnalyticsRange {
  if (period === 'iteration') {
    return {
      startDate: iteration.startsOn,
      endDate: iteration.endsOn,
      label: iteration.name,
      month: null,
      weekStart: null,
      previousRange: null,
    };
  }

  if (period === 'month') {
    const defaultMonth = today > iteration.endsOn ? iteration.endsOn.slice(0, 7) : today.slice(0, 7);
    const resolvedMonth = requestedMonth?.trim() || defaultMonth;
    const { monthStart, monthEnd } = monthBounds(resolvedMonth);
    const prev = previousMonth(resolvedMonth);
    return {
      startDate: monthStart,
      endDate: monthEnd,
      label: resolvedMonth,
      month: resolvedMonth,
      weekStart: null,
      previousRange: {
        startDate: prev.monthStart,
        endDate: prev.monthEnd,
        label: prev.month,
      },
    };
  }

  const defaultWeekAnchor = today > iteration.endsOn ? iteration.endsOn : today;
  const { weekStart, weekEnd } = isoWeekBounds(requestedWeek?.trim() || defaultWeekAnchor);
  const prev = previousWeek(weekStart);
  return {
    startDate: weekStart,
    endDate: weekEnd,
    label: `${weekStart} ~ ${weekEnd}`,
    month: null,
    weekStart,
    previousRange: {
      startDate: prev.weekStart,
      endDate: prev.weekEnd,
      label: `${prev.weekStart} ~ ${prev.weekEnd}`,
    },
  };
}

function computeCapacityForPeriod(
  period: AnalyticsPeriod,
  range: AnalyticsRange,
  iteration: IterationMetaRow,
  defaultWeeklyDays: number,
  lookup: MonthCapacityLookup,
): number {
  if (period === 'month') {
    const resolved = lookup(range.month!);
    return Number.isFinite(resolved.effectiveDays) && resolved.effectiveDays >= 0 ? resolved.effectiveDays : 0;
  }
  if (period === 'week') {
    return computeWeekPeriodCapacity(range.startDate, range.endDate, defaultWeeklyDays, lookup);
  }
  return computeIterationCapacityDays(iteration.startsOn, iteration.endsOn, lookup);
}

function queryIterationMeta(projectId: Id, iterationId: Id) {
  return db.query<IterationMetaRow>(
    `select id, name, starts_on::text as "startsOn", ends_on::text as "endsOn" from iterations where project_id=$1 and id=$2`,
    [projectId, iterationId],
  );
}

function queryIterationItems(projectId: Id, iterationId: Id) {
  return db.query<WorkItemRow>(
    `select ${workItemSelect} from ${workItemFrom} where w.project_id=$1 and w.iteration_id=$2 and w.archived_at is null order by w.number asc, w.id asc`,
    [projectId, iterationId],
  );
}

export async function getIterationAnalytics(
  ...args: Parameters<typeof getIterationReport>
): Promise<IterationAnalytics> {
  return (await getIterationReport(...args)).analytics;
}
export async function getIterationReport(
  actor: Actor,
  projectId: Id,
  iterationId: Id,
  raw?: {
    period?: AnalyticsPeriod;
    month?: string;
    week?: string;
    type?: TypeFilter;
    unit?: AnalyticsUnit;
    tz?: string;
    now?: Date;
    capacityResolver?: CapacityResolver;
  },
) {
  const input = parse(analyticsInputSchema, raw ?? {});
  const period: AnalyticsPeriod = input.period ?? 'iteration';
  const type: TypeFilter = input.type ?? 'task';
  const tz = resolveTimezone(input.tz);
  const today = todayInTimezone(tz, raw?.now ?? new Date());

  await requireProject(actor, projectId, 'read');
  if (!idSchema.safeParse(iterationId).success) throw new DomainError('not_found');

  const wavePlan = buildIterationWaveQueryPlan(projectId, iterationId, period, today, input.month, input.week);

  const [iterRes, itemsRes, membersRes, metaRes, allEventsRes, resolver] = await Promise.all([
    queryIterationMeta(projectId, iterationId),
    queryIterationItems(projectId, iterationId),
    db.query<ProjectMemberRow>(
      `select a.id as "userId", a.display_name as "displayName", (m.exited_at is null and a.disabled_at is null) as active, (a.login <> $2) as assignable
       from project_members m join accounts a on a.id=m.user_id where m.project_id=$1 order by active desc, a.display_name asc, a.id asc`,
      [projectId, LOCAL_ADMIN_LOGIN],
    ),
    db.query<ItemMetaRow>(
      `select id, parent_id as "parentId", estimate_days as "estimateDays" from work_items where project_id=$1`,
      [projectId],
    ),
    db.query<EventRow>(
      `select ${eventSelect} from work_item_events e
       join iterations i on i.project_id=e.project_id and i.id=$2
       where e.project_id=$1 and e.occurred_at < ((${wavePlan.eventsUpperDateSql} + interval '2 days') at time zone 'UTC')
       order by e.occurred_at asc, e.id asc`,
      wavePlan.eventsParams,
    ),
    raw?.capacityResolver
      ? Promise.resolve(raw.capacityResolver)
      : loadProjectCapacityResolver(projectId, iterationId, wavePlan.capacityScope),
  ]);

  const iteration = iterRes.rows[0];
  if (!iteration) throw new DomainError('not_found');
  const items = itemsRes.rows.map(toWorkItem);
  const range = resolvePeriodRange(period, iteration, today, input.month, input.week);

  const maxEndDate = iteration.endsOn > range.endDate ? iteration.endsOn : range.endDate;
  const { toUtc } = dateRangeToUtcBounds(maxEndDate, maxEndDate, tz);
  const toUtcMs = toUtc.getTime();
  const eventsRes = { rows: allEventsRes.rows.filter((e) => e.occurredAt.getTime() < toUtcMs) };

  const { evaluated: fullScope } = evaluateIterationItems(items, period, range, today);
  const evaluated = fullScope.filter((e) => type === 'all' || e.item.type === type);

  const hasAnyEstimate = evaluated.some((e) => !e.suppressedByChildren && e.item.estimateDays !== null);
  const effectiveUnit: AnalyticsUnit = input.unit ?? (hasAnyEstimate ? 'days' : 'count');
  const autoFallbackToCount = input.unit === undefined && !hasAnyEstimate;

  let plannedDaysRaw = 0;
  let completedDaysRaw = 0;
  let overdueDaysRaw = 0;
  let totalCount = 0;
  let completedCount = 0;
  let overdueCount = 0;

  let unestimatedCount = 0;
  let unscheduledCount = 0;
  let unscheduledDaysRaw = 0;

  const statusBuckets = {
    completed: { count: 0, daysRaw: 0 },
    started: { count: 0, daysRaw: 0 },
    unstarted: { count: 0, daysRaw: 0 },
    overdue: { count: 0, daysRaw: 0 },
  };

  const breakdownMode: 'type' | 'priority' = type === 'all' ? 'type' : 'priority';
  const breakdownKeys: readonly string[] =
    breakdownMode === 'type'
      ? (['requirement', 'task', 'defect'] as const)
      : (['urgent', 'high', 'normal', 'low'] as const);
  const breakdownBuckets = new Map<string, { count: number; daysRaw: number }>(
    breakdownKeys.map((k) => [k, { count: 0, daysRaw: 0 }]),
  );

  type MemberAccum = {
    total: number;
    completed: number;
    started: number;
    unstarted: number;
    overdue: number;
    overdueDays: number;
    deliveredDays: number;
    deliveredCount: number;
    previousDeliveredDays: number | null;
    assignedDaysRaw: number;
    completedDaysRaw: number;
    startedDaysRaw: number;
    unstartedDaysRaw: number;
  };
  const emptyAccum = (): MemberAccum => ({
    total: 0,
    completed: 0,
    started: 0,
    unstarted: 0,
    overdue: 0,
    overdueDays: 0,
    deliveredDays: 0,
    deliveredCount: 0,
    previousDeliveredDays: range.previousRange ? 0 : null,
    assignedDaysRaw: 0,
    completedDaysRaw: 0,
    startedDaysRaw: 0,
    unstartedDaysRaw: 0,
  });

  const byAssignee = new Map<Id | null, MemberAccum>();

  for (const entry of evaluated) {
    if (!entry.suppressedByChildren && entry.isUnscheduled) {
      unscheduledCount += 1;
      unscheduledDaysRaw += effectiveEstimate(entry.item.estimateDays);
    }
    if (entry.isUnestimated) {
      unestimatedCount += 1;
    }

    if (!entry.included) continue;

    const { item, allocatedDays, isOverdue } = entry;
    totalCount += 1;
    plannedDaysRaw += allocatedDays;

    if (item.statusCategory === 'completed') {
      completedCount += 1;
      completedDaysRaw += allocatedDays;
      statusBuckets.completed.count += 1;
      statusBuckets.completed.daysRaw += allocatedDays;
    } else if (isOverdue) {
      overdueCount += 1;
      overdueDaysRaw += allocatedDays;
      statusBuckets.overdue.count += 1;
      statusBuckets.overdue.daysRaw += allocatedDays;
    } else if (item.statusCategory === 'started') {
      statusBuckets.started.count += 1;
      statusBuckets.started.daysRaw += allocatedDays;
    } else {
      statusBuckets.unstarted.count += 1;
      statusBuckets.unstarted.daysRaw += allocatedDays;
    }

    const bkKey = breakdownMode === 'type' ? item.type : item.priority;
    const bk = breakdownBuckets.get(bkKey);
    if (bk) {
      bk.count += 1;
      bk.daysRaw += allocatedDays;
    }

    let acc = byAssignee.get(item.assigneeId);
    if (!acc) {
      acc = emptyAccum();
      byAssignee.set(item.assigneeId, acc);
    }
    acc.total += 1;
    acc.assignedDaysRaw += allocatedDays;
    if (item.statusCategory === 'completed') {
      acc.completed += 1;
      acc.completedDaysRaw += allocatedDays;
    } else if (item.statusCategory === 'started') {
      acc.started += 1;
      acc.startedDaysRaw += allocatedDays;
    } else {
      acc.unstarted += 1;
      acc.unstartedDaysRaw += allocatedDays;
    }
    if (isOverdue) {
      acc.overdue += 1;
      acc.overdueDays += allocatedDays;
    }
  }

  const itemMeta = new Map<Id, BurndownItemMeta>();
  for (const row of metaRes.rows) {
    itemMeta.set(row.id, {
      parentId: row.parentId,
      estimateDays: row.estimateDays === null ? null : Number(row.estimateDays),
    });
  }

  const scopeMatcher = (snap: ItemSnapshot) =>
    snap.scope.kind === 'iteration' && snap.scope.iterationId === iterationId;

  const burndown = computeIterationBurndown({
    startsOn: iteration.startsOn,
    endsOn: iteration.endsOn,
    today,
    tz,
    iterationId,
    type,
    events: eventsRes.rows,
    itemMeta,
  });

  const delivered = computePeriodDelivered({
    startDate: range.startDate,
    endDate: range.endDate,
    today,
    tz,
    scopeMatcher,
    type,
    events: eventsRes.rows,
    itemMeta,
  });

  function addDelivery(result: ReturnType<typeof computePeriodDelivered>, previous = false) {
    for (const row of result.rows) {
      const acc = byAssignee.get(row.assigneeId) ?? emptyAccum();
      if (previous) acc.previousDeliveredDays = round2((acc.previousDeliveredDays ?? 0) + row.days);
      else {
        acc.deliveredCount++;
        acc.deliveredDays = round2(acc.deliveredDays + row.days);
      }
      byAssignee.set(row.assigneeId, acc);
    }
  }
  addDelivery(delivered);
  let previousDeliveredDays: number | null = null;
  let previousDeliveredCount: number | null = null;
  if (range.previousRange) {
    const prevDelivered = computePeriodDelivered({
      startDate: range.previousRange.startDate,
      endDate: range.previousRange.endDate,
      today,
      tz,
      scopeMatcher,
      type,
      events: eventsRes.rows,
      itemMeta,
    });
    addDelivery(prevDelivered, true);
    previousDeliveredDays = prevDelivered.deliveredDays;
    previousDeliveredCount = prevDelivered.deliveredCount;
  }

  const plannedDays = round2(plannedDaysRaw);
  const completedDays = round2(completedDaysRaw);
  const openDays = round2(plannedDays - completedDays);
  const overdueDays = round2(overdueDaysRaw);
  const openCount = totalCount - completedCount;

  const remainingWorkdays =
    today > iteration.endsOn
      ? 0
      : countWeekdays(today > iteration.startsOn ? today : iteration.startsOn, iteration.endsOn);
  const requiredDailyBurnDays = remainingWorkdays > 0 ? round2(openDays / remainingWorkdays) : null;
  const requiredDailyBurnCount = remainingWorkdays > 0 ? round2(openCount / remainingWorkdays) : null;

  const benchmarkCapacityDays = round2(
    computeCapacityForPeriod(period, range, iteration, resolver.defaultWeeklyDays, resolver.lookupCompany),
  );

  const members: AnalyticsMemberRow[] = [];
  const missingEstimates = new Set(
    evaluated.filter((e) => e.included && e.isUnestimated).map((e) => e.item.assigneeId),
  );

  for (const member of membersRes.rows) {
    const acc = byAssignee.get(member.userId) ?? emptyAccum();
    if ((!member.active || !member.assignable) && acc.total === 0 && !acc.deliveredCount) continue;

    const assignedDays = round2(acc.assignedDaysRaw);
    const mCompletedDays = round2(acc.completedDaysRaw);
    const mStartedDays = round2(acc.startedDaysRaw);
    const mUnstartedDays = round2(acc.unstartedDaysRaw);
    const mOpenDays = round2(assignedDays - mCompletedDays);

    let capacityDays: number | null = null;
    let loadRate: number | null = null;
    let status: LoadStatus | null = null;

    if (member.active && member.assignable) {
      const rawCap = computeCapacityForPeriod(
        period,
        range,
        iteration,
        resolver.defaultWeeklyDays,
        resolver.lookupForMember(member.userId),
      );
      capacityDays = round2(rawCap);
      const classified = classifyLoadStatus(assignedDays, capacityDays, missingEstimates.has(member.userId));
      loadRate = classified.loadRate;
      status = classified.status;
    }

    members.push({
      assigneeId: member.userId,
      displayName: member.displayName,
      active: member.active,
      total: acc.total,
      completed: acc.completed,
      open: acc.total - acc.completed,
      started: acc.started,
      unstarted: acc.unstarted,
      overdue: acc.overdue,
      overdueDays: round2(acc.overdueDays),
      deliveredCount: acc.deliveredCount,
      deliveredDays: acc.deliveredDays,
      previousDeliveredDays: acc.previousDeliveredDays,
      rate: acc.total > 0 ? acc.completed / acc.total : null,
      assignedDays,
      completedDays: mCompletedDays,
      startedDays: mStartedDays,
      unstartedDays: mUnstartedDays,
      openDays: mOpenDays,
      capacityDays,
      loadRate,
      status,
    });
  }

  const unassignedAcc = byAssignee.get(null);
  if (unassignedAcc && (unassignedAcc.total > 0 || unassignedAcc.deliveredCount > 0)) {
    const assignedDays = round2(unassignedAcc.assignedDaysRaw);
    const mCompletedDays = round2(unassignedAcc.completedDaysRaw);
    members.push({
      assigneeId: null,
      displayName: '未分配',
      active: true,
      total: unassignedAcc.total,
      completed: unassignedAcc.completed,
      open: unassignedAcc.total - unassignedAcc.completed,
      started: unassignedAcc.started,
      unstarted: unassignedAcc.unstarted,
      overdue: unassignedAcc.overdue,
      overdueDays: round2(unassignedAcc.overdueDays),
      deliveredCount: unassignedAcc.deliveredCount,
      deliveredDays: unassignedAcc.deliveredDays,
      previousDeliveredDays: unassignedAcc.previousDeliveredDays,
      rate: unassignedAcc.total > 0 ? unassignedAcc.completed / unassignedAcc.total : null,
      assignedDays,
      completedDays: mCompletedDays,
      startedDays: round2(unassignedAcc.startedDaysRaw),
      unstartedDays: round2(unassignedAcc.unstartedDaysRaw),
      openDays: round2(assignedDays - mCompletedDays),
      capacityDays: null,
      loadRate: null,
      status: null,
    });
  }

  const statusBreakdown: StatusBreakdownSlice[] = [
    {
      key: 'completed',
      label: '已完成',
      count: statusBuckets.completed.count,
      days: round2(statusBuckets.completed.daysRaw),
    },
    {
      key: 'started',
      label: '进行中',
      count: statusBuckets.started.count,
      days: round2(statusBuckets.started.daysRaw),
    },
    {
      key: 'unstarted',
      label: '未开始',
      count: statusBuckets.unstarted.count,
      days: round2(statusBuckets.unstarted.daysRaw),
    },
    {
      key: 'overdue',
      label: '已逾期',
      count: statusBuckets.overdue.count,
      days: round2(statusBuckets.overdue.daysRaw),
    },
  ];

  const typeBreakdownSlices: TypeBreakdownSlice[] = breakdownKeys.map((key) => {
    const bucket = breakdownBuckets.get(key)!;
    const label = breakdownMode === 'type' ? TYPE_LABELS[key as ItemType] : PRIORITY_LABELS[key as Priority];
    return {
      key,
      label,
      count: bucket.count,
      days: round2(bucket.daysRaw),
    };
  });

  const analytics: IterationAnalytics = {
    projectId,
    iteration,
    period,
    type,
    effectiveUnit,
    autoFallbackToCount,
    tz,
    today,
    range,
    benchmarkCapacityDays,
    remainingWorkdays,
    requiredDailyBurnDays,
    requiredDailyBurnCount,
    kpis: {
      plannedDays,
      completedDays,
      openDays,
      overdueDays,
      totalCount,
      completedCount,
      openCount,
      overdueCount,
      completionRateDays: plannedDays > 0 ? completedDays / plannedDays : null,
      completionRateCount: totalCount > 0 ? completedCount / totalCount : null,
      deliveredDays: delivered.deliveredDays,
      deliveredCount: delivered.deliveredCount,
      previousDeliveredDays,
      previousDeliveredCount,
    },
    alerts: {
      unestimatedCount,
      unscheduledCount,
      unscheduledDays: round2(unscheduledDaysRaw),
    },
    statusBreakdown,
    typeBreakdown: {
      mode: breakdownMode,
      slices: typeBreakdownSlices,
    },
    burndown,
    dailyTrend: delivered.daily,
    members,
  };
  return { analytics, evaluated, deliveries: delivered.rows };
}

export async function listAnalyticsDrilldownItems(
  actor: Actor,
  projectId: Id,
  iterationId: Id,
  raw: {
    period?: AnalyticsPeriod;
    month?: string;
    week?: string;
    type?: TypeFilter;
    assigneeId?: Id | null;
    filter?: DrilldownFilter;
    tz?: string;
    now?: Date;
    cursor?: string;
  },
) {
  const report = await getIterationReport(actor, projectId, iterationId, raw);
  return getReportDetails(report, raw);
}
export type AnalyticsDetails = Page<AnalyticsDrilldownItem> & { total: number; days: number };
export async function getReportDetails(
  { analytics, evaluated, deliveries }: Awaited<ReturnType<typeof getIterationReport>>,
  raw: Parameters<typeof listAnalyticsDrilldownItems>[3],
  selection?: ReadonlySet<Id>,
): Promise<AnalyticsDetails> {
  const { range, period, type, projectId, iteration } = analytics;
  const iterationId = iteration.id;
  const input = parse(drilldownInputSchema, raw);

  const filter = input.filter ?? 'all';
  const deliveryMap = new Map(deliveries.map((row) => [row.itemId, row]));
  let total = 0,
    days = 0;
  const assigneeScopeKey =
    input.assigneeId === undefined ? 'any' : input.assigneeId === null ? 'unassigned' : input.assigneeId;
  const context = digestScope(
    'analytics-drilldown',
    projectId,
    iterationId,
    period,
    range.startDate,
    range.endDate,
    type,
    assigneeScopeKey,
    filter,
    ...(selection ? [[...selection].join(',')] : []),
  );
  const previous = parseCursor(input.cursor, context, drilldownAnchor);

  const matched: AnalyticsDrilldownItem[] = [];
  // 回看历史窗口时，当前迭代查询可能不含期末后移走或归档的交付。
  const scopeEntries = [...evaluated];
  if (filter === 'delivered') {
    const present = new Set(evaluated.map((e) => e.item.id));
    const missing = deliveries.filter((d) => !present.has(d.itemId)).map((d) => d.itemId);
    if (missing.length) {
      const extra = await db.query<WorkItemRow>(
        `select ${workItemSelect} from ${workItemFrom} where w.project_id=$1 and w.id=any($2::uuid[])`,
        [projectId, missing],
      );
      scopeEntries.push(
        ...extra.rows.map((row) => {
          const item = toWorkItem(row);
          return {
            item,
            suppressedByChildren: false,
            childCount: 0,
            included: false,
            allocatedDays: 0,
            isOverdue: false,
            isUnscheduled: item.startDate === null && item.dueDate === null,
            isUnestimated: false,
          };
        }),
      );
      scopeEntries.sort((a, b) => a.item.number - b.item.number);
    }
  }
  for (const entry of scopeEntries) {
    if (selection && !selection.has(entry.item.id)) continue;
    const delivery = filter === 'delivered' ? deliveryMap.get(entry.item.id) : undefined;
    if (
      input.assigneeId !== undefined &&
      (delivery ? delivery.assigneeId : entry.item.assigneeId) !== input.assigneeId
    ) {
      continue;
    }

    let passes = false;
    switch (filter) {
      case 'all':
        passes = entry.included;
        break;
      case 'completed':
        passes = entry.included && entry.item.statusCategory === 'completed';
        break;
      case 'open':
        passes = entry.included && entry.item.statusCategory !== 'completed';
        break;
      case 'started-normal':
      case 'unstarted-normal':
        passes =
          entry.included &&
          !entry.isOverdue &&
          entry.item.statusCategory === (filter === 'started-normal' ? 'started' : 'unstarted');
        break;
      case 'delivered':
        passes = !!delivery;
        break;
      case 'overdue':
        passes = entry.included && entry.isOverdue;
        break;
      case 'unscheduled':
        passes = !entry.suppressedByChildren && entry.isUnscheduled;
        break;
      case 'unestimated':
        passes = entry.isUnestimated;
        break;
    }

    if (!passes) continue;
    const allocated =
      delivery?.days ?? (filter === 'unscheduled' ? effectiveEstimate(entry.item.estimateDays) : entry.allocatedDays);
    total++;
    days += allocated;

    if (
      previous &&
      (entry.item.number < previous.number || (entry.item.number === previous.number && entry.item.id <= previous.id))
    ) {
      continue;
    }

    matched.push({
      ...entry.item,
      completionDate: delivery?.completionDate,
      completedById: delivery?.assigneeId,
      allocatedDays: round2(allocated),
      suppressedByChildren: delivery ? delivery.suppressedByChildren : entry.suppressedByChildren,
      childCount: delivery ? delivery.childCount : entry.childCount,
      isOverdue: delivery ? false : entry.isOverdue,
    });
  }

  const pageItems = matched.slice(0, reportingPageSize);
  const last = pageItems.at(-1);
  return {
    total,
    days: round2(days),
    items: pageItems,
    nextCursor:
      last && matched.length > reportingPageSize ? makeCursor(context, { number: last.number, id: last.id }) : null,
  };
}
