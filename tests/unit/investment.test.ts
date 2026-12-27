import { test, expect } from 'vitest';
import { buildInvestmentMatrix, projectInvestment } from '../../src/server/reporting/investment';

test('矩阵按选项 ID 隔离同名列，空标签可追溯，件数和人天分开计', () => {
  const rows = [
    { itemId: 'a', rowId: 'm', columnId: '1', days: 4 },
    { itemId: 'b', rowId: 'm', columnId: '2', days: 2 },
    { itemId: 'c', rowId: 'n', columnId: 'empty', days: 0 },
  ];
  const matrix = buildInvestmentMatrix(rows, 'days');
  expect(matrix.total).toBe(6);
  expect(matrix.totals).toEqual({ '1': 4, '2': 2, empty: 0 });
  expect(matrix.rows.find((r) => r.id === 'n')?.total).toBe(0);
  expect(buildInvestmentMatrix(rows, 'count').total).toBe(3);
});

test('projectInvestment 忽略非法或残留 column 参数，仅对合法列构造 selection', async () => {
  const report = {
    analytics: { projectId: 'p1', type: 'task', effectiveUnit: 'days' },
    evaluated: [
      {
        included: true,
        allocatedDays: 3,
        item: { id: 'i1', assigneeId: 'u1', type: 'task', priority: 'high' },
      },
    ],
  } as unknown as Parameters<typeof projectInvestment>[0];

  const stale = await projectInvestment(report, [], { axis: 'type', column: 'requirement' });
  expect(stale.selection).toBeUndefined();

  const valid = await projectInvestment(report, [], { axis: 'type', column: 'task' });
  expect([...(valid.selection ?? [])]).toEqual(['i1']);

  const invalidPriority = await projectInvestment(report, [], { axis: 'priority', column: 'unknown' });
  expect(invalidPriority.selection).toBeUndefined();

  const validPriority = await projectInvestment(report, [], { axis: 'priority', column: 'high' });
  expect([...(validPriority.selection ?? [])]).toEqual(['i1']);
});
