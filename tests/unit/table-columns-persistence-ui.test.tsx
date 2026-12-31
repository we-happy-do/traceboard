// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SavedView } from '@/server/views/preferences';
import type { TableResult } from '@/server/views/queries';
import { customFieldColumnKey, defaultView, type ViewConfig } from '@/shared/view-config';
import type { CustomFieldDef } from '@/shared/work-item-types';
import { UI_IDS, makeMember, makeProject, makeStatus, makeTableRow, renderWithLocale } from '../support/ui-fixtures';

const mockSetWorkspaceQuery = vi.fn();
let mockWorkspaceQueryConfig: ViewConfig | null = null;

vi.mock('next/link', async () => ({ default: (await import('../support/ui-fixtures')).MockNextLink }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => `/projects/${UI_IDS.project}`,
  useSearchParams: () => new URLSearchParams(`scope=${UI_IDS.iter}`),
}));
vi.mock('nuqs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('nuqs')>()),
  useQueryStates: () => [
    { q: '', config: mockWorkspaceQueryConfig, scale: null, group: null, item: null, drawerProject: null },
    mockSetWorkspaceQuery,
  ],
}));

import {
  readStoredTableColumns,
  saveDefaultTableColumns,
  tableColumnsStorageKey,
} from '@/ui/table/table-columns-storage';
import { TableWorkspaceShell } from '@/ui/table/table-workspace-shell';

const CF_MODULE_ID = '11111111-2222-4333-8444-555555555551';
const CF_MODULE_KEY = customFieldColumnKey(CF_MODULE_ID);

const customFieldModule: CustomFieldDef = {
  id: CF_MODULE_ID,
  projectId: UI_IDS.project,
  name: '模块',
  fieldType: 'single_select',
  enabled: true,
  required: false,
  showInTable: true,
  showInBoard: false,
  position: 0,
  options: [],
};

const sampleResult: TableResult = {
  kind: 'flat',
  items: [makeTableRow()],
  nextCursor: null,
  summary: { totalCount: 1, estimateDaysSum: 0, estimateDaysCount: 0, dedupedParentCount: 0 },
};

function renderShell(options?: {
  config?: ViewConfig;
  selectedView?: SavedView;
  hasExplicitConfig?: boolean;
  customFields?: CustomFieldDef[];
}) {
  const project = makeProject();
  const statuses = [makeStatus()];
  const members = [makeMember()];
  const customFields = options?.customFields ?? [customFieldModule];
  const config = options?.config ?? {
    ...defaultView,
    columns: [...defaultView.columns, CF_MODULE_KEY],
  };
  const path = `/projects/${project.id}`;
  const href = `${path}?scope=${UI_IDS.iter}`;
  const exportHref = `${path}/export?scope=${UI_IDS.iter}`;

  return renderWithLocale(
    'zh-CN',
    <TableWorkspaceShell
      hasExplicitConfig={options?.hasExplicitConfig}
      toolbarProps={{
        project,
        path,
        scopeValue: UI_IDS.iter,
        config,
        search: '',
        href,
        exportHref,
        archived: false,
        canCreate: true,
        views: options?.selectedView ? [options.selectedView] : [],
        selectedView: options?.selectedView,
        admin: true,
        statuses,
        members,
        customFields,
        createView: vi.fn(async () => {}),
        updateView: vi.fn(async () => {}),
        removeView: vi.fn(async () => {}),
        createItem: vi.fn(async () => ({ ok: true as const, item: { id: UI_IDS.item, number: 1, title: '新建' } })),
      }}
      tableProps={{
        project,
        scope: { kind: 'iteration', iterationId: UI_IDS.iter },
        statuses,
        members,
        iterations: [],
        config,
        result: sampleResult,
        archived: false,
        canCreate: true,
        href,
        customFields,
        mutate: vi.fn(async () => ({ ok: true as const })),
        createItem: vi.fn(async () => ({ ok: true as const, item: { id: UI_IDS.item, number: 1, title: '新建' } })),
      }}
    />,
  );
}

