import { teamCell, buildInvestmentMatrix } from './investment';
import type { Actor, Id } from '@/shared/contracts';
import { db } from '../db';
import { eventSelect, type EventRow } from '../work-items/events';
import { computePeriodDelivered } from './burndown';
import { round2 } from './interpolation';
import { monthBounds, previousMonth, previousWeek, todayInTimezone, dateRangeToUtcBounds } from './timezone';
import { getTeamWorkload, listWorkloadDrilldownItems } from './workload';

type Input = NonNullable<Parameters<typeof getTeamWorkload>[1]>;
type CompletionEvent = EventRow & {
  title: string;
  currentName: string | null;
  number: number;
  parentId: Id | null;
  estimateDays: string | null;
  completedName: string | null;
  hasChildren: boolean;
};
export type TeamOverview = Awaited<ReturnType<typeof getTeamOverview>>;
export async function getTeamOverview(actor: Actor, input: Input, member?: string | null, dimension?: string) {
  const workload = await getTeamWorkload(actor, { ...input, onlyOverloaded: false, statusScope: 'active' });
  const {
    selectedProjectIds: ids,
    range,
    timezone: tz,
    period,
    type,
    month,
    weekStart,
    companyStandardDays,
  } = workload;
  const today = todayInTimezone(tz, input.now ?? new Date());
  const prev = previousMonth(month);
  const lastWeek = previousWeek(weekStart);
  const months = [month];
  if (member) while (months.length < 6) months.unshift(previousMonth(months[0]).month);
  const previousStart = period === 'month' ? prev.monthStart : lastWeek.weekStart;
  const previousEnd = period === 'month' ? prev.monthEnd : lastWeek.weekEnd;
  const from = member ? months[0] + '-01' : previousStart;
  const { fromUtc, toUtc } = dateRangeToUtcBounds(
    from,
    member && monthBounds(month).monthEnd > range.endDate ? monthBounds(month).monthEnd : range.endDate,
    tz,
  );
  const [planned, events] = ids.length
    ? await Promise.all([
        listWorkloadDrilldownItems(actor, { ...input, rawDays: true, projectIds: ids, statusScope: 'active' }),
        db
          .query<CompletionEvent>(
            `select ${eventSelect},w.title,w.number,current_owner.display_name as "currentName",w.parent_id as "parentId",w.estimate_days as "estimateDays",a.display_name as "completedName",
 exists(select 1 from work_items child where child.project_id=w.project_id and child.parent_id=w.id and child.archived_at is null) as "hasChildren"
 from work_item_events e join work_items w on w.project_id=e.project_id and w.id=e.item_id
 left join accounts current_owner on current_owner.id=w.assignee_id
 left join accounts a on a.id::text=e.after_snapshot->>'assigneeId'
 where e.project_id=any($1::uuid[]) and e.occurred_at >= $2 and e.occurred_at < $3
 and e.item_id in (select item_id from work_item_events where project_id=any($1::uuid[]) and occurred_at >= $2 and occurred_at < $3 and (kind='created' or (kind='status' and after_snapshot->>'statusCategory'='completed')))`,
            [ids, fromUtc, toUtc],
          )
          .then((r) => r.rows),
      ])
    : [[], [] as CompletionEvent[]];
  const meta = new Map(
    events.map((e) => [
      e.itemId,
      { parentId: e.parentId, estimateDays: e.estimateDays === null ? null : Number(e.estimateDays) },
    ]),
  );
  const suppressedParentIds = new Set(events.filter((e) => e.hasChildren).map((e) => e.itemId));
  const names = new Map(events.map((e) => [e.after.assigneeId, e.completedName]));
  const items = new Map(events.map((e) => [e.itemId, e]));
  const replay = (startDate: string, endDate: string) =>
    computePeriodDelivered({
      events,
      itemMeta: meta,
      suppressedParentIds,
      startDate,
      endDate,
      today,
      tz,
      type,
      scopeMatcher: () => true,
    });
  const delivered = replay(range.startDate, range.endDate);
  const previous = replay(previousStart, previousEnd);
  const deliveries = delivered.rows.map((row) => {
    const e = items.get(row.itemId)!;
    return {
      ...row,
      id: e.itemId,
      projectId: e.projectId,
      title: e.title,
      estimateDays: e.estimateDays,
      currentName: e.currentName,
      completedName: names.get(row.assigneeId),
      number: e.number,
    };
  });
  const roster = [...workload.members];
  const emptyWeeks = workload.weekColumns.map((bucket) => ({
    weekIndex: bucket.index,
    label: bucket.label,
    clippedStart: bucket.clippedStart,
    clippedEnd: bucket.clippedEnd,
    workdaysInMonth: bucket.workdaysInMonth,
    assignedDays: 0,
    capacityDays: null,
    loadRate: null,
    status: null,
  }));
  for (const { assigneeId } of deliveries) {
    if (roster.some((m) => m.assigneeId === assigneeId)) continue;
    roster.push({
      assigneeId,
      displayName: assigneeId === null ? '未分配' : (names.get(assigneeId) ?? '—'),
      active: false,
      assignedDays: 0,
      capacityDays: null,
      capacityNote: '',
      hasPersonalOverride: false,
      loadRate: null,
      status: null,
      byProject: {},
      weeks: emptyWeeks,
      itemCount: 0,
    });
  }
  const rows = roster.map((m) => {
    const owned = planned.filter((i) => i.assigneeId === m.assigneeId);
    const open = owned.filter((i) => i.statusCategory !== 'completed');
    const late = open.filter((i) => i.dueDate && i.dueDate < today);
    const done = deliveries.filter((i) => i.assigneeId === m.assigneeId);
    const completed = owned.length - open.length;
    return {
      ...m,
      total: owned.length,
      open: open.length,
      completed,
      rate: owned.length ? completed / owned.length : null,
      openDays: round2(open.reduce((n, i) => n + i.periodDays, 0)),
      overdue: late.length,
      overdueDays: round2(late.reduce((n, i) => n + i.periodDays, 0)),
      deliveredDays: round2(done.reduce((n, i) => n + i.days, 0)),
      deliveredCount: done.length,
      previousDeliveredDays: round2(
        previous.rows.reduce((n, i) => n + (i.assigneeId === m.assigneeId ? i.days : 0), 0),
      ),
    };
  });
  const projects = workload.visibleProjects
    .filter((p) => ids.includes(p.id))
    .map((p) => {
      const days = workload.projectBreakdown.find((b) => b.projectId === p.id)?.days ?? 0;
      const people = new Set(planned.filter((i) => i.projectId === p.id && i.assigneeId).map((i) => i.assigneeId)).size;
      const deliveredDays = round2(deliveries.reduce((n, d) => n + (d.projectId === p.id ? d.days : 0), 0));
      return {
        projectId: p.id,
        name: p.name,
        code: p.code,
        days,
        people,
        deliveredDays,
        fte: companyStandardDays ? round2(days / companyStandardDays) : null,
      };
    })
    .sort((a, b) => b.days - a.days);
  const spikes = rows.filter((m) => m.weeks.some((w) => w.status === 'overloaded')).map((m) => m.assigneeId);
  const history = member
    ? months.map((m) => {
        const { monthStart, monthEnd } = monthBounds(m);
        return {
          month: m,
          days: round2(
            replay(monthStart, monthEnd).rows.reduce(
              (n, d) => n + ((d.assigneeId ?? 'unassigned') === member ? d.days : 0),
              0,
            ),
          ),
        };
      })
    : [];
  const axis = dimension === 'priority' || dimension === 'projectType' || dimension === 'type' ? dimension : 'project';
  const matrix = buildInvestmentMatrix(
    planned.map((i) => teamCell(i, axis)),
    'days',
  );
  return {
    matrix,
    axis,
    workload,
    planned,
    deliveries,
    rows,
    projects,
    spikes,
    daily: delivered.daily,
    deliveredDays: delivered.deliveredDays,
    previousDays: previous.deliveredDays,
    today,
    history,
  };
}
