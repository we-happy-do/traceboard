// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { translate } from '@/shared/i18n';
import { defaultView, type Filters } from '@/shared/view-config';
import { UI_IDS, makeMember, makeProject, makeStatus, renderWithLocale } from '../support/ui-fixtures';

const mockSetWorkspaceQuery = vi.fn();

vi.mock('next/link', async () => ({ default: (await import('../support/ui-fixtures')).MockNextLink }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => `/projects/${UI_IDS.project}`,
  useSearchParams: () => new URLSearchParams(`scope=${UI_IDS.iter}`),
}));
vi.mock('nuqs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('nuqs')>()),
  useQueryStates: () => [{ q: '', scale: null, group: null, item: null, drawerProject: null }, mockSetWorkspaceQuery],
}));

import { TableToolbar } from '@/ui/table/toolbar';
import { TimelineToolbar } from '@/ui/timeline/timeline-toolbar';
import { ActiveFilterBar } from '@/ui/workspace/active-filter-bar';

const DELETED_STATUS_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const activeStatus = makeStatus({ id: UI_IDS.statusTodo, name: '待办' });
const sampleStatuses = [activeStatus];
const sampleMembers = [makeMember()];

describe('Deleted status filter preservation and one-click clear', () => {
  beforeEach(() => {
    mockSetWorkspaceQuery.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  test('ActiveFilterBar renders deleted status as 已删除状态 without raw UUID and supports single and clear-all removal', () => {
    const onUpdateFilters = vi.fn<(next: Filters) => void>();
    const { container } = render(
      <ActiveFilterBar
        filters={{ statusIds: [DELETED_STATUS_ID] }}
        statuses={sampleStatuses}
        members={sampleMembers}
        customFields={[]}
        onUpdateFilters={onUpdateFilters}
      />,
    );

    expect(container.textContent).toContain('已删除状态');
    expect(container.textContent).not.toContain(DELETED_STATUS_ID);

    fireEvent.click(screen.getByRole('button', { name: '移除筛选 状态：已删除状态' }));
    expect(onUpdateFilters).toHaveBeenLastCalledWith({});

    fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
    expect(onUpdateFilters).toHaveBeenLastCalledWith({});
  });

  test('ActiveFilterBar removes only the deleted status pill while preserving valid status filters', () => {
    const onUpdateFilters = vi.fn<(next: Filters) => void>();
    const { container } = render(
      <ActiveFilterBar
        filters={{ statusIds: [DELETED_STATUS_ID, activeStatus.id] }}
        statuses={sampleStatuses}
        members={sampleMembers}
        customFields={[]}
        onUpdateFilters={onUpdateFilters}
      />,
    );

    expect(container.textContent).toContain('已删除状态');
    expect(container.textContent).toContain('待办');
    expect(container.textContent).not.toContain(DELETED_STATUS_ID);

    fireEvent.click(screen.getByRole('button', { name: '移除筛选 状态：已删除状态' }));
    expect(onUpdateFilters).toHaveBeenLastCalledWith({ statusIds: [activeStatus.id] });
  });

  test('ActiveFilterBar renders Deleted status in English locale', () => {
    const enT = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
      translate('en', key, params);
    const { container } = render(
      <ActiveFilterBar
        filters={{ statusIds: [DELETED_STATUS_ID] }}
        statuses={sampleStatuses}
        members={sampleMembers}
        customFields={[]}
        onUpdateFilters={vi.fn()}
        t={enT}
      />,
    );

    expect(container.textContent).toContain('Deleted status');
    expect(container.textContent).not.toContain(DELETED_STATUS_ID);
    expect(screen.getByRole('button', { name: 'Remove filter Status: Deleted status' })).toBeTruthy();
  });

  test('TableToolbar filter popover exposes stale deleted status checkbox for unchecking', () => {
    const config = { ...defaultView, filters: { statusIds: [DELETED_STATUS_ID, activeStatus.id] } };
    renderWithLocale(
      'zh-CN',
      <TableToolbar
        project={makeProject()}
        path={`/projects/${UI_IDS.project}`}
        scopeValue={UI_IDS.iter}
        config={config}
        search=""
        href={`/projects/${UI_IDS.project}?scope=${UI_IDS.iter}`}
        exportHref={`/api/export?projectId=${UI_IDS.project}`}
        archived={false}
        canCreate={false}
        views={[]}
        admin={true}
        statuses={sampleStatuses}
        members={sampleMembers}
        createView={vi.fn()}
        updateView={vi.fn()}
        removeView={vi.fn()}
        createItem={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^筛选/ }));

    fireEvent.click(screen.getByRole('button', { name: '状态' }));
    expect(screen.queryByRole('button', { name: '应用' })).toBeNull();
    const deletedCheckbox = screen.getByRole('checkbox', { name: '已删除状态' }) as HTMLInputElement;
    expect(deletedCheckbox.checked).toBe(true);
    expect(document.body.textContent).not.toContain(DELETED_STATUS_ID);

    fireEvent.click(deletedCheckbox);

    expect(mockSetWorkspaceQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({ filters: { statusIds: [activeStatus.id] } }),
        cursor: null,
      }),
      expect.any(Object),
    );
  });

  test('TimelineToolbar filter popover exposes stale deleted status checkbox for unchecking', () => {
    const config = { ...defaultView, filters: { statusIds: [DELETED_STATUS_ID] } };
    renderWithLocale(
      'zh-CN',
      <TimelineToolbar
        project={makeProject()}
        href={`/projects/${UI_IDS.project}?scope=${UI_IDS.iter}&tab=timeline`}
        config={config}
        search=""
        quickFilters={[]}
        scale="week"
        group="hierarchy"
        showConnectors={true}
        hasTodayInViewport={true}
        members={sampleMembers}
        statuses={sampleStatuses}
        canCreate={false}
        onScrollToday={vi.fn()}
        onToggleConnectors={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^筛选/ }));

    fireEvent.click(screen.getByRole('button', { name: '状态' }));
    expect(screen.queryByRole('button', { name: '应用' })).toBeNull();
    const deletedCheckbox = screen.getByRole('checkbox', { name: '已删除状态' }) as HTMLInputElement;
    expect(deletedCheckbox.checked).toBe(true);
    expect(document.body.textContent).not.toContain(DELETED_STATUS_ID);

    fireEvent.click(deletedCheckbox);

    expect(mockSetWorkspaceQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({ filters: {} }),
        cursor: null,
      }),
      expect.any(Object),
    );
  });
});
