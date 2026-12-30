import { expect, type Page, type Request, type Route } from '@playwright/test';
import { appliedKeys, applyLayout, assertGrid, assertValues, button, seedLayout } from './layout';
import type { SceneHandler } from './scenes';

type Box = { key: string; left: number; right: number; width: number; pinned: boolean; visible: boolean };
export type Grid = { head: Box[]; rows: Box[][] };
type Frame = { tables: Grid[]; clear: boolean | null; visible: boolean };
declare global {
  interface Window {
    factoryFrames: Frame[];
  }
}

// 在浏览器和独立 worker 中使用相同的测量函数，不能依赖模块闭包。
export function sample(win: Window = window): Frame {
  const { document } = win;
  const tables: Grid[] = [];
  let visible = false;
  for (const table of document.querySelectorAll('.work-table-scroll [role="table"]')) {
    const [head, ...rows] = [
      table.querySelector('.work-table-head'),
      ...table.querySelectorAll('[data-row-context-target]'),
    ].map((row) => {
      if (!row) return [];
      const cells = Array.from(row.querySelectorAll<HTMLElement>('[data-col-key]'));
      const visibility = cells.map((cell) => {
        if (!cell.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        let { left, right, top, bottom } = cell.getBoundingClientRect();
        for (let node = cell.parentElement; node; node = node.parentElement) {
          const style = win.getComputedStyle(node);
          const rect = node.getBoundingClientRect();
          if (style.overflowX !== 'visible') {
            left = Math.max(left, rect.left + node.clientLeft);
            right = Math.min(right, rect.left + node.clientLeft + node.clientWidth);
          }
          if (style.overflowY !== 'visible') {
            top = Math.max(top, rect.top + node.clientTop);
            bottom = Math.min(bottom, rect.top + node.clientTop + node.clientHeight);
          }
        }
        return (
          Math.max(left, 0) < Math.min(right, win.innerWidth) && Math.max(top, 0) < Math.min(bottom, win.innerHeight)
        );
      });
      if (!visibility.some(Boolean)) return [];
      visible = true;
      return cells.map((cell, i) => {
        const { left, right, width } = cell.getBoundingClientRect();
        return {
          key: cell.dataset.colKey!,
          visible: visibility[i],
          left,
          right,
          width,
          pinned: cell.dataset.colKey === 'title' && win.getComputedStyle(cell).position === 'sticky',
        };
      });
    });
    tables.push({ head: head ?? [], rows });
  }
  const regions = ['header h1', '.ws-toolbar[role="toolbar"]', '[aria-busy="true"].flex-1'].map((selector) =>
    document.querySelector(selector),
  );
  const clear = regions.some((el) => {
    const rect = el?.getBoundingClientRect();
    return !rect || !rect.width || !rect.height;
  })
    ? null
    : regions.every((el) => {
        if (!el?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        const { left, top, width, height } = el.getBoundingClientRect();
        return (
          width > 0 &&
          height > 0 &&
          [0.25, 0.5, 0.75].every((x) => el.contains(document.elementFromPoint(left + width * x, top + height / 2)))
        );
      });
  return { tables, clear, visible };
}

export async function measureGrid(page: Page): Promise<Grid[]> {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const { tables } = await page.evaluate(sample, undefined);
  expect(tables.length).toBeGreaterThan(0);
  for (const grid of tables) {
    expect(grid.head.length).toBeGreaterThan(0);
    for (const row of grid.rows) compare(row, grid.head);
  }
  return tables;
}

function compare(actual: Box[], expected: Box[]) {
  if (actual.length !== expected.length) throw Error('列数变化');
  for (const [i, box] of actual.entries()) {
    const ref = expected[i];
    if (box.visible !== ref.visible || box.key !== ref.key || box.pinned !== ref.pinned || !(box.width > 0))
      throw Error('列序、可见性或冻结异常 ' + box.key);
    for (const edge of ['left', 'right', 'width'] as const)
      if (Math.abs(box[edge] - ref[edge]) > 1) throw Error([box.key, edge, box[edge], ref[edge]].join(' '));
  }
}

export function assertFrames(expected: Grid[], pending: Frame[] | null, frames: Frame[], interactive: number) {
  const first = pending?.findIndex((f) => f.clear !== null) ?? -1;
  if (
    pending &&
    (first < 0 || pending.length - first < 3 || pending.some((f, i) => f.visible || (i >= first && !f.clear)))
  )
    throw Error('脚本挂起时列可见、页面遮挡或采样不足');
  if (!expected.length || frames.length - interactive < 5) throw Error('交互后采样不足');
  const seen = new Set<string>();
  for (const [index, frame] of frames.entries()) {
    if (frame.tables.length > expected.length) throw Error('额外表格');
    for (const [i, grid] of expected.entries()) {
      const table = frame.tables[i];
      if ((table?.rows.length ?? 0) > grid.rows.length) throw Error('额外行');
      for (const [j, target] of [grid.head, ...grid.rows].entries()) {
        const id = i + '-' + j;
        const actual = j === 0 ? table?.head : table?.rows[j - 1];
        if (!actual?.length) {
          if (seen.has(id) || index >= interactive) throw Error('列轨消失 ' + id);
          continue;
        }
        seen.add(id);
        compare(actual, target);
        if (j > 0) compare(actual, table.head.length ? table.head : grid.head);
      }
    }
  }
}

const widthKey = 'kanban:table-column-widths';
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
export async function widenColumns(page: Page, key: string) {
  const widths: Record<string, number> = {};
  for (const column of ['title', 'status', key]) {
    const header = page.locator('.work-table-head [data-col-key="' + column + '"]').first();
    const handle = header.locator('.work-col-resize-handle');
    await handle.scrollIntoViewIfNeeded();
    const before = (await header.boundingBox())!.width;
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 36, y, { steps: 6 });
    await page.mouse.up();
    const width = (await header.boundingBox())!.width;
    expect(Math.abs(width - before - 36)).toBeLessThanOrEqual(1);
    widths[column] = Math.round(width);
  }
  expect(JSON.parse((await stored(page, widthKey)) ?? 'null')).toEqual({ v: 1, widths });
  await page
    .locator('.work-table-scroll')
    .first()
    .evaluate((el) => {
      el.scrollLeft = 0;
    });
  return widths;
}

export async function assertAdaptiveTitle(page: Page) {
  const [{ head }] = await measureGrid(page);
  const width = await page
    .locator('.work-table-section')
    .first()
    .evaluate((el) => el.clientWidth);
  // 勾选、操作和滚动条预留分别为 40、48 和 12px。
  const remaining = width - 40 - 48 - 12 - head.reduce((n, c) => n + (c.key === 'title' ? 0 : c.width), 0);
  expect(
    Math.abs(head.find((c) => c.key === 'title')!.width - Math.max(220, Math.min(640, remaining))),
  ).toBeLessThanOrEqual(1);
}

type Observation = {
  errors: string[];
  intercepted: number | null;
  pending: Frame[] | null;
  frames: Frame[];
  interactive: number;
};
export function assertNavigation(expected: Grid[], data: Observation) {
  if (data.errors.length) throw Error(data.errors.join('\n'));
  if (data.intercepted === 0) throw Error('硬刷新未请求静态脚本');
  assertFrames(expected, data.pending, data.frames, data.interactive);
}

async function waitForInteraction(page: Page, delayed: boolean) {
  await expect(page.locator('[data-row-context-target]').first()).toBeVisible();
  if (delayed) {
    const input = page.locator('[data-row-context-target] [data-col-key^="cf:"] input').first();
    await input.click();
    await expect(input).toBeFocused();
  }
  await button(page, '更多').click();
  await expect(page.getByLabel('冻结标题列')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('冻结标题列')).toBeHidden();
  const interactive = await page.evaluate(async () => {
    await document.fonts.ready;
    const start = window.factoryFrames.length;
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    return start;
  });
  return interactive;
}

export function revealWidth(field: Element) {
  const scroll = field.closest<HTMLElement>('.work-table-scroll')!;
  const win = scroll.ownerDocument.defaultView!;
  let right = Math.min(win.innerWidth, scroll.getBoundingClientRect().left + scroll.clientLeft + scroll.clientWidth);
  for (const action of scroll.querySelectorAll('.work-col-action')) {
    if (win.getComputedStyle(action).position === 'sticky')
      right = Math.min(right, action.getBoundingClientRect().left);
  }
  scroll.scrollLeft += Math.max(0, Math.ceil(field.getBoundingClientRect().right - right));
}

async function showWidths(page: Page, key: string) {
  const table = page.locator('.work-table-scroll').first();
  await table.locator('.work-table-head [data-col-key="' + key + '"]').evaluate(revealWidth);
  for (const row of ['.work-table-head', '[data-row-context-target]']) {
    for (const column of ['title', 'status', key]) {
      const cell = table.locator(row + ' [data-col-key="' + column + '"]');
      await expect(cell).toBeVisible();
      await expect(cell).toBeInViewport({ ratio: 1 });
      expect(
        await cell.evaluate((el) => {
          const { left, right, top, height } = el.getBoundingClientRect();
          return [left + 2, (left + right) / 2, right - 2].every((x) =>
            el.contains(document.elementFromPoint(x, top + height / 2)),
          );
        }),
      ).toBe(true);
    }
  }
}

async function reload(
  page: Page,
  id: string,
  expected: Grid[],
  shot: () => Promise<Buffer>,
  url: string,
  applied: boolean,
) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (/hydrat|server rendered|did not match|react error #(?:418|423|425)/i.test(msg.text())) errors.push(msg.text());
  });
  await page.addInitScript({
    content: `
    window.factoryFrames=[];
    const measure=(${sample.toString()});
    requestAnimationFrame(function tick(){
      window.factoryFrames.push(measure());
      requestAnimationFrame(tick);
    });
  `,
  });

  if (applied) {
    await page.goto(url);
    const interactive = await waitForInteraction(page, false);
    const frames = await page.evaluate(() => window.factoryFrames);
    console.log(
      JSON.stringify({
        id,
        phase: '裸地址',
        viewport: page.viewportSize(),
        frames: frames.length,
        interactive,
        errors,
      }),
    );
    assertNavigation(expected, { errors, intercepted: null, pending: null, frames, interactive });
  }
  expect(page.url()).toBe(url);
  const documents: string[] = [];
  const delayed = id === 'pending' || id === 'delayed';
  const gate = Promise.withResolvers<void>();
  const match = (u: URL) => u.origin === new URL(url).origin && u.pathname.startsWith('/_next/static/');
  let intercepted = 0;
  const handler = async (route: Route) => {
    if (route.request().resourceType() === 'script') {
      intercepted++;
      if (delayed) await gate.promise;
    }
    await route.continue();
  };
  const record = (req: Request) => {
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) documents.push(req.url());
  };
  // 普通刷新也启用路由，禁用 HTTP 缓存。
  await page.route(match, handler);
  page.on('request', record);
  try {
    await page.reload({ waitUntil: 'commit' });
    let pending: Frame[] | null = null,
      image: Buffer | undefined;
    if (delayed) {
      await expect.poll(() => intercepted).toBeGreaterThan(0);
      await expect(page.locator('header h1')).toBeVisible();
      await expect(page.getByRole('toolbar').first()).toBeVisible();
      await expect(page.locator('[aria-busy="true"].flex-1')).toBeVisible();
      await page.evaluate(async () => {
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      });
      if (id === 'pending') image = await shot();
      pending = await page.evaluate(() => window.factoryFrames.slice());
      gate.resolve();
    }
    const interactive = await waitForInteraction(page, delayed);
    if (id !== 'width-only') image ??= await shot();
    const frames = await page.evaluate(() => window.factoryFrames);
    console.log(
      JSON.stringify({
        id,
        viewport: page.viewportSize(),
        documents: documents.length,
        intercepted,
        pending: pending?.length,
        interactive,
        frames: frames.length,
        expected,
        errors,
      }),
    );

    expect(documents).toEqual([url]);
    expect(page.url()).toBe(url);
    assertNavigation(expected, { errors, intercepted, pending, frames, interactive });
    return image;
  } finally {
    gate.resolve();
    page.off('request', record);
    await page.unroute(match, handler);
  }
}

