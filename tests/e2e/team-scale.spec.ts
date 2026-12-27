import { expect, test } from '@playwright/test';
import { setProjectMembership } from '../../src/server/accounts/admin';
import { db } from '../../src/server/db';
import { createItem } from '../../src/server/work-items/commands';
import { withE2eTest, expectNoPageOverflow } from '../support/e2e-harness';
import { desktopViewports } from './evidence-routes';

test('并行项目从 5 人扩至 30 人时，首屏能定位周冲突并核对项目投入', async ({ page, context }, testInfo) => {
  await withE2eTest(async (s) => {
    const projects = [];
    for (const [i, name] of [
      '门店库存与履约系统升级（华东和华南试点）',
      '移动端支付流程与账单体验改版',
      '数据中台迁移与权限治理',
      '客户服务和售后工单系统',
      '渠道合作伙伴运营门户',
      '跨区域订单同步与结算对账',
    ].entries()) {
      const p = await s.makeProject({ code: 'PLAN' + i, name });
      const sprint = await s.makeSprint(p.id, { startsOn: '2026-11-01', endsOn: '2026-11-30' });
      const done = (await s.getStatuses(p.id)).find((status) => status.category === 'completed')!;
      projects.push({ id: p.id, done: done.id, scope: { kind: 'iteration' as const, iterationId: sprint.id } });
    }
    const names = [
      '沈嘉言',
      '顾晨',
      '许清',
      '冯晓',
      '夏言',
      '乔源',
      '赵林',
      '陆一',
      '姚雨',
      '黄景',
      '吴迪',
      '刘杉',
      '宋睿',
      '于晓',
      '杨越',
      '苏沐',
      '丁宁',
      '程旭',
      '张晴',
      '贺琳',
      '何飞',
      '唐莹',
      '白洋',
      '赵希',
      '陈凡',
      '钟灵',
      '郭涵',
      '孙淼',
      '林若溪（华南区项目交付负责人）',
    ];
    for (const [i, name] of names.entries()) {
      const { userId } = await s.createReadyUser('staff' + i, name);
      const a = i < 4 ? 0 : 1 + (i % 5);
      const b = 1 + ((i + 1) % 5);
      for (const [j, p] of [projects[a], projects[b]].entries()) {
        await setProjectMembership(s.actor, p.id, userId, 'member');
        const risk = i === names.length - 1;
        if (risk && j === 0)
          await createItem(s.actor, p.id, {
            scope: p.scope,
            title: '华南上线保障',
            assigneeId: userId,
            startDate: '2026-11-23',
            dueDate: '2026-11-27',
            estimateDays: 4.25,
          });
        await createItem(s.actor, p.id, {
          scope: p.scope,
          statusId: !risk && (i + j) % 3 === 0 ? p.done : undefined,
          title: name + (j ? ' 联合验收' : ' 版本交付'),
          assigneeId: userId,
          startDate: j ? '2026-11-09' : '2026-11-02',
          dueDate: j ? '2026-11-13' : '2026-11-27',
          estimateDays: risk ? (j ? 11.5 : 16.25) : j ? (i % 4 ? 1 : 5.5) : 6 + (i % 8),
        });
      }
    }
    // 让固定月份样例的完成事件与排期落在同一个统计周期。
    await db.query(
      `update work_item_events set occurred_at='2026-11-12T04:00Z' where kind='created' and project_id=any($1::uuid[])`,
      [projects.map((p) => p.id)],
    );
    await s.addSessionCookie(context);
    const base = s.url + '/workload?month=2026-11';
    const members = page.locator('table').first();
    for (const vp of desktopViewports) {
      await page.setViewportSize(vp);
      await page.goto(base + '&projects=' + projects[0].id);
      await expect(members.locator('tbody tr')).toHaveCount(5);
      await expect(members.locator('tbody tr').last()).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: testInfo.outputPath('five-' + vp.width + '.png') });
      await page.goto(base);
      await expect(members.locator('tbody tr')).toHaveCount(30);
      await expect(page.locator('.wl-kpi-grid')).toContainText('19 件');
      await expectNoPageOverflow(page);

      const first = members.locator('tbody tr').first();
      await expect(first).toContainText('林若溪');
      await expect(first).toContainText('共2周');
      await expect(first.getByRole('link', { name: /W2/ })).toBeInViewport({ ratio: 1 });
      const risks = members.getByRole('link', { name: /W2/ });
      await expect(risks).toHaveCount(8);
      await expect.soft(risks.last()).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: testInfo.outputPath('thirty-' + vp.width + '.png') });
      await page.goto(base + '&view=investment&axis=project');
      const matrix = page.getByRole('region', { name: '投入矩阵' });
      await expect(matrix).toBeVisible();
      await expect(matrix.getByRole('columnheader')).toHaveCount(8);
      await page.screenshot({ path: testInfo.outputPath('matrix-' + vp.width + '.png') });
      await expectNoPageOverflow(page);
      await expect.soft(matrix.getByRole('columnheader').last()).toBeInViewport({ ratio: 1 });
      await expect.soft(matrix.getByRole('columnheader').nth(6)).toBeInViewport({ ratio: 1 });
      await expect(matrix.locator('tbody tr').first().locator('td').last()).toHaveText('32');
    }
  });
});
