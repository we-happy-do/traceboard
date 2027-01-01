// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { defaultView, filtersSchema, resolveEffectiveViewConfig, serializeFiltersKey } from '@/shared/view-config';
import { countActiveFilters } from '@/shared/workspace-model';
import { boardFilters } from '@/shared/board-model';
import { ActiveFilterBar } from '@/ui/workspace/active-filter-bar';
import { makeCustomField, UI_IDS } from '../support/ui-fixtures';

const field = makeCustomField({ id: UI_IDS.fieldNumber, name: '点数', fieldType: 'number' });
const ranges = {
  startDate: { from: '2027-01-01' },
  dueDate: { empty: true, preset: 'overdue' },
  estimateDays: { min: 0, max: 2.5 },
  customFieldNumbers: { [field.id]: { max: 1 } },
} as const;
test('范围条件在视图与看板中保留，按字段计数并参与游标键', () => {
  expect(filtersSchema.parse(ranges)).toEqual(ranges);
  expect(boardFilters({ ...ranges, statusIds: [UI_IDS.statusTodo] })).toEqual(ranges);
  expect(countActiveFilters(ranges)).toBe(4);
  for (const [key, value] of Object.entries(ranges))
    expect(serializeFiltersKey({ [key]: value })).not.toEqual(serializeFiltersKey({}));
  const config = { ...defaultView, filters: ranges };
  expect(resolveEffectiveViewConfig(config, [field], false).filters).toEqual(ranges);
  for (const def of [
    { ...field, enabled: false },
    { ...field, fieldType: 'single_select' as const },
  ])
    expect(resolveEffectiveViewConfig(config, [def], false).filters.customFieldNumbers).toBeUndefined();
});
test.each([
  { startDate: { preset: 'overdue' } },
  { dueDate: { from: '2027-02-29' } },
  { dueDate: { preset: 'today', to: '2027-01-01' } },
  { startDate: { from: '2027-01-02', to: '2027-01-01' } },
  { estimateDays: { min: -1 } },
  { estimateDays: { max: Infinity } },
  { customFieldNumbers: { [field.id]: { min: 2, max: 1 } } },
])('拒绝非法范围 %j', (input) => expect(filtersSchema.safeParse(input).success).toBe(false));
test('独立移除逾期条件，保留未填写及其他范围', () => {
  const update = vi.fn();
  render(
    <ActiveFilterBar filters={ranges} statuses={[]} members={[]} customFields={[field]} onUpdateFilters={update} />,
  );
  expect(screen.getByText('≤ 1')).toBeTruthy();
  expect(screen.getByText('0 ~ 2.5')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '移除筛选 截止日期：已逾期' }));
  expect(update).toHaveBeenCalledWith({ ...ranges, dueDate: { empty: true } });
});
test('仅聚焦再离开人天输入框不触发查询，倒置范围提示错误', async () => {
  const { FilterRangePanel } = await import('@/ui/workspace/filter-range-panel');
  const update = vi.fn();
  const view = render(
    <FilterRangePanel
      field={{ id: 'estimateDays', kind: 'estimateDays', label: '人天', value: { min: 2 } }}
      update={update}
    />,
  );
  const max = view.getByLabelText('最大值');
  fireEvent.blur(max);
  expect(update).not.toHaveBeenCalled();
  fireEvent.change(max, { target: { value: '1' } });
  fireEvent.blur(max);
  expect(view.getByRole('alert')).toBeTruthy();
  expect(update).not.toHaveBeenCalled();
  fireEvent.change(max, { target: { value: '3' } });
  fireEvent.blur(max);
  expect(update).toHaveBeenCalledWith({ min: 2, max: 3 });
});
test('配置键不受保存后范围属性顺序影响', () => {
  expect(serializeFiltersKey({ estimateDays: { min: 1, max: 2 } })).toBe(
    serializeFiltersKey({ estimateDays: { max: 2, min: 1 } }),
  );
});
test('项目复制时保存视图的数值范围跟随新字段', async () => {
  const { remapClonedViewConfig } = await import('@/shared/item-templates');
  const maps = { statusIds: new Map<string, string>(), customFieldIds: new Map([[field.id, UI_IDS.fieldSingle]]) };
  expect(remapClonedViewConfig({ ...defaultView, filters: ranges }, maps).filters).toEqual({
    ...ranges,
    customFieldNumbers: { [UI_IDS.fieldSingle]: { max: 1 } },
  });
});
test('停用数值字段不在筛选按钮上计数', async () => {
  const { FilterMenuPopover } = await import('@/ui/workspace/filter-menu-popover');
  const view = render(
    <FilterMenuPopover
      filters={{ customFieldNumbers: ranges.customFieldNumbers }}
      statuses={[]}
      members={[]}
      customFields={[{ ...field, enabled: false }]}
      label="筛选"
      onUpdateFilters={vi.fn()}
    />,
  );
  expect(view.container.textContent).toBe('筛选');
});
