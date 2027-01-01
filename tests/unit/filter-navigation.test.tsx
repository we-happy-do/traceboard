// @vitest-environment happy-dom
import { FilterMenuPopover } from '@/ui/workspace/filter-menu-popover';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { afterEach, expect, test, vi } from 'vitest';
import { defaultView } from '@/shared/view-config';
import { TimelineToolbar } from '@/ui/timeline/timeline-toolbar';
import { makeProject, makeStatus, UI_IDS } from '../support/ui-fixtures';

afterEach(cleanup);

test.each([true, false])('切换筛选仅清除失效视图，失效状态 %s', async (viewUnavailable) => {
  const config = JSON.stringify({ ...defaultView, filters: { dueDate: { preset: 'overdue' } } });
  const view = UI_IDS.iter;
  let params = new URLSearchParams({ config, view, cursor: 'old' });
  render(
    <NuqsTestingAdapter
      hasMemory
      searchParams={params}
      onUrlUpdate={(event) => {
        params = event.searchParams;
      }}
    >
      <TimelineToolbar
        project={makeProject()}
        href="/projects/test"
        config={defaultView}
        viewUnavailable={viewUnavailable}
        search=""
        quickFilters={[]}
        scale="week"
        group="hierarchy"
        showConnectors
        hasTodayInViewport
        members={[]}
        statuses={[makeStatus({ id: UI_IDS.statusTodo, name: '待办' })]}
        canCreate={false}
        onScrollToday={vi.fn()}
        onToggleConnectors={vi.fn()}
      />
    </NuqsTestingAdapter>,
  );
  expect(!!screen.queryByRole('button', { name: '移除筛选 截止日期：已逾期' })).toBe(!viewUnavailable);
  fireEvent.click(screen.getByRole('button', { name: /^筛选/ }));
  fireEvent.click(screen.getByRole('button', { name: '状态' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '待办' }));
  await waitFor(() => expect(params.has('cursor')).toBe(false));
  expect(params.get('view')).toBe(viewUnavailable ? null : view);
  expect(JSON.parse(params.get('config')!).filters).toEqual({
    statusIds: [UI_IDS.statusTodo],
    ...(!viewUnavailable && { dueDate: { preset: 'overdue' } }),
  });
});

test('悬停切换字段时提交正在编辑的人天，悬停原字段保留焦点', async () => {
  const update = vi.fn();
  render(
    <FilterMenuPopover
      filters={{}}
      statuses={[]}
      members={[]}
      customFields={[]}
      label="筛选"
      onUpdateFilters={update}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '筛选' }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox')));
  const days = screen.getByRole('button', { name: '人天' });
  fireEvent.click(days);
  const min = screen.getByLabelText('最小值');
  min.focus();
  fireEvent.change(min, { target: { value: '2.5' } });
  fireEvent.mouseEnter(days);
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(document.activeElement).toBe(min);
  fireEvent.mouseEnter(screen.getByRole('button', { name: '状态' }));
  await screen.findByRole('group', { name: '状态' });
  expect(update).toHaveBeenCalledExactlyOnceWith({ estimateDays: { min: 2.5 } });
});
