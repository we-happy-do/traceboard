// @vitest-environment happy-dom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Status } from '@/shared/work-item-types';
import type { ProjectWorkflowConfig } from '@/shared/workflow-helpers';
import { ProjectStatusesSection } from '@/ui/settings/project-statuses-section';
import { UI_IDS, makeStatus, makeWorkflow } from '../support/ui-fixtures';

const routerRefreshMock = vi.fn();
const notifySuccessMock = vi.fn();
const changeSettingsMock = vi.fn();
const manageProjectStatusMock = vi.fn();
const deleteStatusActionMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefreshMock }),
}));
vi.mock('next/link', async () => ({ default: (await import('../support/ui-fixtures')).MockNextLink }));
vi.mock('@/ui/workspace/toast', () => ({ notifySuccess: (...args: unknown[]) => notifySuccessMock(...args) }));
vi.mock('@/actions/project', () => ({
  changeSettings: (...args: unknown[]) => changeSettingsMock(...args),
  manageProjectStatus: (...args: unknown[]) => manageProjectStatusMock(...args),
}));
vi.mock('@/actions/project-workflows', () => ({
  deleteStatusAction: (...args: unknown[]) => deleteStatusActionMock(...args),
}));

const projectId = UI_IDS.project;
const STATUS_IDS = {
  todo: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  doing: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  qa: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  done: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  disabledA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  disabledB: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
} as const;

