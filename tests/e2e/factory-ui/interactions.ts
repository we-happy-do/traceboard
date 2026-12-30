import { expect, type Locator, type Page } from '@playwright/test';
import { createItem, editItem } from '../../../src/server/work-items/commands';
import { appliedKeys, applyLayout, assertGrid, button, seedLayout } from './layout';
import { measureGrid, widenColumns } from './refresh';
import type { SceneHandler } from './scenes';

export function clearText(el: Element) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return (
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    [0.2, 0.5, 0.8].every((x) => el.contains(el.ownerDocument.elementFromPoint(left + width * x, top + height / 2)))
  );
}

export async function unobstructed(locator: Locator) {
  await expect(locator).toBeVisible();
  await expect(locator).toBeInViewport({ ratio: 0.95 });
  await expect.poll(() => locator.evaluate(clearText)).toBe(true);
}

const rows = (page: Page) => page.locator('[data-row-context-target]');
const filter = (page: Page) => page.getByRole('button', { name: /^筛选/ });
async function filterUrgent(page: Page) {
  await filter(page).click();
  await page.getByRole('checkbox', { name: '紧急', exact: true }).check();
  await button(page, '应用').click();
  await expect(filter(page)).toContainText('1');
  await unobstructed(filter(page));
}

type Item = { title: string; id: string };
async function shared(page: Page, board: boolean, normal: Item, urgent: Item, shot: () => Promise<Buffer>) {
  const [{ head }] = await measureGrid(page);
  const keys = head.map((c) => c.key);
  const pinned = head.find((c) => c.key === 'title')!.pinned;
  const tab = (name: string) => page.getByRole('link', { name, exact: true });
  await tab(board ? '看板' : '时间线').click();
  const item = (row: Item) =>
    board
      ? page.locator('.board-card').filter({ hasText: row.title })
      : page.locator('[data-timeline-bar="' + row.id + '"]');
  for (const row of [normal, urgent]) await expect(item(row)).toBeVisible();
  await filterUrgent(page);
  await expect(item(normal)).toHaveCount(0);
  await expect(page.locator(board ? '.board-card' : '[data-timeline-bar]')).toHaveCount(1);
  if (!board) {
    await button(page, '今天').click();
    await unobstructed(
      page.getByRole('region', { name: '时间线排期' }).locator('button[title$="' + urgent.title + '"]'),
    );
  }
  await unobstructed(item(urgent));
  const png = await shot();
  await tab('表格').click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(urgent.title);
  await expect(filter(page)).toContainText('1');
  await assertGrid(page, keys, pinned);
  return png;
}

async function bulk(page: Page) {
  const bar = page.getByRole('region', { name: '批量操作' });
  const edges = () =>
    page
      .locator('.work-table-scroll,[data-row-context-target]')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
  await expect(bar).toHaveCount(0);
  const before = await edges();
  expect(before).toHaveLength(3);
  await expect(page.locator('[data-row-context-target][data-depth="0"]')).toHaveCount(2);
  const boxes = rows(page).getByRole('checkbox', { name: /^选中/ });
  await expect(boxes).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    await boxes.nth(i).check();
    await expect(bar).toContainText('已选 ' + (i + 1) + ' 项');
    const after = await edges();
    expect(after).toHaveLength(3);
    for (const [index, y] of before.entries()) expect(Math.abs(after[index] - y)).toBeLessThanOrEqual(1);
  }
  for (const box of await boxes.all()) {
    await expect(box).toBeChecked();
    await unobstructed(box);
  }
  await unobstructed(bar.getByText('已选 2 项'));
}

