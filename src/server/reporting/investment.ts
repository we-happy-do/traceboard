import type { CustomFieldDef } from '@/shared/work-item-types';
import { loadRowHydrationRaw } from '../views/hydrate-rows';
import type { getIterationReport, AnalyticsUnit } from './analytics';
import { round2 } from './interpolation';
import type { WorkloadDrilldownItem } from './workload';

type InvestmentRow = { itemId: string; rowId: string; columnId: string; days: number };
export function buildInvestmentMatrix(rows: readonly InvestmentRow[], unit: AnalyticsUnit) {
  const grouped = new Map<string, Map<string, number>>();
  const totals = new Map<string, number>();
  let total = 0;
  for (const { rowId, columnId, days } of rows) {
    const cells = grouped.get(rowId) ?? new Map<string, number>();
    const value = unit === 'days' ? days : 1;
    cells.set(columnId, (cells.get(columnId) ?? 0) + value);
    grouped.set(rowId, cells);
    totals.set(columnId, (totals.get(columnId) ?? 0) + value);
    total += value;
  }
  const values = (cells: Map<string, number>) =>
    Object.fromEntries([...cells].map(([key, value]) => [key, round2(value)]));
  return {
    unit,
    total: round2(total),
    totals: values(totals),
    rows: [...grouped]
      .map(([id, cells]) => ({
        id,
        cells: values(cells),
        total: round2([...cells.values()].reduce((a, b) => a + b, 0)),
      }))
      .sort((a, b) => b.total - a.total),
  };
}
export type InvestmentMatrix = ReturnType<typeof buildInvestmentMatrix>;
export type MatrixQuery = { axis?: string; tag?: string; column?: string; share?: string };
export async function projectInvestment(
  report: Awaited<ReturnType<typeof getIterationReport>>,
  fields: CustomFieldDef[],
  query: MatrixQuery,
) {
  const { analytics, evaluated } = report;
  const custom = fields.filter((f) => f.projectId === analytics.projectId && f.enabled && f.fieldType !== 'number');
  const axes = custom.filter((f) => f.fieldType === 'single_select');
  const field = axes.find((f) => f.id === query.axis);
  const axis = field?.id ?? (query.axis === 'priority' ? 'priority' : 'type');
  const tags = custom.flatMap((f) =>
    f.options
      .filter((o) => o.enabled)
      .map((o) => ({ id: f.id + '.' + o.id, label: f.name + ' · ' + o.label, field: f.id, option: o.id })),
  );
  const tag = tags.find((t) => t.id === query.tag);
  const scope = evaluated.filter((e) => e.included);
  const values =
    field || tag
      ? await loadRowHydrationRaw(
          analytics.projectId,
          scope.map((e) => e.item.id),
        )
      : null;
  const entries: InvestmentRow[] = [];
  for (const { item, allocatedDays } of scope) {
    const attrs = values?.get(item.id)?.customFields;
    if (tag) {
      const v = attrs?.[tag.field];
      if (Array.isArray(v) ? !v.includes(tag.option) : v !== tag.option) continue;
    }
    const option = field ? attrs?.[field.id] : null;
    const columnId = field
      ? typeof option === 'string' && field.options.some((o) => o.id === option)
        ? option
        : 'empty'
      : axis === 'priority'
        ? item.priority
        : item.type;
    entries.push({ itemId: item.id, rowId: item.assigneeId ?? 'unassigned', columnId, days: allocatedDays });
  }
  const validColumns = field
    ? new Set([...field.options.map((o) => o.id), 'empty'])
    : axis === 'priority'
      ? new Set(['urgent', 'high', 'normal', 'low'])
      : new Set(analytics.type === 'all' ? ['requirement', 'task', 'defect'] : [analytics.type]);
  const column = typeof query.column === 'string' && validColumns.has(query.column) ? query.column : undefined;
  const selection = column ? new Set(entries.filter((r) => r.columnId === column).map((r) => r.itemId)) : undefined;
  const matrix = buildInvestmentMatrix(entries, analytics.effectiveUnit);
  return {
    selection,
    model: {
      matrix,
      axis,
      axes: axes.map((f) => ({ id: f.id, label: f.name })),
      tags,
      tag: tag?.id,
      options: field?.options ?? [],
    },
  };
}
export type ProjectMatrix = Awaited<ReturnType<typeof projectInvestment>>['model'];
export function teamCell(i: WorkloadDrilldownItem, axis: string) {
  return {
    itemId: i.id,
    rowId: axis === 'projectType' ? i.projectId : (i.assigneeId ?? 'unassigned'),
    columnId: axis === 'project' ? i.projectId : axis === 'priority' ? i.priority : i.type,
    days: i.periodDays,
  };
}
