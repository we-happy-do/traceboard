import type { MessageKey } from '@/shared/i18n';
import type { Filters, DateFilterPreset } from '@/shared/view-config';
import type { CustomFieldDef } from '@/shared/work-item-types';

export const presetLabels = {
  today: 'shl.wk.today',
  this_week: 'shl.wk.this_week',
  next_7_days: 'shl.wk.next_7_days',
  this_month: 'shl.wk.this_month',
  overdue: 'shl.wk.overdue',
} as const satisfies Record<DateFilterPreset, MessageKey>;

export type RangeValue = NonNullable<Filters['dueDate']> & NonNullable<Filters['estimateDays']>;
export type RangeField = {
  id: string;
  label: string;
  kind: 'startDate' | 'dueDate' | 'estimateDays' | 'customFieldNumbers';
  value: RangeValue;
};
export function rangeFields(filters: Filters, defs: CustomFieldDef[], t: (key: MessageKey) => string): RangeField[] {
  return [
    { id: 'startDate', kind: 'startDate', label: t('tbl.tb.col.startDate'), value: filters.startDate ?? {} },
    { id: 'dueDate', kind: 'dueDate', label: t('tbl.tb.col.dueDate'), value: filters.dueDate ?? {} },
    { id: 'estimateDays', kind: 'estimateDays', label: t('shl.wk.days'), value: filters.estimateDays ?? {} },
    ...defs
      .filter((d) => d.enabled && d.fieldType === 'number')
      .map((d) => ({
        id: d.id,
        kind: 'customFieldNumbers' as const,
        label: d.name,
        value: filters.customFieldNumbers?.[d.id] ?? {},
      })),
  ];
}
export function changeRange(filters: Filters, field: RangeField, value: RangeValue) {
  const next = { ...filters };
  const cleaned = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== false));
  const active = Object.keys(cleaned).length > 0;
  if (field.kind === 'customFieldNumbers') {
    const numbers = { ...filters.customFieldNumbers };
    if (active) numbers[field.id] = cleaned;
    else delete numbers[field.id];
    if (Object.keys(numbers).length) next.customFieldNumbers = numbers;
    else delete next.customFieldNumbers;
  } else if (active) next[field.kind] = cleaned;
  else delete next[field.kind];
  return next;
}
