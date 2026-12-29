import { describe, expect, test } from 'vitest';
import { buildBoard, optimisticReorderBoardColumns, type BoardCard } from '@/shared/board-model';
import { hasOrderChanged, mergeStatusOrder, reorderItemsByIds } from '@/shared/status-order';
import type { Status } from '@/shared/work-item-types';

const makeStatus = (id: string, position: number, enabled = true): Status => ({
  id,
  name: id,
  color: null,
  position,
  enabled,
  isDefault: false,
  applicableTypes: ['task', 'requirement', 'defect'],
  category: 'started',
});

const makeCard = (id: string, extra: Partial<BoardCard> = {}): BoardCard => ({
  id,
  number: 1,
  title: id,
  type: 'task',
  statusId: 'A',
  assigneeId: null,
  assigneeName: null,
  assigneeActive: null,
  priority: 'normal',
  startDate: null,
  dueDate: null,
  estimateDays: null,
  estimateRolledUp: false,
  createdAt: '2026-01-01T00:00:00Z',
  version: 1,
  childProgress: null,
  blockedByCount: 0,
  customFields: {},
  ...extra,
});

describe('status-order helpers', () => {
  test('mergeStatusOrder preserves hidden and disabled slots when dragging across multiple items', () => {
    expect(mergeStatusOrder(['A', 'H', 'B', 'C'], ['C', 'A', 'B'])).toEqual(['C', 'H', 'A', 'B']);
    expect(mergeStatusOrder(['D0', 'A', 'H_type', 'D1', 'B', 'C', 'D2'], ['C', 'A', 'B'])).toEqual([
      'D0',
      'C',
      'H_type',
      'D1',
      'A',
      'B',
      'D2',
    ]);
  });

  test('mergeStatusOrder rejects duplicates, unknown IDs, or length mismatch with null', () => {
    expect(mergeStatusOrder(['A', 'B', 'C'], ['A', 'A'])).toBeNull();
    expect(mergeStatusOrder(['A', 'B', 'C'], ['A', 'X'])).toBeNull();
    expect(mergeStatusOrder(['A', 'A', 'B'], ['A', 'B'])).toBeNull();
    expect(mergeStatusOrder(['A', 'B'], [])).toEqual(['A', 'B']);
  });

  test('hasOrderChanged compares exact order', () => {
    expect(hasOrderChanged(['A', 'B', 'C'], ['A', 'B', 'C'])).toBe(false);
    expect(hasOrderChanged(['A', 'B', 'C'], ['C', 'A', 'B'])).toBe(true);
    expect(hasOrderChanged(['A', 'B'], ['A', 'B', 'C'])).toBe(true);
  });

  test('reorderItemsByIds moves item objects intact by key order and falls back on mismatch', () => {
    const rules = [
      { key: 'priority', direction: 'desc' as const },
      { key: 'dueDate', direction: 'asc' as const },
      { key: 'number', direction: 'asc' as const },
    ];
    expect(reorderItemsByIds(rules, ['number', 'priority', 'dueDate'], (r) => r.key)).toEqual([
      { key: 'number', direction: 'asc' },
      { key: 'priority', direction: 'desc' },
      { key: 'dueDate', direction: 'asc' },
    ]);
    expect(reorderItemsByIds(rules, ['number', 'unknown'], (r) => r.key)).toEqual(rules);
    expect(reorderItemsByIds(rules, ['number', 'number', 'dueDate'], (r) => r.key)).toEqual(rules);
  });

  test('optimisticReorderBoardColumns syncs every swimlane including empty columns without mutating cards', () => {
    const statuses = [makeStatus('A', 1), makeStatus('B', 2), makeStatus('C', 3)];
    const cards = [
      makeCard('alice-a-1', { statusId: 'A', assigneeId: 'alice', assigneeName: 'Alice', priority: 'urgent' }),
      makeCard('alice-a-2', { statusId: 'A', assigneeId: 'alice', assigneeName: 'Alice', priority: 'normal' }),
      makeCard('alice-b-1', { statusId: 'B', assigneeId: 'alice', assigneeName: 'Alice' }),
      makeCard('bob-b-1', { statusId: 'B', assigneeId: 'bob', assigneeName: 'Bob' }),
      makeCard('bob-c-1', { statusId: 'C', assigneeId: 'bob', assigneeName: 'Bob', priority: 'high' }),
      makeCard('bob-c-2', { statusId: 'C', assigneeId: 'bob', assigneeName: 'Bob', priority: 'low' }),
    ];

    const board = buildBoard(statuses, cards, true);
    const reordered = optimisticReorderBoardColumns(board, ['C', 'A', 'B']);

    expect(reordered.lanes.map((lane) => lane.id)).toEqual(['alice', 'bob']);

    const aliceLane = reordered.lanes.find((lane) => lane.id === 'alice')!;
    const bobLane = reordered.lanes.find((lane) => lane.id === 'bob')!;

    expect(aliceLane.columns.map((col) => col.status.id)).toEqual(['C', 'A', 'B']);
    expect(bobLane.columns.map((col) => col.status.id)).toEqual(['C', 'A', 'B']);

    expect(bobLane.columns[1].items).toEqual([]);
    expect(aliceLane.columns[1].items.map((item) => [item.id, item.statusId, item.assigneeId])).toEqual([
      ['alice-a-1', 'A', 'alice'],
      ['alice-a-2', 'A', 'alice'],
    ]);
    expect(aliceLane.columns[2].items.map((item) => [item.id, item.statusId, item.assigneeId])).toEqual([
      ['alice-b-1', 'B', 'alice'],
    ]);
    expect(bobLane.columns[0].items.map((item) => [item.id, item.statusId, item.assigneeId])).toEqual([
      ['bob-c-1', 'C', 'bob'],
      ['bob-c-2', 'C', 'bob'],
    ]);
    expect(bobLane.columns[2].items.map((item) => [item.id, item.statusId, item.assigneeId])).toEqual([
      ['bob-b-1', 'B', 'bob'],
    ]);
  });

  test('optimisticReorderBoardColumns preserves unlisted trailing columns defensively', () => {
    const statuses = [makeStatus('A', 1), makeStatus('B', 2), makeStatus('C', 3), makeStatus('D', 4)];
    const board = buildBoard(statuses, [makeCard('c1', { statusId: 'D' })], false);
    const reordered = optimisticReorderBoardColumns(board, ['C', 'A']);

    expect(reordered.lanes[0].columns.map((col) => col.status.id)).toEqual(['C', 'A', 'B', 'D']);
    expect(reordered.lanes[0].columns[3].items.map((item) => item.id)).toEqual(['c1']);
  });
});
