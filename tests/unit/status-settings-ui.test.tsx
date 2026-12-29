// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Status } from '@/shared/work-item-types';
import type { ProjectWorkflowConfig } from '@/shared/workflow-helpers';
import { UI_IDS, makeStatus, makeWorkflow } from '../support/ui-fixtures';

const routerRefreshMock = vi.fn();
const notifySuccessMock = vi.fn();
const changeSettingsMock = vi.fn();
const deleteStatusActionMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefreshMock }),
}));
vi.mock('next/link', async () => ({ default: (await import('../support/ui-fixtures')).MockNextLink }));
vi.mock('@/ui/workspace/toast', () => ({ notifySuccess: (...args: unknown[]) => notifySuccessMock(...args) }));
vi.mock('@/actions/project', () => ({
  changeSettings: (...args: unknown[]) => changeSettingsMock(...args),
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
    deleteStatusActionMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('collapses_disabled_statuses_by_default_with_count_and_expands_for_enable_and_delete', async () => {
    const { ProjectStatusesSection } = await import('@/ui/settings/project-statuses-section');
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
      expect(scoped.queryByRole('button', { name: '上移' })).not.toBeInTheDocument();
      expect(scoped.queryByRole('button', { name: '下移' })).not.toBeInTheDocument();
    }
  });

  test('computes_enabled_reorder_boundaries_ignoring_interleaved_disabled_statuses', async () => {
    const { ProjectStatusesSection } = await import('@/ui/settings/project-statuses-section');

    const interleaved: Status[] = [
      makeStatus({ id: STATUS_IDS.disabledA, name: 'D0', position: 1, enabled: false, isDefault: false }),
      makeStatus({ id: STATUS_IDS.todo, name: 'E1', position: 2, enabled: true, isDefault: true }),
      makeStatus({ id: STATUS_IDS.disabledB, name: 'D1', position: 3, enabled: false, isDefault: false }),
      makeStatus({ id: STATUS_IDS.doing, name: 'E2', position: 4, enabled: true, isDefault: false }),
    ];

    const { container } = render(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={interleaved}
        workflow={baseWorkflow}
        projectArchived={false}
      />,
    );

    const rows = Array.from(container.querySelectorAll('#settings-statuses ol > li')) as HTMLElement[];
    expect(rows).toHaveLength(2);

    const rowE1 = within(rows[0]);
    expect(rowE1.getByRole('button', { name: '上移' })).toBeDisabled();
    expect(rowE1.getByRole('button', { name: '下移' })).toBeEnabled();

    const rowE2 = within(rows[1]);
    expect(rowE2.getByRole('button', { name: '上移' })).toBeEnabled();
    expect(rowE2.getByRole('button', { name: '下移' })).toBeDisabled();
  });

  test('opens_delete_confirm_dialog_showing_saved_name_types_and_warnings_even_after_unsaved_edit', async () => {
    const { ProjectStatusesSection } = await import('@/ui/settings/project-statuses-section');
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
    const { ProjectStatusesSection } = await import('@/ui/settings/project-statuses-section');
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

  test('updates_counts_and_disables_reorder_under_type_filter_and_archived_project', async () => {
    const { ProjectStatusesSection } = await import('@/ui/settings/project-statuses-section');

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

    for (const row of enabledRows) {
      const scoped = within(row);
      expect(scoped.getByRole('button', { name: '上移' })).toBeDisabled();
      expect(scoped.getByRole('button', { name: '下移' })).toBeDisabled();
      expect(scoped.getByRole('button', { name: '删除' })).toBeEnabled();
    }

    rerender(
      <ProjectStatusesSection
        projectId={projectId}
        statuses={[...enabledStatusesFixture, ...disabledStatusesFixture]}
        workflow={baseWorkflow}
        selectedType="requirement"
        projectArchived={true}
      />,
    );

    const archivedRows = Array.from(container.querySelectorAll('#settings-statuses ol > li')) as HTMLElement[];
    for (const row of archivedRows) {
      expect(within(row).getByRole('button', { name: '删除' })).toBeDisabled();
    }
  });

  test('shows_clean_transition_copy_for_disabled_status_with_residual_enforced_edge', async () => {
    const { ProjectStatusesSection } = await import('@/ui/settings/project-statuses-section');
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
});
