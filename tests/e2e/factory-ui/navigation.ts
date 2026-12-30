import { expect, type Locator, type Page } from '@playwright/test';
import { appliedKeys, applyLayout, assertGrid, assertValues, button, seedLayout, switchBuiltins, tail } from './layout';
import type { SceneHandler } from './scenes';

async function panel(page: Page, pinned: boolean) {
  const labels = [
    '标题',
    '项目',
    ...(pinned ? ['状态', '负责人'] : ['负责人', '状态']),
    '类型',
    '优先级',
    '开始日期',
    '截止日期',
    '预估人天',
  ];
  await button(page, '更多').click();
  await expect(page.getByLabel('冻结标题列')).toBeChecked({ checked: pinned });
  await expect(button(page, '显示编号')).toBeVisible();
  await expect(button(page, '显示编号')).toBeEnabled();
  const handles = page.locator('[data-slot="popover-content"] ul [aria-label^="拖动排序 "]');
  await expect(handles).toHaveCount(labels.length);
  expect(await handles.evaluateAll((nodes) => nodes.map((el) => el.getAttribute('aria-label')))).toEqual(
    labels.map((l) => '拖动排序 ' + l + '列'),
  );
}

async function discard(page: Page, key: string, storageKey: string) {
  await switchBuiltins(page);
  const keys = ['title', key, 'assignee', 'status', ...tail.slice(2)];
  await assertGrid(page, keys, false);
  const read = () => page.evaluate((k) => localStorage.getItem(k), storageKey);
  const saved = await read();
  expect(JSON.parse(saved ?? 'null')).toMatchObject({ columns: keys, titlePinned: false });
  await panel(page, false);
  for (const action of ['Esc', '外部']) {
    await page.getByLabel('冻结标题列').check();
    await button(page, '显示编号').click();
    await expect(button(page, '拖动排序 编号列')).toBeVisible();
    if (action === 'Esc') await page.keyboard.press('Escape');
    else await page.locator('header h1').click();
    await expect(page.getByLabel('冻结标题列')).toBeHidden();
    expect(await read()).toBe(saved);
    await assertGrid(page, keys, false);
    await panel(page, false);
  }
}

export const navigate: SceneHandler = async (ctx, page, id, shot) => {
  const layout = await seedLayout(ctx, page, id);
  const { project, url, key, rows } = layout;
  await applyLayout(page);
  await assertGrid(page, appliedKeys(key), true);
  const links: string[] = [];
  async function follow(locator: Locator) {
    const href = await locator.getAttribute('href');
    expect(href).toBeTruthy();
    const target = new URL(href!, ctx.url);
    links.push(target.pathname + (target.searchParams.has('tab') ? '?tab=' + target.searchParams.get('tab') : ''));

    await locator.click();
  }
  if (id === 'board-return') {
    await follow(page.getByRole('link', { name: '看板', exact: true }));
    await expect(page.locator('.board-card').filter({ hasText: rows[0].title })).toBeVisible();
    await follow(page.getByRole('link', { name: '表格', exact: true }));
  } else if (id === 'bare-refresh') {
    links.push(new URL(url).pathname);
    await page.goto(url);
    await expect(page).toHaveURL(url);
    await page.reload();
    await expect(page).toHaveURL(url);
  } else {
    if (id === 'project-return') {
      const other = await seedLayout(ctx, page, 'desktop-large');
      links.push(new URL(other.url).pathname);
      await expect(page.locator('header h1')).toContainText(other.project.name);
      await assertGrid(page, other.defaultKeys, false);
    }
    await follow(page.locator('header a[href="/projects"]'));
    await expect(page).toHaveURL(ctx.url + '/projects');
    await expect(page.locator('.work-table-scroll')).toHaveCount(0);
    const suffix = id === 'shortcut-return' ? '?tab=table' : '';
    await follow(page.locator('main a[href="/projects/' + project.id + suffix + '"]'));
  }
  await expect(page.locator('header h1')).toContainText(project.name);
  await assertGrid(page, appliedKeys(key), true);
  await assertValues(page, layout);
  const final = new URL(page.url());
  const config = final.searchParams.has('config'),
    view = final.searchParams.has('view');
  console.info({ id, links, path: final.pathname, view, config });
  expect(final.pathname).toBe('/projects/' + project.id);
  if (id !== 'board-return') expect(config || view).toBe(false);
  return shot();
};

