import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DomainError, type Actor } from '@/shared/contracts';
import { customFieldColumnKey, defaultView, type ViewConfig } from '@/shared/view-config';
import type { SavedView } from '@/server/views/preferences';

const mockSaveView = vi.fn();
const mockDeleteView = vi.fn();
const mockRevalidatePath = vi.fn();

vi.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock('@/server/views/preferences', () => ({
  saveView: (...args: unknown[]) => mockSaveView(...args),
  deleteView: (...args: unknown[]) => mockDeleteView(...args),
  rememberScope: vi.fn(),
  urlScope: vi.fn(),
}));

const testActor: Actor = { kind: 'user', userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' };

vi.mock('@/actions/session', () => ({
  withProtectedForm: async (
    handler: (actor: Actor) => Promise<string>,
    options: { errorPath?: (code: string) => string },
  ) => {
    try {
      return await handler(testActor);
    } catch (error) {
      if (error instanceof DomainError && options.errorPath) {
        return options.errorPath(error.code);
      }
      throw error;
    }
  },
}));

import { changeSavedView } from '@/actions/project-views';

const PROJECT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CF_ID = 'abcdef11-2222-4333-8444-555555555551';
const CF_KEY = customFieldColumnKey(CF_ID);

describe('changeSavedView columnLayout handling', () => {
  beforeEach(() => {
    mockSaveView.mockReset();
    mockDeleteView.mockReset();
    mockRevalidatePath.mockReset();
    mockSaveView.mockResolvedValue({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' });
  });

  it('merges validated columnLayout into bound config when creating a view', async () => {
    const boundConfig: ViewConfig = {
      ...defaultView,
      filters: { priorities: ['high'] },
      groupBy: ['status'],
      sort: [{ key: 'priority', direction: 'desc' }],
    };
    const form = new FormData();
    form.set('name', '本地列视图');
    form.set('kind', 'personal');
    form.set(
      'columnLayout',
      JSON.stringify({
        columns: ['number', 'title', CF_KEY, 'status'],
        titlePinned: true,
      }),
    );

    await changeSavedView(PROJECT_ID, { scope: 'backlog' }, boundConfig, undefined, 'create', form);

    expect(mockSaveView).toHaveBeenCalledTimes(1);
    expect(mockSaveView).toHaveBeenCalledWith(testActor, PROJECT_ID, {
      kind: 'personal',
      name: '本地列视图',
      config: {
        ...boundConfig,
        columns: ['number', 'title', CF_KEY, 'status'],
        titlePinned: true,
      },
    });
  });

  it('keeps bound config unchanged when columnLayout is omitted on create', async () => {
    const form = new FormData();
    form.set('name', '默认视图');
    form.set('kind', 'personal');

    await changeSavedView(PROJECT_ID, { scope: 'backlog' }, defaultView, undefined, 'create', form);

    expect(mockSaveView).toHaveBeenCalledWith(testActor, PROJECT_ID, {
      kind: 'personal',
      name: '默认视图',
      config: defaultView,
    });
  });

  it('rejects invalid columnLayout without calling saveView', async () => {
    const badJsonForm = new FormData();
    badJsonForm.set('name', '坏JSON');
    badJsonForm.set('kind', 'personal');
    badJsonForm.set('columnLayout', '{invalid');

    await changeSavedView(PROJECT_ID, { scope: 'backlog' }, defaultView, undefined, 'create', badJsonForm);
    expect(mockSaveView).not.toHaveBeenCalled();

    const missingTitleForm = new FormData();
    missingTitleForm.set('name', '缺标题列');
    missingTitleForm.set('kind', 'personal');
    missingTitleForm.set('columnLayout', JSON.stringify({ columns: ['number', 'status'], titlePinned: false }));

    await changeSavedView(PROJECT_ID, { scope: 'backlog' }, defaultView, undefined, 'create', missingTitleForm);
    expect(mockSaveView).not.toHaveBeenCalled();
  });

  it('does not apply columnLayout on update', async () => {
    const selected: SavedView = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      kind: 'personal',
      name: '已有视图',
      config: defaultView,
    };
    const form = new FormData();
    form.set('name', '更新后视图');
    form.set('columnLayout', JSON.stringify({ columns: ['title'], titlePinned: true }));

    await changeSavedView(PROJECT_ID, { scope: 'backlog' }, defaultView, selected, 'update', form);

    expect(mockSaveView).toHaveBeenCalledWith(testActor, PROJECT_ID, {
      id: selected.id,
      kind: selected.kind,
      name: '更新后视图',
      config: defaultView,
    });
  });
});