async function grouped(page: Page, widths: Record<string, number>, normal: Item, urgent: Item) {
  await page.getByRole('button', { name: /^分组/ }).click();
  await page.getByLabel('第 1 级分组').selectOption('priority');
  await button(page, '应用').click();
  const groups = page.locator('details.work-group');
  await expect(groups).toHaveCount(2);
  for (const [label, row] of [
    ['普通', normal],
    ['紧急', urgent],
  ] as const) {
    const group = groups.filter({ has: page.locator('summary').filter({ hasText: label }) });
    const summary = group.locator('summary');
    if (!(await group.evaluate((el) => el.hasAttribute('open')))) await summary.click();
    await unobstructed(summary);
    await expect(group.locator('[data-row-context-target]')).toContainText([row.title]);
    await unobstructed(group.locator('.work-table-head [data-col-key="status"]'));
  }
  const grids = await measureGrid(page);
  expect(grids).toHaveLength(2);
  for (const grid of grids) {
    expect(grid.rows).toHaveLength(1);
    for (const [key, width] of Object.entries(widths)) expect(grid.head.find((c) => c.key === key)?.width).toBe(width);
  }
}

export async function sortByPriorityAndStatus(page: Page, titles: string[]) {
  const priority = page.locator('.work-table-head [data-col-key="priority"]');
  const status = page.locator('.work-table-head [data-col-key="status"]');
  // 默认宽度下调宽手柄与多列排序序号重叠。使用键盘调宽，保留真实的命中检测。
  const resize = priority.getByRole('separator');
  await resize.focus();
  await resize.press('Shift+ArrowRight');
  await priority.getByRole('button').click();
  await expect(priority).toHaveAttribute('aria-sort', 'ascending');
  await status.getByRole('button').click({ modifiers: ['Shift'] });
  for (const [i, col] of [priority, status].entries()) {
    await expect(col.getByRole('button')).toHaveAccessibleName(/升序/);
    const label = col.locator('.work-table-th-label');
    await expect.poll(() => label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await unobstructed(col.locator('[data-sort-rank="' + (i + 1) + '"]'));
  }
  await expect(rows(page)).toHaveCount(titles.length);
  await expect(rows(page)).toContainText(titles);
}

export const interactionsScene: SceneHandler = async (ctx, page, id, shot) => {
  const {
    project,
    key,
    rows: [normal],
    url,
  } = await seedLayout(ctx, page, id);
  const date = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const doing = (await ctx.getStatuses(project.id)).find((s) => s.category === 'started')!;
  await editItem(ctx.actor, project.id, normal.id, normal.version, {
    ...(id === 'sorted' ? { statusId: doing.id } : {}),
    startDate: date(0),
    dueDate: date(1),
  });
  const addUrgent = (title: string, statusId: string) =>
    createItem(ctx.actor, project.id, {
      title,
      statusId,
      priority: 'urgent',
      type: 'task',
      scope: { kind: 'backlog' },
      startDate: date(1),
      dueDate: date(4),
      customFields: { [key.slice(3)]: 23 },
    });
  const urgent = await addUrgent('紧急复核', doing.id);
  const todo = id === 'sorted' ? await addUrgent('紧急排查', normal.statusId) : null;
  await applyLayout(page);
  await assertGrid(page, appliedKeys(key), true);
  const widths = id === 'grouped' ? await widenColumns(page, key) : null;
  await page.goto(url);
  await expect(rows(page)).toHaveCount(todo ? 3 : 2);
  if (id === 'board-filter' || id === 'timeline-filter')
    return shared(page, id === 'board-filter', normal, urgent, shot);
  await assertGrid(page, appliedKeys(key), true);
  if (id === 'filtered') {
    await filterUrgent(page);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText(urgent.title);
  } else if (widths) await grouped(page, widths, normal, urgent);
  else if (todo) await sortByPriorityAndStatus(page, [normal.title, todo.title, urgent.title]);
  else if (id === 'bulk') await bulk(page);
  else throw Error('未识别表格操作');
  await assertGrid(page, appliedKeys(key), true);
  for (const title of await rows(page).locator('[data-col-key="title"]').all()) await unobstructed(title);
  return shot();
};