async function scrollTable(page: Page, pinned: boolean) {
  const scroller = page.locator('.work-table-scroll');
  const before = await scroller.evaluate((el) => {
    const left = el.getBoundingClientRect().left;
    const offset = el.querySelector('.work-table-head [data-col-key="title"]')!.getBoundingClientRect().left - left;
    const status = el.querySelector('.work-table-head [data-col-key="status"]')!.getBoundingClientRect().left;
    el.scrollLeft = offset + 80;
    return { left, offset, status };
  });
  const distance = await scroller.evaluate((el) => el.scrollLeft);
  expect(distance).toBeGreaterThan(before.offset);
  const status = await page.locator('.work-table-head [data-col-key="status"]').boundingBox();
  expect(Math.abs(before.status - status!.x - distance)).toBeLessThanOrEqual(1);
  if (pinned) {
    for (const left of await page
      .locator('.work-table-head [data-col-key="title"], [data-row-context-target] [data-col-key="title"]')
      .evaluateAll((cells) => cells.map((c) => c.getBoundingClientRect().left)))
      expect(Math.abs(left - before.left)).toBeLessThanOrEqual(1);
  } else
    await scroller.evaluate((el) => {
      el.scrollLeft = 0;
    });
}

export function assertDesktop(
  measurement: { overflow: number; controls: boolean[]; cells: boolean[] },
  small: boolean,
) {
  if (!small) expect(measurement.overflow, '宽屏表格裁切').toBeLessThanOrEqual(0);
  for (const [kind, hits] of [
    ['工具栏', measurement.controls],
    ['首行', measurement.cells],
  ] as const) {
    expect(hits.length, kind).toBeGreaterThan(0);
    expect(hits, kind + '存在遮挡').not.toContain(false);
  }
}

async function desktop(page: Page, small: boolean) {
  expect(page.viewportSize()).toEqual(small ? { width: 1280, height: 800 } : { width: 1920, height: 1080 });
  if (small) await scrollTable(page, false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await expect(button(page, '更多')).toBeInViewport();
  await expect(page.locator('[data-row-context-target] [data-col-key="title"]')).toBeInViewport();
  const measurement = await page.locator('.work-table-scroll').evaluate((scroller, allowScroll) => {
    const bounds = scroller.getBoundingClientRect();
    const start = bounds.left + scroller.clientLeft;
    const end = start + scroller.clientWidth;
    const controls: boolean[] = [],
      cells: boolean[] = [];
    const tools = document.querySelectorAll(
      '.ws-toolbar[role=toolbar] :is(button,a,input,select,textarea,[role=button],[role=combobox])',
    );
    const row = scroller.querySelector('[data-row-context-target]')!;
    for (const el of [...tools, ...row.querySelectorAll('[data-col-key]')]) {
      const cell = row.contains(el);
      if (!cell && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const rect = el.getBoundingClientRect();
      const left = cell ? Math.max(start, rect.left) : rect.left;
      const right = cell ? Math.min(end, rect.right) : rect.right;
      if (cell && allowScroll && right <= left) continue;
      let clear =
        left >= 0 &&
        right <= innerWidth &&
        right > left &&
        rect.top >= 0 &&
        rect.bottom <= innerHeight &&
        rect.height > 0;
      if (cell && !allowScroll && (rect.left < start || rect.right > end)) clear = false;
      for (const x of [0.2, 0.5, 0.8]) {
        for (const y of [0.25, 0.5, 0.75]) {
          const target = document.elementFromPoint(left + x * (right - left), rect.top + y * rect.height);
          if (!el.contains(target)) clear = false;
        }
      }
      (cell ? cells : controls).push(clear);
    }
    return { controls, cells, overflow: scroller.scrollWidth - scroller.clientWidth };
  }, small);
  assertDesktop(measurement, small);
}

export const columns: SceneHandler = async (ctx, page, id, shot) => {
  const layout = await seedLayout(ctx, page, id);
  const { defaultKeys, key, project } = layout;
  let keys = defaultKeys;
  let pinned = false;
  if (id === 'desktop-small' || id === 'desktop-large') await desktop(page, id === 'desktop-small');
  else if (id === 'applied' || id === 'hidden' || id === 'pinned') {
    await applyLayout(page, id);
    if (id === 'applied') keys = ['number', ...appliedKeys(key)];
    if (id === 'hidden') keys = defaultKeys.slice(1);
    if (id === 'pinned') {
      keys = pinnedKeys(defaultKeys);
      pinned = true;
      await assertGrid(page, keys, true);
      await scrollTable(page, true);
    }
  } else {
    await applyLayout(page);
    keys = appliedKeys(key);
    pinned = true;
  }
  await assertGrid(page, keys, pinned);
  await assertValues(page, layout);
  if (id === 'columns') await panel(page, true);
  if (id === 'discard') await discard(page, key, 'kanban:table-layout:' + ctx.actor.userId + ':' + project.id);
  return shot();
};

export function pinnedKeys(keys: string[]) {
  return ['title', ...keys.filter((k) => k !== 'title')];
}
