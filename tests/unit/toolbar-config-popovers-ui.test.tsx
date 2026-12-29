// @vitest-environment happy-dom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { defaultView, type BuiltinColumnKey, type ColumnKey, type GroupKey, type SortKey } from '@/shared/view-config';
import { GroupConfigPopover, SortConfigPopover } from '@/ui/table/toolbar-config-popovers';

const GROUP_OPTIONS: GroupKey[] = ['status', 'assignee', 'type', 'priority'];
const BUILTIN_COLUMNS: BuiltinColumnKey[] = [
  'number',
  'title',
  'status',
  'assignee',
  'type',
  'priority',
  'startDate',
  'dueDate',
  'estimateDays',
];
const COLUMN_LABELS: Record<BuiltinColumnKey, string> = {
  number: '编号',
  title: '标题',
  status: '状态',
  assignee: '负责人',
  type: '类型',
  priority: '优先级',
  startDate: '开始日期',
  dueDate: '截止日期',
  estimateDays: '预估人天',
};

function getColumnLabel(key: ColumnKey): string {
  return COLUMN_LABELS[key as BuiltinColumnKey] ?? key;
}

function stubPopoverRowRects() {
  const rows = Array.from(document.querySelectorAll('ol > li'));
  rows.forEach((row, index) => {
    const top = index * 40;
    const rect = {
      top,
      bottom: top + 40,
      left: 0,
      right: 260,
      width: 260,
      height: 40,
      x: 0,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
    row.getBoundingClientRect = () => rect;
    const handle = row.querySelector<HTMLElement>('button[aria-label^="拖动排序"]');
    if (handle) {
      handle.getBoundingClientRect = () => rect;
    }
  });
}

async function flushTick() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GroupConfigPopover UI', () => {
  test('renders drag handles only on selected levels, keeps empty slots trailing up to 3 levels, and removes arrow buttons', async () => {
    const user = userEvent.setup();
    render(
      <GroupConfigPopover
        configKey="k1"
        groupBy={['status', 'assignee']}
        groupOptions={GROUP_OPTIONS}
        getColumnLabel={getColumnLabel}
        onApply={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /分组/ }));

    const handle1 = screen.getByRole('button', { name: '拖动排序第 1 级分组 状态' });
    const handle2 = screen.getByRole('button', { name: '拖动排序第 2 级分组 负责人' });
    expect(handle1).toBeEnabled();
    expect(handle2).toBeEnabled();
    expect(screen.getAllByRole('button', { name: /^拖动排序第/ })).toHaveLength(2);

    // Arrow buttons removed
    expect(screen.queryByRole('button', { name: /向上移动分组/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /向下移动分组/ })).not.toBeInTheDocument();

    // 3rd slot sits below the sortable <ol> and has no drag handle
    const list = document.querySelector('ol');
    expect(list).not.toBeNull();
    expect(list!.querySelectorAll(':scope > li')).toHaveLength(2);

    const level3Select = screen.getByLabelText('第 3 级分组') as HTMLSelectElement;
    expect(level3Select.value).toBe('');
    expect(level3Select).toBeEnabled();
    expect(list!.contains(level3Select)).toBe(false);
    const level3Row = level3Select.closest('div')!;
    expect(within(level3Row).queryByRole('button', { name: /拖动排序/ })).not.toBeInTheDocument();
  });

  test('reorders 3 selected levels across rows via keyboard in draft only, applies on Apply, and discards on Cancel or outside click', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <div>
        <button type="button">outside</button>
        <GroupConfigPopover
          configKey="k1"
          groupBy={['status', 'assignee']}
          groupOptions={GROUP_OPTIONS}
          getColumnLabel={getColumnLabel}
          onApply={onApply}
        />
      </div>,
    );

    const openPopover = async () => {
      await user.click(screen.getByRole('button', { name: /分组/ }));
      await waitFor(() => {
        expect(screen.getByLabelText('第 1 级分组')).toBeInTheDocument();
      });
    };

    const getSelectValues = () => [
      (screen.getByLabelText('第 1 级分组') as HTMLSelectElement).value,
      (screen.getByLabelText('第 2 级分组') as HTMLSelectElement).value,
      (screen.getByLabelText('第 3 级分组') as HTMLSelectElement).value,
    ];

    // 1. Open, select 3rd level 'priority', drag level 3 before level 1 -> draft only, Cancel discards
    await openPopover();
    await user.selectOptions(screen.getByLabelText('第 3 级分组'), 'priority');
    expect(getSelectValues()).toEqual(['status', 'assignee', 'priority']);

    stubPopoverRowRects();
    const handle3 = screen.getByRole('button', { name: '拖动排序第 3 级分组 优先级' });
    handle3.focus();
    fireEvent.keyDown(handle3, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    expect(onApply).toHaveBeenCalledTimes(0);
    expect(getSelectValues()).toEqual(['priority', 'status', 'assignee']);

    await user.click(screen.getByRole('button', { name: '取消' }));
    await waitFor(() => {
      expect(screen.queryByLabelText('第 1 级分组')).not.toBeInTheDocument();
    });

    // Reopen -> original order restored
    await openPopover();
    expect(getSelectValues()).toEqual(['status', 'assignee', '']);

    // 2. Outside click discards draft
    await user.selectOptions(screen.getByLabelText('第 3 级分组'), 'type');
    expect(getSelectValues()).toEqual(['status', 'assignee', 'type']);
    await user.click(screen.getByRole('button', { name: 'outside' }));
    await waitFor(() => {
      expect(screen.queryByLabelText('第 1 级分组')).not.toBeInTheDocument();
    });
    await openPopover();
    expect(getSelectValues()).toEqual(['status', 'assignee', '']);

    // 3. Escape during active drag cancels drag only without closing popover; second Escape closes popover
    await user.selectOptions(screen.getByLabelText('第 3 级分组'), 'priority');
    stubPopoverRowRects();
    const handle3Esc = screen.getByRole('button', { name: '拖动排序第 3 级分组 优先级' });
    handle3Esc.focus();
    fireEvent.keyDown(handle3Esc, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(handle3Esc, { key: 'Escape', code: 'Escape' });
    await flushTick();

    // Popover still open and draft order unchanged
    expect(screen.getByLabelText('第 1 级分组')).toBeInTheDocument();
    expect(getSelectValues()).toEqual(['status', 'assignee', 'priority']);
    expect(onApply).toHaveBeenCalledTimes(0);

    // Second Escape closes popover and discards draft
    fireEvent.keyDown(handle3Esc, { key: 'Escape', code: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByLabelText('第 1 级分组')).not.toBeInTheDocument();
    });
    await openPopover();
    expect(getSelectValues()).toEqual(['status', 'assignee', '']);

    // 4. Repeat drag, click Apply -> calls onApply once with reordered array
    await user.selectOptions(screen.getByLabelText('第 3 级分组'), 'priority');
    stubPopoverRowRects();
    const handle3Apply = screen.getByRole('button', { name: '拖动排序第 3 级分组 优先级' });
    handle3Apply.focus();
    fireEvent.keyDown(handle3Apply, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    expect(onApply).toHaveBeenCalledTimes(0);
    await user.click(screen.getByRole('button', { name: '应用' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(['priority', 'status', 'assignee']);
    await waitFor(() => {
      expect(screen.queryByLabelText('第 1 级分组')).not.toBeInTheDocument();
    });
  });

  test('preserves dedup, removing a middle level, Clear semantics, and select interaction does not start drag', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const { rerender } = render(
      <GroupConfigPopover
        configKey="k1"
        groupBy={['status', 'assignee', 'priority']}
        groupOptions={GROUP_OPTIONS}
        getColumnLabel={getColumnLabel}
        onApply={onApply}
      />,
    );

    await user.click(screen.getByRole('button', { name: /分组/ }));

    // Dedup: level 1 select disables 'assignee' and 'priority', enables 'status' and 'type'
    const select1 = screen.getByLabelText('第 1 级分组') as HTMLSelectElement;
    const option = (sel: HTMLSelectElement, val: string) =>
      sel.querySelector(`option[value="${val}"]`) as HTMLOptionElement;
    expect(option(select1, 'status').disabled).toBe(false);
    expect(option(select1, 'assignee').disabled).toBe(true);
    expect(option(select1, 'priority').disabled).toBe(true);
    expect(option(select1, 'type').disabled).toBe(false);

    // Interacting with select changes value without starting drag
    await user.selectOptions(select1, 'type');
    expect(select1.value).toBe('type');
    expect(document.querySelector('[data-dragging="true"]')).toBeNull();

    // Removing a middle level collapses remaining levels
    const select2 = screen.getByLabelText('第 2 级分组') as HTMLSelectElement;
    await user.selectOptions(select2, '');
    expect((screen.getByLabelText('第 1 级分组') as HTMLSelectElement).value).toBe('type');
    expect((screen.getByLabelText('第 2 级分组') as HTMLSelectElement).value).toBe('priority');
    expect((screen.getByLabelText('第 3 级分组') as HTMLSelectElement).value).toBe('');
    expect(screen.getAllByRole('button', { name: /^拖动排序第/ })).toHaveLength(2);

    // Clear applies [] and closes popover
    await user.click(screen.getByRole('button', { name: '清空' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith([]);
    await waitFor(() => {
      expect(screen.queryByLabelText('第 1 级分组')).not.toBeInTheDocument();
    });

    // When groupBy is already [], Clear is disabled and slots 2 & 3 are disabled
    rerender(
      <GroupConfigPopover
        configKey="k2"
        groupBy={[]}
        groupOptions={GROUP_OPTIONS}
        getColumnLabel={getColumnLabel}
        onApply={onApply}
      />,
    );
    await user.click(screen.getByRole('button', { name: /分组/ }));
    expect(screen.getByRole('button', { name: '清空' })).toBeDisabled();
    expect(screen.getByLabelText('第 1 级分组')).toBeEnabled();
    expect(screen.getByLabelText('第 2 级分组')).toBeDisabled();
    expect(screen.getByLabelText('第 3 级分组')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^拖动排序/ })).not.toBeInTheDocument();
  });

  test('retains keyboard focus on the same level select when filling an empty slot or switching a selected group field', async () => {
    const user = userEvent.setup();
    render(
      <GroupConfigPopover
        configKey="k1"
        groupBy={['status']}
        groupOptions={GROUP_OPTIONS}
        getColumnLabel={getColumnLabel}
        onApply={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /分组/ }));

    // 1. Selecting a field in empty slot 2 mounts a new SortableRow — focus must stay on level 2 select
    const level2Empty = screen.getByLabelText('第 2 级分组') as HTMLSelectElement;
    level2Empty.focus();
    await user.selectOptions(level2Empty, 'assignee');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('第 2 级分组'));
    });

    // 2. Switching an existing selected field changes SortableRow key — focus must stay on level 1 select
    const level1Select = screen.getByLabelText('第 1 级分组') as HTMLSelectElement;
    level1Select.focus();
    await user.selectOptions(level1Select, 'priority');
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('第 1 级分组'));
    });
  });

  test('Escape during active pointer drag cancels drag only without closing popover or discarding draft, and second Escape closes popover', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <GroupConfigPopover
        configKey="k1"
        groupBy={['status', 'assignee']}
        groupOptions={GROUP_OPTIONS}
        getColumnLabel={getColumnLabel}
        onApply={onApply}
      />,
    );

    await user.click(screen.getByRole('button', { name: /分组/ }));
    await user.selectOptions(screen.getByLabelText('第 3 级分组'), 'priority');
    stubPopoverRowRects();

    const handle3 = screen.getByRole('button', { name: '拖动排序第 3 级分组 优先级' });
    fireEvent.pointerDown(handle3, { isPrimary: true, button: 0, clientX: 20, clientY: 100 });
    fireEvent.pointerMove(document, { isPrimary: true, clientX: 20, clientY: 85 });
    await flushTick();
    expect(document.querySelector('[data-dragging="true"]')).not.toBeNull();

    // First Escape during active pointer drag must cancel drag only and keep popover + draft open
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await flushTick();
    expect(document.querySelector('[data-dragging="true"]')).toBeNull();
    expect(screen.getByLabelText('第 1 级分组')).toBeInTheDocument();
    expect((screen.getByLabelText('第 3 级分组') as HTMLSelectElement).value).toBe('priority');
    expect(onApply).not.toHaveBeenCalled();

    // Second Escape closes popover
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByLabelText('第 1 级分组')).not.toBeInTheDocument();
    });
    // Wait for @dnd-kit AbstractPointerSensor's 50ms click suppressor to detach
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
  });
});

