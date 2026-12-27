import type { Id } from '@/shared/contracts';
import type { WorkItem } from '../work-items/types';
import type { AnalyticsPeriod, AnalyticsRange } from './analytics';
import { computeSuppressedParentIds, interpolateEstimateDays } from './interpolation';
export function effectiveEstimate(estimateDays: number | null): number {
  return estimateDays !== null && Number.isFinite(estimateDays) && estimateDays > 0 ? estimateDays : 0;
}

export type EvaluatedItem = {
  item: WorkItem;
  suppressedByChildren: boolean;
  childCount: number;
  included: boolean;
  allocatedDays: number;
  isOverdue: boolean;
  isUnscheduled: boolean;
  isUnestimated: boolean;
};

export function evaluateIterationItems(
  items: readonly WorkItem[],
  period: AnalyticsPeriod,
  range: AnalyticsRange,
  today: string,
): {
  suppressedParentIds: Set<Id>;
  evaluated: EvaluatedItem[];
} {
  const suppressedParentIds = computeSuppressedParentIds(items);
  const childCountByParent = new Map<Id, number>();
  for (const item of items) {
    if (item.parentId !== null) {
      childCountByParent.set(item.parentId, (childCountByParent.get(item.parentId) ?? 0) + 1);
    }
  }

  const evaluated: EvaluatedItem[] = items.map((item) => {
    const suppressedByChildren = suppressedParentIds.has(item.id);
    const childCount = childCountByParent.get(item.id) ?? 0;
    const isOverdue = item.statusCategory !== 'completed' && item.dueDate !== null && item.dueDate < today;
    const isUnscheduled = item.startDate === null && item.dueDate === null;

    if (period === 'iteration') {
      const allocatedDays = suppressedByChildren ? 0 : effectiveEstimate(item.estimateDays);
      return {
        item,
        suppressedByChildren,
        childCount,
        included: true,
        allocatedDays,
        isOverdue,
        isUnscheduled,
        isUnestimated: !suppressedByChildren && item.estimateDays === null,
      };
    }

    const alloc = interpolateEstimateDays(item, range.startDate, range.endDate);
    const allocatedDays = suppressedByChildren ? 0 : alloc.days;
    return {
      item,
      suppressedByChildren,
      childCount,
      included: alloc.overlaps,
      allocatedDays,
      isOverdue,
      isUnscheduled: alloc.unscheduled,
      isUnestimated: !suppressedByChildren && alloc.overlaps && item.estimateDays === null,
    };
  });

  return { suppressedParentIds, evaluated };
}
