import { expect, test } from '@playwright/test';
import { createE2eContext, type E2eContext } from '../support/e2e-harness';
import { desktopViewports } from './evidence-routes';
import { sortByPriorityAndStatus } from './factory-ui/interactions';
import { appliedKeys, applyLayout, assertGrid, seedLayout } from './factory-ui/layout';
import { measureGrid, widenColumns } from './factory-ui/refresh';
import { runSlot } from './factory-ui/scenes';

let ctx: E2eContext;
test.beforeAll(async () => {
  ctx = await createE2eContext();
});
test.afterAll(async () => {
  await ctx?.close();
});
for (const { width, height } of desktopViewports) {
  const viewport_id = width + 'x' + height;
  for (const scene_id of [
    'applied',
    'hidden',
    'applied-hidden',
    'columns',
    'pinned',
    width === 1280 ? 'desktop-small' : 'desktop-large',
  ]) {
    test('定向列设置与导航 ' + scene_id + ' ' + viewport_id, async ({ browser }) => {
      const png = await runSlot(ctx, browser, { scene_id, viewport_id });
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
    });
  }
}

for (const { width, height } of desktopViewports) {
  const viewport_id = width + 'x' + height;
  test('定向多列排序完整显示表头和序号 ' + viewport_id, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const layout = await seedLayout(ctx, page, 'sorted');
    await applyLayout(page);
    const keys = appliedKeys(layout.key);
    await assertGrid(page, keys, true);
    const priority = page.locator('.work-table-head [data-col-key="priority"]');
    const before = (await priority.boundingBox())!.width;
    await sortByPriorityAndStatus(page, [layout.rows[0].title]);
    expect((await priority.boundingBox())!.width).toBeGreaterThan(before);
    const label = priority.locator('.work-table-th-label');
    await expect(label).toHaveText('优先级');
    expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await assertGrid(page, keys, true);
  });

  // 当前工具树先渲染默认宽度，此处独立验证持久化。工厂 worker 另从首帧校验目标树。
  test('定向旧列宽 ' + viewport_id, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const layout = await seedLayout(ctx, page, 'width-only');
    const widths = await widenColumns(page, layout.key);
    await page.reload();
    await expect
      .poll(async () => {
        const [{ head }] = await measureGrid(page);
        return Object.fromEntries(head.filter((c) => Object.hasOwn(widths, c.key)).map((c) => [c.key, c.width]));
      })
      .toEqual(widths);
    await assertGrid(page, layout.defaultKeys, false);
    expect(
      await page.evaluate(
        (k) => localStorage.getItem(k),
        'kanban:table-layout:' + ctx.actor.userId + ':' + layout.project.id,
      ),
    ).toBeNull();
    const png = await page.screenshot();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
  });
}

for (const { width, height } of desktopViewports) {
  for (const scene_id of ['board-filter', 'timeline-filter']) {
    test('定向共享筛选 ' + scene_id + ' ' + width, async ({ browser }) => {
      const png = await runSlot(ctx, browser, { scene_id, viewport_id: width + 'x' + height });
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
    });
  }
}
