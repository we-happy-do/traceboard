import { test, expect } from 'vitest';
import { buildInvestmentMatrix } from '../../src/server/reporting/investment';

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
