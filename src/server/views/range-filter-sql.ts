import type { Filters } from '@/shared/view-config';
export const effectiveEstimate =
  'case when exists (select 1 from work_items c where c.project_id=w.project_id and c.parent_id=w.id and c.archived_at is null) then (select sum(c.estimate_days) from work_items c where c.project_id=w.project_id and c.parent_id=w.id and c.archived_at is null) else w.estimate_days end';

export function appendRangeFilters(where: string[], param: (value: unknown) => string, filters: Filters) {
  function append(expr: string, empty: boolean | undefined, bounds: string[]) {
    const alternatives = empty ? [`(${expr}) is null`] : [];
    if (bounds.length) alternatives.push(`(${bounds.join(' and ')})`);
    if (alternatives.length) where.push(`(${alternatives.join(' or ')})`);
  }
  for (const [key, col] of [
    ['startDate', 'w.start_date'],
    ['dueDate', 'w.due_date'],
  ] as const) {
    const f = filters[key];
    if (!f) continue;
    const bounds: string[] = [];
    if (f.preset)
      bounds.push(
        {
          today: `${col}=current_date`,
          this_week: `${col} between date_trunc('week',current_date)::date and date_trunc('week',current_date)::date+6`,
          next_7_days: `${col} between current_date and current_date+6`,
          this_month: `${col} >= date_trunc('month',current_date)::date and ${col} < date_trunc('month',current_date)+interval '1 month'`,
          overdue: "w.due_date<current_date and s.category<>'completed'",
        }[f.preset],
      );
    if (f.from) bounds.push(`${col}>=${param(f.from)}::date`);
    if (f.to) bounds.push(`${col}<=${param(f.to)}::date`);
    append(col, f.empty, bounds);
  }
  function numeric(expr: string, f: NonNullable<Filters['estimateDays']>) {
    const bounds: string[] = [];
    if (f.min !== undefined && f.max !== undefined)
      bounds.push(`(${expr}) between ${param(f.min)}::numeric and ${param(f.max)}::numeric`);
    else if (f.min !== undefined) bounds.push(`(${expr})>=${param(f.min)}::numeric`);
    else if (f.max !== undefined) bounds.push(`(${expr})<=${param(f.max)}::numeric`);
    append(expr, f.empty, bounds);
  }
  if (filters.estimateDays) numeric(effectiveEstimate, filters.estimateDays);
  for (const [id, f] of Object.entries(filters.customFieldNumbers ?? {})) {
    numeric(
      `select case when jsonb_typeof(v.value_json)='number' then v.value_json::numeric end from work_item_field_values v where v.project_id=$1 and v.item_id=w.id and v.field_id=${param(id)}::uuid`,
      f,
    );
  }
}
