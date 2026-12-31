// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { customFieldColumnKey, defaultView, type ViewConfig } from '@/shared/view-config';
import type { CustomFieldDef } from '@/shared/work-item-types';
import {
  applyStoredTableColumns,
  collectKnownCustomFieldIds,
  getServerTableColumnsSnapshot,
  getTableColumnsSnapshot,
  parseStoredTableColumns,
  readStoredTableColumns,
  saveDefaultTableColumns,
  serializeStoredTableColumns,
  subscribeTableColumns,
  tableColumnsStorageKey,
  writeStoredTableColumns,
} from '@/ui/table/table-columns-storage';

const CF_A = 'abcdef11-2222-4333-8444-555555555551';
const CF_B = '11111111-2222-3333-4444-555555555552';
const CF_C = '11111111-2222-3333-4444-555555555553';
const CF_DELETED = '11111111-2222-3333-4444-555555555559';

function makeField(overrides: Partial<CustomFieldDef> & { id: string; name: string }): CustomFieldDef {
  return {
    projectId: 'proj-1',
    fieldType: 'single_select',
    enabled: true,
    required: false,
    showInTable: true,
    showInBoard: false,
    position: 0,
    options: [],
    ...overrides,
  };
}

describe('table-columns-storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('builds per-project storage keys with the kanban:table-columns prefix', () => {
    expect(tableColumnsStorageKey('proj-1')).toBe('kanban:table-columns:proj-1');
    expect(tableColumnsStorageKey('proj-2')).toBe('kanban:table-columns:proj-2');
  });

  it('round-trips valid v1 payloads and normalizes keys and deduplication', () => {
    const serialized = serializeStoredTableColumns({
      columns: [
        'number',
        'title',
        `cf:${CF_A.toUpperCase()}` as `cf:${string}`,
        customFieldColumnKey(CF_A),
        'title',
        'status',
      ],
      titlePinned: true,
      knownCustomFieldIds: [CF_A.toUpperCase(), CF_B, CF_A],
    });
    const parsed = parseStoredTableColumns(serialized);
    expect(parsed).toEqual({
      v: 1,
      columns: ['number', 'title', customFieldColumnKey(CF_A), 'status'],
      titlePinned: true,
      knownCustomFieldIds: [CF_A, CF_B],
    });
  });

  it('returns null for corrupt, wrong-version, or empty payloads', () => {
    expect(parseStoredTableColumns(null)).toBeNull();
    expect(parseStoredTableColumns('')).toBeNull();
    expect(parseStoredTableColumns('{not-json')).toBeNull();
    expect(parseStoredTableColumns(JSON.stringify({ v: 2, columns: ['title'], titlePinned: false }))).toBeNull();
    expect(parseStoredTableColumns(JSON.stringify({ v: 1, columns: 'title', titlePinned: false }))).toBeNull();
    expect(parseStoredTableColumns(JSON.stringify({ v: 1, columns: [], titlePinned: false }))).toBeNull();
    expect(parseStoredTableColumns(JSON.stringify({ v: 1, columns: ['bogus'], titlePinned: false }))).toBeNull();
    expect(parseStoredTableColumns(JSON.stringify({ v: 1, columns: ['title'], titlePinned: 'yes' }))).toBeNull();
  });

  it('applies stored column order, hidden columns, and titlePinned while preserving base filters/group/sort', () => {
    const fieldA = makeField({ id: CF_A, name: '模块', position: 0 });
    const baseConfig: ViewConfig = {
      ...defaultView,
      filters: { priorities: ['high'] },
      groupBy: ['status'],
      sort: [{ key: 'priority', direction: 'desc' }],
      columns: [...defaultView.columns, customFieldColumnKey(CF_A)],
      titlePinned: false,
    };
    const stored = parseStoredTableColumns(
      serializeStoredTableColumns({
        columns: ['number', 'title', customFieldColumnKey(CF_A), 'status'],
        titlePinned: true,
        knownCustomFieldIds: [CF_A],
      }),
    );

    const resolved = applyStoredTableColumns(baseConfig, stored, [fieldA]);
    expect(resolved.columns).toEqual(['number', 'title', customFieldColumnKey(CF_A), 'status']);
    expect(resolved.titlePinned).toBe(true);
    expect(resolved.filters).toEqual(baseConfig.filters);
    expect(resolved.groupBy).toEqual(baseConfig.groupBy);
    expect(resolved.sort).toEqual(baseConfig.sort);
  });

  it('returns baseConfig unchanged when stored preference is null', () => {
    const resolved = applyStoredTableColumns(defaultView, null, []);
    expect(resolved).toBe(defaultView);
  });

  it('silently drops disabled or deleted custom fields and ensures title column exists', () => {
    const disabledField = makeField({ id: CF_A, name: '停用字段', enabled: false });
    const activeField = makeField({ id: CF_B, name: '正常字段', enabled: true, position: 1 });
    const stored = parseStoredTableColumns(
      serializeStoredTableColumns({
        columns: ['number', customFieldColumnKey(CF_A), customFieldColumnKey(CF_DELETED), customFieldColumnKey(CF_B)],
        titlePinned: false,
        knownCustomFieldIds: [CF_A, CF_B, CF_DELETED],
      }),
    );

    const resolved = applyStoredTableColumns(defaultView, stored, [disabledField, activeField]);
    expect(resolved.columns).toEqual(['title', 'number', customFieldColumnKey(CF_B)]);
  });

  it('appends newly added showInTable custom fields while keeping explicitly hidden known fields hidden', () => {
    const hiddenKnown = makeField({ id: CF_A, name: '已隐藏字段', showInTable: true, position: 0 });
    const newlyAddedVisible = makeField({ id: CF_B, name: '新增表列', showInTable: true, position: 1 });
    const newlyAddedHidden = makeField({ id: CF_C, name: '仅详情字段', showInTable: false, position: 2 });

    const stored = parseStoredTableColumns(
      serializeStoredTableColumns({
        columns: ['number', 'title', 'status'],
        titlePinned: false,
        knownCustomFieldIds: [CF_A],
      }),
    );

    const resolved = applyStoredTableColumns(defaultView, stored, [hiddenKnown, newlyAddedVisible, newlyAddedHidden]);
    expect(resolved.columns).toEqual(['number', 'title', 'status', customFieldColumnKey(CF_B)]);
  });

  it('collects known custom field ids from enabled showInTable fields and visible custom columns', () => {
    const fields = [
      makeField({ id: CF_A, name: '表列', enabled: true, showInTable: true }),
      makeField({ id: CF_B, name: '非表列但展示', enabled: true, showInTable: false }),
      makeField({ id: CF_C, name: '停用表列', enabled: false, showInTable: true }),
    ];
    const known = collectKnownCustomFieldIds(['title', customFieldColumnKey(CF_B)], fields);
    expect(known).toEqual([CF_A, CF_B]);
  });

  it('reads/writes gracefully when localStorage throws and isolates per project', () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readStoredTableColumns('proj-1', throwingStorage)).toBeNull();
    expect(() =>
      writeStoredTableColumns(
        'proj-1',
        { columns: ['title'], titlePinned: false, knownCustomFieldIds: [] },
        throwingStorage,
      ),
    ).not.toThrow();

    expect(getServerTableColumnsSnapshot()).toBeNull();

    const listener1 = vi.fn();
    const listener2 = vi.fn();
    const unsub1 = subscribeTableColumns('proj-1', listener1);
    const unsub2 = subscribeTableColumns('proj-2', listener2);

    const fieldA = makeField({ id: CF_A, name: '模块' });
    saveDefaultTableColumns('proj-1', ['number', 'title', customFieldColumnKey(CF_A)], true, [fieldA]);

    expect(listener1).toHaveBeenCalledTimes(1);
    expect(listener2).not.toHaveBeenCalled();

    const snap1a = getTableColumnsSnapshot('proj-1');
    const snap1b = getTableColumnsSnapshot('proj-1');
    expect(snap1a).toBe(snap1b);
    expect(snap1a).toEqual({
      v: 1,
      columns: ['number', 'title', customFieldColumnKey(CF_A)],
      titlePinned: true,
      knownCustomFieldIds: [CF_A],
    });
    expect(getTableColumnsSnapshot('proj-2')).toBeNull();

    unsub1();
    unsub2();
  });
});