describe('SortConfigPopover UI', () => {
  const INITIAL_SORT: SortKey[] = [
    { key: 'number', direction: 'asc' },
    { key: 'priority', direction: 'desc' },
    { key: 'dueDate', direction: 'desc' },
  ];

  test('replaces 优先 button with drag handles, moves field and direction together across rows, and preserves draft semantics', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(
      <SortConfigPopover
        configKey="s1"
        sort={INITIAL_SORT}
        builtinColumns={BUILTIN_COLUMNS}
        columnLabels={COLUMN_LABELS}
        onApply={onApply}
      />,
    );

    await user.click(screen.getByRole('button', { name: /排序/ }));

    expect(screen.queryByRole('button', { name: '优先' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '拖动排序 编号排序规则' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '拖动排序 优先级排序规则' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '拖动排序 截止日期排序规则' })).toBeEnabled();

    stubPopoverRowRects();
    const handleDueDate = screen.getByRole('button', { name: '拖动排序 截止日期排序规则' });
    handleDueDate.focus();
    fireEvent.keyDown(handleDueDate, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    // Draft only — onApply not called yet
    expect(onApply).toHaveBeenCalledTimes(0);

    // Verify field + direction moved together in rendered order
    const rows = Array.from(document.querySelectorAll('ol > li'));
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain('1.');
    expect(rows[0]!.textContent).toContain('截止日期');
    expect(within(rows[0] as HTMLElement).getByRole('button', { name: '降序' })).toBeInTheDocument();
    expect(rows[1]!.textContent).toContain('2.');
    expect(rows[1]!.textContent).toContain('编号');
    expect(within(rows[1] as HTMLElement).getByRole('button', { name: '升序' })).toBeInTheDocument();
    expect(rows[2]!.textContent).toContain('3.');
    expect(rows[2]!.textContent).toContain('优先级');
    expect(within(rows[2] as HTMLElement).getByRole('button', { name: '降序' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '应用' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith([
      { key: 'dueDate', direction: 'desc' },
      { key: 'number', direction: 'asc' },
      { key: 'priority', direction: 'desc' },
    ]);
  });

  test('preserves direction toggle, add, remove, Reset, Cancel, outside-click dismiss, and Escape-cancels-drag-only', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const { rerender } = render(
      <div>
        <button type="button">outside</button>
        <SortConfigPopover
          configKey="s1"
          sort={INITIAL_SORT}
          builtinColumns={BUILTIN_COLUMNS}
          columnLabels={COLUMN_LABELS}
          onApply={onApply}
        />
      </div>,
    );

    const openPopover = async () => {
      await user.click(screen.getByRole('button', { name: /排序/ }));
      await waitFor(() => {
        expect(screen.getByLabelText('添加排序字段')).toBeInTheDocument();
      });
    };

    const getRowKeysText = () => Array.from(document.querySelectorAll('ol > li')).map((li) => li.textContent ?? '');

    // 1. Direction toggle + Add + Remove + Cancel discards all draft changes
    await openPopover();
    const firstRow = document.querySelectorAll('ol > li')[0] as HTMLElement;
    await user.click(within(firstRow).getByRole('button', { name: '升序' }));
    expect(within(firstRow).getByRole('button', { name: '降序' })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('添加排序字段'), 'title');
    expect(document.querySelectorAll('ol > li')).toHaveLength(4);
    expect(getRowKeysText()[3]).toContain('标题');

    const secondRow = document.querySelectorAll('ol > li')[1] as HTMLElement;
    await user.click(within(secondRow).getByRole('button', { name: '移除' }));
    expect(document.querySelectorAll('ol > li')).toHaveLength(3);
    expect(getRowKeysText().join(' ')).not.toContain('优先级');
    expect(onApply).toHaveBeenCalledTimes(0);

    await user.click(screen.getByRole('button', { name: '取消' }));
    await waitFor(() => {
      expect(screen.queryByLabelText('添加排序字段')).not.toBeInTheDocument();
    });

    // Reopen -> original sort restored
    await openPopover();
    expect(document.querySelectorAll('ol > li')).toHaveLength(3);
    expect(
      within(document.querySelectorAll('ol > li')[0] as HTMLElement).getByRole('button', { name: '升序' }),
    ).toBeInTheDocument();

    // 2. Outside-click dismiss discards draft
    await user.selectOptions(screen.getByLabelText('添加排序字段'), 'status');
    expect(document.querySelectorAll('ol > li')).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: 'outside' }));
    await waitFor(() => {
      expect(screen.queryByLabelText('添加排序字段')).not.toBeInTheDocument();
    });
    await openPopover();
    expect(document.querySelectorAll('ol > li')).toHaveLength(3);

    // 3. Escape during active drag cancels drag only; second Escape dismisses popover
    stubPopoverRowRects();
    const handleDueDate = screen.getByRole('button', { name: '拖动排序 截止日期排序规则' });
    handleDueDate.focus();
    fireEvent.keyDown(handleDueDate, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(handleDueDate, { key: 'Escape', code: 'Escape' });
    await flushTick();

    // Popover still open and order unchanged
    expect(screen.getByLabelText('添加排序字段')).toBeInTheDocument();
    expect(getRowKeysText()[0]).toContain('编号');
    expect(getRowKeysText()[2]).toContain('截止日期');

    // Second Escape closes popover
    fireEvent.keyDown(handleDueDate, { key: 'Escape', code: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByLabelText('添加排序字段')).not.toBeInTheDocument();
    });

    // 4. Reset applies defaultView.sort and closes popover
    await openPopover();
    await user.click(screen.getByRole('button', { name: '重置' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(defaultView.sort);
    await waitFor(() => {
      expect(screen.queryByLabelText('添加排序字段')).not.toBeInTheDocument();
    });

    // 5. When sort is already default, Reset is disabled
    rerender(
      <SortConfigPopover
        configKey="s2"
        sort={defaultView.sort}
        builtinColumns={BUILTIN_COLUMNS}
        columnLabels={COLUMN_LABELS}
        onApply={onApply}
      />,
    );
    await openPopover();
    expect(screen.getByRole('button', { name: '重置' })).toBeDisabled();
  });
});