export const refreshScene: SceneHandler = async (ctx, page, id, shot) => {
  const layout = await seedLayout(ctx, page, id);
  const { key, project, url } = layout;
  const applied = id !== 'width-only' && id !== 'shared-width';
  const keys = applied ? appliedKeys(key) : layout.defaultKeys;
  if (applied) await applyLayout(page);
  await assertGrid(page, keys, applied);
  const layoutKey = 'kanban:table-layout:' + ctx.actor.userId + ':' + project.id;
  const saved = await stored(page, layoutKey);
  if (applied) expect(JSON.parse(saved ?? 'null')).toMatchObject({ columns: keys, titlePinned: true });
  else expect(saved).toBeNull();
  const initial = await measureGrid(page);
  const widths = id === 'layout-only' ? null : await widenColumns(page, key);
  if (widths === null) expect(await stored(page, widthKey)).toBeNull();
  expect(await stored(page, layoutKey)).toBe(saved);
  if (id === 'shared-width') {
    const other = await seedLayout(ctx, page, 'project-b');
    expect(other.key).not.toBe(key);
    await assertGrid(page, other.defaultKeys, false);
    await assertValues(page, other);
    const [{ head }] = await measureGrid(page);
    for (const column of ['title', 'status', other.key])
      expect(head.find((c) => c.key === column)?.width).toBe(column === other.key ? 104 : widths![column]);
    await showWidths(page, other.key);
    return shot();
  }
  if (id === 'reset') {
    await button(page, '更多').click();
    await button(page, '重置列宽').click();
    await expect(page.getByLabel('冻结标题列')).toBeHidden();
    expect(await stored(page, widthKey)).toBeNull();
    expect(await stored(page, layoutKey)).toBe(saved);
    await assertGrid(page, keys, true);
    compare((await measureGrid(page))[0].head, initial[0].head);
    return shot();
  }
  const expected = await measureGrid(page);
  const image = await reload(page, id, expected, shot, url, applied);
  await assertGrid(page, keys, applied);
  await assertValues(page, layout);
  expect(await stored(page, layoutKey)).toBe(saved);
  expect(JSON.parse((await stored(page, widthKey)) ?? 'null')).toEqual(widths ? { v: 1, widths } : null);
  if (!widths) await assertAdaptiveTitle(page);
  if (id === 'width-only') {
    await showWidths(page, key);
    return shot();
  }
  if (!image) throw Error('缺少刷新截图');
  return image;
};
