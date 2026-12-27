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
