import { expect, type Page } from '@playwright/test';
import { createItem } from '../../../src/server/work-items/commands';
import { saveCustomField } from '../../../src/server/work-items/custom-fields';
import type { ScenarioId } from '../../../scripts/factory-ui/catalog';
import { pointerDrag } from '../../support/drag-helpers';
import type { E2eContext } from '../../support/e2e-harness';

export const tail = ['status', 'assignee', 'type', 'priority', 'startDate', 'dueDate', 'estimateDays'];
export const appliedKeys = (key: string) => ['title', key, ...tail];
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export type Layout = Awaited<ReturnType<typeof seedLayout>>;
const projects: Record<ScenarioId, string> = {
  'width-only': '营销分析',
  'layout-only': '客户工单',
  combined: '区域运营',
  pending: '仓库盘点',
  delayed: '物流配送',
  reset: '费用核算',
  'shared-width': '费用报销',
  'user-b': '采购审批',
  'user-a': '需求评估',
  'project-b': '设备管理',
  override: '配送计划',
  personal: '日常巡检',
  team: '产品发布',
  'missing-view': '订单对账',
  'bad-config': '资产管理',
  filtered: '风险跟踪',
  grouped: '异常处理',
  sorted: '版本规划',
  renamed: '渠道推广',
  removed: '售后支持',
  added: '库存盘点',
  empty: '质量检测',
  'bad-layout': '内容审核',
  'bad-width': '账户迁移',
  denied: '成本分析',
  quota: '运维排班',
  'board-filter': '故障响应',
  'timeline-filter': '上线排期',
  bulk: '交付复核',
  'board-return': '发布看板',
  'library-return': '设计资产库',
  'shortcut-return': '物流调度',
  'project-return': '渠道对接',
  'bare-refresh': '库存同步',
  'desktop-small': '供应链计划',
  'desktop-large': '产品排期',
  pinned: '季度指标',
  columns: '采购台账',
  discard: '人员安排',
  applied: '客户回访',
  hidden: '服务目录',
  'applied-hidden': '交付计划',
};

export async function seedLayout(ctx: E2eContext, page: Page, id: ScenarioId) {
  const name = projects[id];
  const project = await ctx.makeProject({ name });
  const wide = id === 'pinned' || id === 'desktop-small';
  const names = ['项目'];
  if (wide)
    names.push('订单', '批次', '数量', '单价', '预算', '工时', '库存', '产量', '缺口', '交期天数', '成本', '折扣');
  const fields = [];
  for (const label of names)
    fields.push(await saveCustomField(ctx.actor, project.id, { name: label, fieldType: 'number', showInTable: true }));
  const keys = fields.map((f) => 'cf:' + f.id);
  const row = await createItem(ctx.actor, project.id, {
    title: '核对' + name + '明细',
    type: 'task',
    priority: 'normal',
    scope: { kind: 'backlog' },
    customFields: Object.fromEntries(fields.map((f, i) => [f.id, 17 + i])),
  });
  const status = (await ctx.getStatuses(project.id)).find((s) => s.id === row.statusId);
  if (!status) throw Error('未找到造数工作项状态');
  await ctx.addSessionCookie(page.context());
  const url = ctx.url + '/projects/' + project.id;
  await page.goto(url);
  await expect(page.locator('[data-row-context-target]')).toContainText(row.title);
  return {
    project,
    url,
    statusName: status.name,
    key: keys[0],
    rows: [row],
    defaultKeys: ['number', 'title', ...tail, ...keys],
  };
}

export async function applyLayout(page: Page, mode: 'all' | 'applied' | 'hidden' | 'pinned' = 'all') {
  await button(page, '更多').click();
  if (mode === 'all' || mode === 'applied')
    await pointerDrag(page, button(page, '拖动排序 项目列'), button(page, '拖动排序 状态列'));
  if (mode === 'all' || mode === 'hidden')
    await page
      .getByRole('listitem')
      .filter({ has: button(page, '拖动排序 编号列') })
      .getByRole('button', { name: '隐藏' })
      .click();
  if (mode === 'all' || mode === 'pinned') await page.getByLabel('冻结标题列').check();
  await button(page, '应用').click();
  await expect(page.getByLabel('冻结标题列')).toBeHidden();
}

export async function switchBuiltins(page: Page) {
  await button(page, '更多').click();
  await pointerDrag(page, button(page, '拖动排序 负责人列'), button(page, '拖动排序 状态列'));
  await page.getByLabel('冻结标题列').uncheck();
  await button(page, '应用').click();
}

export async function assertGrid(page: Page, keys: string[], pinned: boolean) {
  await expect(page.locator('[data-row-context-target]').first()).toBeVisible();
  await expect(page.locator('.work-table-head').first()).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('.work-table-head')
        .first()
        .locator('[data-col-key]')
        .evaluateAll((cells) => cells.map((c) => c.getAttribute('data-col-key'))),
    )
    .toEqual(keys);
  const [head, ...others] = await page.locator('.work-table-head,[data-row-context-target]').evaluateAll((rows) =>
    rows.map((row) =>
      Array.from(row.querySelectorAll<HTMLElement>('[data-col-key]'), (cell) => {
        const { left, right } = cell.getBoundingClientRect();
        return { key: cell.dataset.colKey, left, right, sticky: getComputedStyle(cell).position === 'sticky' };
      }),
    ),
  );
  expect(others.length).toBeGreaterThan(0);
  for (const row of [head, ...others]) {
    expect(row.map((c) => c.key)).toEqual(keys);
    expect(row.find((c) => c.key === 'title')?.sticky).toBe(pinned);
    for (const [i, col] of row.entries()) {
      expect(col.right).toBeGreaterThan(col.left);
      expect(Math.abs(col.left - head[i].left)).toBeLessThanOrEqual(1);
      expect(Math.abs(col.right - head[i].right)).toBeLessThanOrEqual(1);
    }
  }
}

export async function assertValues(page: Page, layout: Layout) {
  const row = page.locator('[data-row-context-target]');
  await expect(row).toHaveCount(1);
  await expect(row.locator('[data-col-key="title"]')).toContainText(layout.rows[0].title);
  await expect(row.locator('[data-col-key="' + layout.key + '"] input')).toHaveValue('17');
  await expect(row.locator('[data-col-key="status"]')).toHaveText(layout.statusName);
}