describe('TableWorkspaceShell default column persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockSetWorkspaceQuery.mockReset();
    mockWorkspaceQueryConfig = null;
  });

  afterEach(() => {
    cleanup();
  });

  test('restores persisted column order, titlePinned, exportHref, and preserves columns on header sort in default view', () => {
    saveDefaultTableColumns(UI_IDS.project, ['number', 'title', CF_MODULE_KEY, 'status'], false, [customFieldModule]);

    renderShell({ hasExplicitConfig: false });

    const headers = screen.getAllByRole('columnheader').map((el) => el.textContent?.trim() ?? '');
    expect(headers).toContain('模块');
    expect(headers.indexOf('模块')).toBe(headers.indexOf('标题') + 1);
    expect(headers).not.toContain('负责人');

    // Open 更多 popover and verify CSV exportHref includes persisted columns
    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    const exportLink = screen.getByRole('link', { name: '导出 CSV' });
    const exportUrl = new URL(exportLink.getAttribute('href')!, 'http://localhost');
    const exportConfig = JSON.parse(exportUrl.searchParams.get('config')!) as ViewConfig;
    expect(exportConfig.columns).toEqual(['number', 'title', CF_MODULE_KEY, 'status']);
    expect(exportConfig.titlePinned).toBe(false);

    // Header sort click preserves persisted columns instead of resetting to server default
    fireEvent.click(screen.getByRole('button', { name: '按状态排序' }));
    expect(mockSetWorkspaceQuery).toHaveBeenCalledTimes(1);
    const updater = mockSetWorkspaceQuery.mock.calls[0]?.[0] as (prev: { config: ViewConfig | null }) => {
      config: ViewConfig;
    };
    const next = updater({ config: null });
    expect(next.config.columns).toEqual(['number', 'title', CF_MODULE_KEY, 'status']);
    expect(next.config.titlePinned).toBe(false);
    cleanup();

    // Pinned title preference is also restored
    saveDefaultTableColumns(UI_IDS.project, ['number', 'title', CF_MODULE_KEY, 'status'], true, [customFieldModule]);
    renderShell({ hasExplicitConfig: false });
    const titleHeader = screen.getByRole('columnheader', { name: /标题/ });
    expect(titleHeader.className).toContain('work-table-pinned');
  });

  test('persists columns and titlePinned to localStorage when applying column settings in default view', () => {
    renderShell({ hasExplicitConfig: false });

    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    fireEvent.click(screen.getByLabelText('冻结标题列'));
    fireEvent.click(screen.getByRole('button', { name: '应用' }));

    const stored = readStoredTableColumns(UI_IDS.project, window.localStorage);
    expect(stored).not.toBeNull();
    expect(stored!.titlePinned).toBe(true);
    expect(stored!.columns).toContain(CF_MODULE_KEY);
    expect(stored!.knownCustomFieldIds).toEqual([CF_MODULE_ID]);
  });

  test('does not override explicit URL config or saved view, and does not overwrite localStorage from a saved view', () => {
    saveDefaultTableColumns(UI_IDS.project, ['number', 'title', CF_MODULE_KEY], true, [customFieldModule]);
    const savedView: SavedView = {
      id: '99999999-2222-4333-8444-555555555555',
      kind: 'team',
      name: '团队视图',
      config: { ...defaultView, columns: ['number', 'title', 'status'], titlePinned: false },
    };

    // 1. Explicit URL config takes precedence over localStorage
    renderShell({
      hasExplicitConfig: true,
      config: { ...defaultView, columns: ['number', 'title', 'priority'], titlePinned: false },
    });
    const explicitHeaders = screen.getAllByRole('columnheader').map((el) => el.textContent?.trim() ?? '');
    expect(explicitHeaders).toContain('优先级');
    expect(explicitHeaders).not.toContain('模块');
    cleanup();

    // 2. Saved view takes precedence and applying column settings does not touch localStorage
    const beforeRaw = window.localStorage.getItem(tableColumnsStorageKey(UI_IDS.project));
    renderShell({
      hasExplicitConfig: false,
      selectedView: savedView,
      config: savedView.config,
    });
    const savedHeaders = screen.getAllByRole('columnheader').map((el) => el.textContent?.trim() ?? '');
    expect(savedHeaders).toContain('状态');
    expect(savedHeaders).not.toContain('模块');

    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    fireEvent.click(screen.getByLabelText('冻结标题列'));
    fireEvent.click(screen.getByRole('button', { name: '应用' }));
    expect(window.localStorage.getItem(tableColumnsStorageKey(UI_IDS.project))).toBe(beforeRaw);
  });
});