function stubEnabledRowRects(container: HTMLElement) {
  const rows = Array.from(container.querySelectorAll('#settings-statuses ol > li'));
  rows.forEach((row, index) => {
    const top = index * 48;
    const rect = {
      top,
      bottom: top + 48,
      left: 0,
      right: 600,
      width: 600,
      height: 48,
      x: 0,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
    row.getBoundingClientRect = () => rect;
    const handle = row.querySelector<HTMLElement>('[data-testid^="status-drag-"]');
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

function getEnabledStatusNames(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('#settings-statuses ol > li')).map(
    (row) => (row.querySelector('input[type="text"], input:not([type])') as HTMLInputElement | null)?.value ?? '',
  );
}

const enabledStatusesFixture: Status[] = [
  makeStatus({
    id: STATUS_IDS.todo,
    name: '待办',
    category: 'unstarted',
    position: 1,
    enabled: true,
    isDefault: true,
    applicableTypes: ['task', 'requirement', 'defect'],
  }),
  makeStatus({
    id: STATUS_IDS.doing,
    name: '进行中',
    category: 'started',
    color: 'blue',
    position: 2,
    enabled: true,
    isDefault: false,
    applicableTypes: ['task', 'requirement'],
  }),
  makeStatus({
    id: STATUS_IDS.qa,
    name: '待验收',
    category: 'started',
    color: 'amber',
    position: 3,
    enabled: true,
    isDefault: false,
    applicableTypes: ['task', 'defect'],
  }),
];

const disabledStatusesFixture: Status[] = [
  makeStatus({
    id: STATUS_IDS.disabledA,
    name: '历史停用A',
    category: 'started',
    color: 'slate',
    position: 4,
    enabled: false,
    isDefault: false,
    applicableTypes: ['task', 'requirement'],
  }),
  makeStatus({
    id: STATUS_IDS.disabledB,
    name: '历史停用B',
    category: 'completed',
    color: 'emerald',
    position: 5,
    enabled: false,
    isDefault: false,
    applicableTypes: ['defect'],
  }),
];

const baseWorkflow: ProjectWorkflowConfig = makeWorkflow(STATUS_IDS.todo);

describe('ProjectStatusesSection UI', () => {
  beforeEach(() => {
    routerRefreshMock.mockReset();
    notifySuccessMock.mockReset();
    changeSettingsMock.mockReset();
    manageProjectStatusMock.mockReset();
    deleteStatusActionMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('collapses_disabled_statuses_by_default_with_count_and_expands_for_enable_and_delete', async () => {
    const user = userEvent.setup();

    const { container } = render(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={[...enabledStatusesFixture, ...disabledStatusesFixture]}
        workflow={baseWorkflow}
        projectArchived={false}
      />,
    );

    const enabledList = container.querySelector('#settings-statuses ol');
    expect(enabledList).not.toBeNull();
    expect(enabledList?.querySelectorAll(':scope > li')).toHaveLength(3);
    expect(screen.getByRole('button', { name: '拖动排序 待办' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '拖动排序 进行中' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '拖动排序 待验收' })).toBeEnabled();

    expect(screen.queryByDisplayValue('历史停用A')).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('历史停用B')).not.toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: /已停用状态（2）/ });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    const controlledId = toggleBtn.getAttribute('aria-controls');
    expect(controlledId).toBeTruthy();
    const disabledList = container.querySelector(`#${controlledId}`);
    expect(disabledList).not.toBeNull();
    const disabledRows = disabledList!.querySelectorAll(':scope > li');
    expect(disabledRows).toHaveLength(2);

    expect(screen.getByDisplayValue('历史停用A')).toBeInTheDocument();
    expect(screen.getByDisplayValue('历史停用B')).toBeInTheDocument();

    for (const row of Array.from(disabledRows)) {
      const scoped = within(row as HTMLElement);
      expect(scoped.getByRole('button', { name: '启用状态' })).toBeInTheDocument();
      expect(scoped.getByRole('button', { name: '删除' })).toBeInTheDocument();
      expect(scoped.queryByRole('button', { name: /拖动排序/ })).not.toBeInTheDocument();
      expect(scoped.queryByRole('button', { name: '上移' })).not.toBeInTheDocument();
      expect(scoped.queryByRole('button', { name: '下移' })).not.toBeInTheDocument();
    }
  });

  test('reorders_enabled_statuses_across_multiple_rows_preserving_interleaved_disabled_slots_and_unsaved_edits', async () => {
    const user = userEvent.setup();
    manageProjectStatusMock.mockResolvedValueOnce({ ok: true });

    const interleaved: Status[] = [
      makeStatus({ id: STATUS_IDS.disabledA, name: 'D0', position: 1, enabled: false, isDefault: false }),
      makeStatus({ id: STATUS_IDS.todo, name: 'E1', position: 2, enabled: true, isDefault: true }),
      makeStatus({ id: STATUS_IDS.disabledB, name: 'D1', position: 3, enabled: false, isDefault: false }),
      makeStatus({ id: STATUS_IDS.doing, name: 'E2', position: 4, enabled: true, isDefault: false }),
      makeStatus({ id: STATUS_IDS.qa, name: 'E3', position: 5, enabled: true, isDefault: false }),
    ];

    const { container } = render(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={interleaved}
        workflow={baseWorkflow}
        projectArchived={false}
      />,
    );

    const e1Input = screen.getByDisplayValue('E1');
    await user.clear(e1Input);
    await user.type(e1Input, '未保存草稿');
    expect(e1Input).toHaveValue('未保存草稿');

    stubEnabledRowRects(container);

    const handleE3 = screen.getByRole('button', { name: '拖动排序 E3' });
    handleE3.focus();

    fireEvent.keyDown(handleE3, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    await waitFor(() => {
      expect(manageProjectStatusMock).toHaveBeenCalledTimes(1);
    });
    expect(manageProjectStatusMock).toHaveBeenCalledWith(projectId, {
      kind: 'reorder-all',
      orderedIds: [STATUS_IDS.disabledA, STATUS_IDS.qa, STATUS_IDS.disabledB, STATUS_IDS.todo, STATUS_IDS.doing],
    });
    expect(changeSettingsMock).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(routerRefreshMock).toHaveBeenCalledTimes(1);
    });

    expect(getEnabledStatusNames(container)).toEqual(['E3', '未保存草稿', 'E2']);
    expect(screen.getByDisplayValue('未保存草稿')).toBeInTheDocument();

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId(`status-drag-${STATUS_IDS.qa}`));
    });
  });

  test('blocks_concurrent_reorder_while_saving_and_rolls_back_with_alert_on_failure', async () => {
    let resolveSave!: (value: { ok: true } | { ok: false; error: string }) => void;
    manageProjectStatusMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );

    const statuses: Status[] = [
      makeStatus({ id: STATUS_IDS.todo, name: 'E1', position: 1, enabled: true, isDefault: true }),
      makeStatus({ id: STATUS_IDS.doing, name: 'E2', position: 2, enabled: true, isDefault: false }),
      makeStatus({ id: STATUS_IDS.qa, name: 'E3', position: 3, enabled: true, isDefault: false }),
    ];

    const { container } = render(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={statuses}
        workflow={baseWorkflow}
        projectArchived={false}
      />,
    );

    stubEnabledRowRects(container);

    const handleE1 = screen.getByRole('button', { name: '拖动排序 E1' });
    handleE1.focus();

    fireEvent.keyDown(handleE1, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowDown', code: 'ArrowDown' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    expect(manageProjectStatusMock).toHaveBeenCalledTimes(1);
    expect(getEnabledStatusNames(container)).toEqual(['E2', 'E1', 'E3']);

    // While saving is in flight, all drag handles are disabled
    for (const id of [STATUS_IDS.todo, STATUS_IDS.doing, STATUS_IDS.qa]) {
      expect(screen.getByTestId(`status-drag-${id}`)).toBeDisabled();
    }

    // Attempt a second keyboard drag while in flight — must not trigger a second call
    const handleE2 = screen.getByTestId(`status-drag-${STATUS_IDS.doing}`);
    fireEvent.keyDown(handleE2, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowDown', code: 'ArrowDown' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();
    expect(manageProjectStatusMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSave({ ok: false, error: '无法修改状态。' });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(getEnabledStatusNames(container)).toEqual(['E1', 'E2', 'E3']);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('无法修改状态。');
    expect(routerRefreshMock).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId(`status-drag-${STATUS_IDS.todo}`));
    });
  });

  test('disables_handles_and_shows_switch_to_all_hint_when_type_filtered_or_archived', async () => {
    const user = userEvent.setup();

    const { container, rerender } = render(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={[...enabledStatusesFixture, ...disabledStatusesFixture]}
        workflow={baseWorkflow}
        selectedType="requirement"
        projectArchived={false}
      />,
    );

    const enabledRows = Array.from(container.querySelectorAll('#settings-statuses ol > li')) as HTMLElement[];
    expect(enabledRows).toHaveLength(2);
    expect(screen.getByRole('button', { name: /已停用状态（1）/ })).toBeInTheDocument();

    expect(screen.getByText('当前按类型筛选，切回「全部」后可拖动排序启用状态。')).toBeInTheDocument();
    const switchAllLink = screen.getByRole('link', { name: '切回全部' });
    expect(switchAllLink).toHaveAttribute('href', `/projects/${projectId}/settings#project-statuses`);

    expect(screen.queryByRole('button', { name: '上移' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '下移' })).not.toBeInTheDocument();

    for (const row of enabledRows) {
      const scoped = within(row);
      const handle = scoped.getByRole('button', { name: /拖动排序/ });
      expect(handle).toBeDisabled();
      expect(handle).toHaveAttribute('title', '切换至全部状态以调整列顺序');
      expect(scoped.getByRole('button', { name: '删除' })).toBeEnabled();
    }

    await user.click(screen.getByRole('button', { name: /已停用状态（1）/ }));
    const disabledRows = Array.from(container.querySelectorAll('#settings-statuses ul > li')) as HTMLElement[];
    expect(disabledRows).toHaveLength(1);
    expect(within(disabledRows[0]!).queryByRole('button', { name: /拖动排序/ })).not.toBeInTheDocument();

    rerender(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={[...enabledStatusesFixture, ...disabledStatusesFixture]}
        workflow={baseWorkflow}
        projectArchived={true}
      />,
    );

    const archivedRows = Array.from(container.querySelectorAll('#settings-statuses ol > li')) as HTMLElement[];
    expect(archivedRows).toHaveLength(3);
    for (const row of archivedRows) {
      expect(within(row).getByRole('button', { name: /拖动排序/ })).toBeDisabled();
      expect(within(row).getByRole('button', { name: '删除' })).toBeDisabled();
    }
  });

  test('does_not_submit_on_keyboard_cancel_or_no_op_drop_or_input_interaction', async () => {
    const user = userEvent.setup();

    const { container } = render(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={enabledStatusesFixture}
        workflow={baseWorkflow}
        projectArchived={false}
      />,
    );

    stubEnabledRowRects(container);

    // 1. Keyboard cancel (Space -> ArrowUp -> Escape)
    const handleQa = screen.getByRole('button', { name: '拖动排序 待验收' });
    handleQa.focus();
    fireEvent.keyDown(handleQa, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await flushTick();

    expect(manageProjectStatusMock).not.toHaveBeenCalled();
    expect(getEnabledStatusNames(container)).toEqual(['待办', '进行中', '待验收']);

    // 2. No-op drop on same slot (Space -> Space)
    handleQa.focus();
    fireEvent.keyDown(handleQa, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    expect(manageProjectStatusMock).not.toHaveBeenCalled();
    expect(getEnabledStatusNames(container)).toEqual(['待办', '进行中', '待验收']);

    // 3. Clicking inside name input and color picker does not trigger drag or reorder
    const nameInput = screen.getByDisplayValue('待办');
    await user.click(nameInput);
    const colorButton = screen.getAllByRole('button', { name: /颜色/ })[0]!;
    await user.click(colorButton);

    expect(manageProjectStatusMock).not.toHaveBeenCalled();
  });

  test('opens_delete_confirm_dialog_showing_saved_name_types_and_warnings_even_after_unsaved_edit', async () => {
    const user = userEvent.setup();

    const workflowWithActiveRule: ProjectWorkflowConfig = {
      ...baseWorkflow,
      rules: { task: true, requirement: false, defect: false },
      transitions: [{ itemType: 'task', fromStatusId: STATUS_IDS.doing, toStatusId: STATUS_IDS.qa }],
    };

    const { container } = render(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={enabledStatusesFixture}
        workflow={workflowWithActiveRule}
        projectArchived={false}
      />,
    );

    const rows = Array.from(container.querySelectorAll('#settings-statuses ol > li')) as HTMLElement[];
    const qaRow = rows[2];
    const nameInput = within(qaRow).getByDisplayValue('待验收');
    await user.clear(nameInput);
    await user.type(nameInput, '未保存草稿');
    expect(nameInput).toHaveValue('未保存草稿');

    await user.click(within(qaRow).getByRole('button', { name: '删除' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('状态名称：待验收');
    expect(dialog.textContent).not.toContain('未保存草稿');
    expect(dialog.textContent).toContain('适用类型：任务、缺陷');
    expect(dialog.textContent).toContain('删除后将永久移除该状态，操作不可恢复。');
    expect(dialog.textContent).toContain('该状态参与「任务」当前生效的受限流转规则');

    await user.click(within(dialog).getByRole('button', { name: '取消' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(deleteStatusActionMock).not.toHaveBeenCalled();
  });

  test('confirms_delete_refreshes_on_success_and_displays_specific_error_on_failure', async () => {
    const user = userEvent.setup();

    deleteStatusActionMock.mockResolvedValueOnce({
      ok: true,
      data: { id: STATUS_IDS.qa, name: '待验收' },
    });

    const { container } = render(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={enabledStatusesFixture}
        workflow={baseWorkflow}
        projectArchived={false}
      />,
    );

    const getQaRow = () => Array.from(container.querySelectorAll('#settings-statuses ol > li'))[2] as HTMLElement;

    await user.click(within(getQaRow()).getByRole('button', { name: '删除' }));
    const dialog1 = screen.getByRole('dialog');
    expect(dialog1.textContent).toContain('删除时将自动清理仅关联该状态的残留流转规则');
    await user.click(within(dialog1).getByRole('button', { name: '确认删除' }));

    await waitFor(() => {
      expect(deleteStatusActionMock).toHaveBeenCalledWith(projectId, STATUS_IDS.qa);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(notifySuccessMock).toHaveBeenCalledWith('已删除状态「待验收」。');
    expect(routerRefreshMock).toHaveBeenCalledTimes(1);

    const specificError = '该状态仍有活跃工作项使用，无法永久删除；如需停用，请先将相关工作项转移到其他状态后再停用。';
    deleteStatusActionMock.mockResolvedValueOnce({ ok: false, error: specificError });

    await user.click(within(getQaRow()).getByRole('button', { name: '删除' }));
    const dialog2 = screen.getByRole('dialog');
    await user.click(within(dialog2).getByRole('button', { name: '确认删除' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(specificError);
    expect(routerRefreshMock).toHaveBeenCalledTimes(1);
  });

  test('shows_clean_transition_copy_for_disabled_status_with_residual_enforced_edge', async () => {
    const user = userEvent.setup();

    const workflowWithResidualRule: ProjectWorkflowConfig = {
      ...baseWorkflow,
      rules: { task: true, requirement: false, defect: false },
      transitions: [{ itemType: 'task', fromStatusId: STATUS_IDS.todo, toStatusId: STATUS_IDS.disabledA }],
    };

    const { container } = render(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={[...enabledStatusesFixture, ...disabledStatusesFixture]}
        workflow={workflowWithResidualRule}
        projectArchived={false}
      />,
    );

    await user.click(screen.getByRole('button', { name: /已停用状态（2）/ }));
    const disabledRow = container.querySelector('#settings-statuses ul > li') as HTMLElement;
    await user.click(within(disabledRow).getByRole('button', { name: '删除' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('删除时将自动清理仅关联该状态的残留流转规则');
    expect(dialog.textContent).not.toContain('当前生效的受限流转规则');
  });

  test('clears_optimistic_status_order_once_server_order_diverges_so_ABC_to_BAC_to_ABC_is_not_overwritten', async () => {
    manageProjectStatusMock.mockResolvedValueOnce({ ok: true });

    const abc = enabledStatusesFixture;
    const bac = [
      { ...enabledStatusesFixture[1]!, position: 1 },
      { ...enabledStatusesFixture[0]!, position: 2 },
      { ...enabledStatusesFixture[2]!, position: 3 },
    ];

    const { container, rerender } = render(
      <ProjectStatusesSection projectId={projectId} statuses={abc} workflow={baseWorkflow} projectArchived={false} />,
    );

    stubEnabledRowRects(container);
    const handleDoing = screen.getByRole('button', { name: '拖动排序 进行中' });
    handleDoing.focus();

    fireEvent.keyDown(handleDoing, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowUp', code: 'ArrowUp' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    await waitFor(() => {
      expect(manageProjectStatusMock).toHaveBeenCalledTimes(1);
    });
    expect(getEnabledStatusNames(container)).toEqual(['进行中', '待办', '待验收']);

    // Server refresh delivers BAC
    rerender(
      <ProjectStatusesSection projectId={projectId} statuses={bac} workflow={baseWorkflow} projectArchived={false} />,
    );
    expect(getEnabledStatusNames(container)).toEqual(['进行中', '待办', '待验收']);

    // Later server refresh restores ABC — stale optimistic BAC must NOT override fresh ABC
    rerender(
      <ProjectStatusesSection projectId={projectId} statuses={abc} workflow={baseWorkflow} projectArchived={false} />,
    );
    expect(getEnabledStatusNames(container)).toEqual(['待办', '进行中', '待验收']);
  });

  test('keeps_english_status_grid_template_aligned_with_leading_drag_handle_column', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const css = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');
    const match = css.match(/\.mgmt-status-grid:lang\(en\)\s*\{[^}]*grid-template-columns:\s*([^;]+);/);
    expect(match?.[1]?.trim()).toMatch(/^1\.75rem\s+minmax\(0,\s*1fr\)/);
  });
});
