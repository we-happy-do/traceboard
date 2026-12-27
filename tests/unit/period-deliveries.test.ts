import { expect, test } from 'vitest';
import { computePeriodDelivered, type ReplayEvent } from '../../src/server/reporting/burndown';
import type { ItemSnapshot } from '../../src/server/work-items/events';
test('交付归属最后完成时负责人，跨午夜改派和重开不会重复计入', () => {
  const after: ItemSnapshot = {
    assigneeId: 'a',
    archivedAt: null,
    scope: { kind: 'iteration', iterationId: 'i' },
    statusCategory: 'completed',
    statusId: 'c',
    type: 'task',
  };
  const first: ReplayEvent = {
    id: '1',
    itemId: 'x',
    kind: 'created',
    occurredAt: '2026-03-31T16:00:00Z',
    before: null,
    after,
  };
  const next = { ...after, assigneeId: 'b' };
  const events: ReplayEvent[] = [
    first,
    { ...first, id: '2', kind: 'assignee', occurredAt: '2026-04-01T11:00:00Z', before: after, after: next },
  ];
  const collect = (parent = false) =>
    computePeriodDelivered({
      startDate: '2026-04-01',
      endDate: '2026-04-03',
      today: '2026-04-04',
      tz: 'Asia/Shanghai',
      type: 'all',
      events,
      scopeMatcher: (s) => s.scope.kind === 'iteration',
      itemMeta: new Map([['x', { estimateDays: 6, parentId: null }]]),
      suppressedParentIds: new Set(parent ? ['x'] : []),
    }).rows;
  expect(collect()).toMatchObject([{ assigneeId: 'a', days: 6, completionDate: '2026-04-01' }]);
  const reopened = { ...next, statusCategory: 'started' as const };
  events.push({ ...first, id: '3', kind: 'status', occurredAt: '2026-04-02T00:00Z', before: next, after: reopened });
  expect(collect()).toEqual([]);
  events.push({ ...first, id: '4', kind: 'status', occurredAt: '2026-04-03T00:00Z', before: reopened, after: next });
  expect(collect()).toMatchObject([{ assigneeId: 'b', days: 6 }]);
  expect(collect(true)).toMatchObject([{ days: 0 }]);
});
test('在另一迭代重做后再移回，不沿用首次交付', () => {
  const done: ItemSnapshot = {
    scope: { kind: 'iteration', iterationId: 'a' },
    archivedAt: null,
    statusCategory: 'completed',
    assigneeId: 'one',
    type: 'task',
    statusId: 'c',
  };
  const active: ItemSnapshot = { ...done, statusCategory: 'started' };
  const other: ItemSnapshot = { ...done, scope: { kind: 'iteration', iterationId: 'b' }, assigneeId: 'two' };
  const states = [done, active, other, done];
  const events = states.map((after, i): ReplayEvent => ({
    id: String(i),
    itemId: 'x',
    kind: i === 0 ? 'created' : i === 3 ? 'moved' : 'status',
    occurredAt: '2026-04-0' + (i + 1) + 'T00:00Z',
    before: states[i - 1] ?? null,
    after,
  }));
  expect(
    computePeriodDelivered({
      events,
      type: 'all',
      tz: 'UTC',
      startDate: '2026-04-01',
      endDate: '2026-04-06',
      today: '2026-04-06',
      scopeMatcher: (s) => s.scope.kind === 'iteration' && s.scope.iterationId === 'a',
      itemMeta: new Map(),
      suppressedParentIds: new Set(),
    }).rows,
  ).toHaveLength(0);
});

test('历史交付按期末快照计算父项抑制与子项数，不受期末后归档或新拆子项影响', () => {
  const scope = { kind: 'iteration' as const, iterationId: 'i' };
  const parentDone: ItemSnapshot = {
    scope,
    archivedAt: null,
    statusCategory: 'completed',
    assigneeId: 'u1',
    type: 'requirement',
    statusId: 'done',
  };
  const childDone: ItemSnapshot = {
    scope,
    archivedAt: null,
    statusCategory: 'completed',
    assigneeId: 'u1',
    type: 'task',
    statusId: 'done',
  };
  const events: ReplayEvent[] = [
    { id: '1', itemId: 'p1', kind: 'created', occurredAt: '2026-04-02T01:00:00Z', before: null, after: parentDone },
    { id: '2', itemId: 'c1', kind: 'created', occurredAt: '2026-04-02T02:00:00Z', before: null, after: childDone },
    // 期末后（4/15）将父子项移出迭代，且另一个历史已完成父项 p2 直到 4/20 才拆出子项 c2
    {
      id: '3',
      itemId: 'p1',
      kind: 'moved',
      occurredAt: '2026-04-15T00:00:00Z',
      before: parentDone,
      after: { ...parentDone, scope: { kind: 'backlog' } },
    },
    {
      id: '4',
      itemId: 'c1',
      kind: 'moved',
      occurredAt: '2026-04-15T00:01:00Z',
      before: childDone,
      after: { ...childDone, scope: { kind: 'backlog' } },
    },
    { id: '5', itemId: 'p2', kind: 'created', occurredAt: '2026-04-03T01:00:00Z', before: null, after: parentDone },
    { id: '6', itemId: 'c2', kind: 'created', occurredAt: '2026-04-20T01:00:00Z', before: null, after: childDone },
  ];
  const itemMeta = new Map([
    ['p1', { estimateDays: 5, parentId: null }],
    ['c1', { estimateDays: 3, parentId: 'p1' }],
    ['p2', { estimateDays: 4, parentId: null }],
    ['c2', { estimateDays: 2, parentId: 'p2' }],
  ]);

  const result = computePeriodDelivered({
    startDate: '2026-04-01',
    endDate: '2026-04-10',
    today: '2026-04-25',
    tz: 'UTC',
    type: 'all',
    events,
    scopeMatcher: (s) => s.scope.kind === 'iteration' && s.scope.iterationId === 'i',
    itemMeta,
  });

  expect(result.rows).toEqual([
    {
      itemId: 'p1',
      assigneeId: 'u1',
      completionDate: '2026-04-02',
      days: 0,
      suppressedByChildren: true,
      childCount: 1,
    },
    {
      itemId: 'c1',
      assigneeId: 'u1',
      completionDate: '2026-04-02',
      days: 3,
      suppressedByChildren: false,
      childCount: 0,
    },
    {
      itemId: 'p2',
      assigneeId: 'u1',
      completionDate: '2026-04-03',
      days: 4,
      suppressedByChildren: false,
      childCount: 0,
    },
  ]);
  expect(result.deliveredDays).toBe(7);
});
