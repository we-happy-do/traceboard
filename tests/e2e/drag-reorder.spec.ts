import { expect, test, type Locator, type Page } from '@playwright/test';
import { setProjectArchived } from '../../src/server/projects/lifecycle';
import { createItem } from '../../src/server/work-items/commands';
import { listStatuses, reorderStatuses, saveStatus, setStatusEnabled } from '../../src/server/work-items/settings';
import { saveWorkflowRules } from '../../src/server/work-items/workflows';
import {
  countPosts,
  kbEscapeCancel,
  kbMove,
  pointerDrag,
  pointerDragOutside,
  withPostFailure,
} from '../support/drag-helpers';
import { createE2eContext, type E2eActor, type E2eContext } from '../support/e2e-harness';

let e2e: E2eContext;
let actor: E2eActor;

test.beforeAll(async () => {
  e2e = await createE2eContext({ password: 'Drag reorder E2E password 2026!' });
  actor = e2e.actor;
});

test.afterAll(async () => {
  await e2e?.close();
});

test.beforeEach(async ({ context }) => {
  await e2e.addSessionCookie(context);
});

const readSettingNames = (page: Page) =>
  page
    .locator('#settings-statuses ol > li')
    .evaluateAll((rows) =>
      rows.map((r) => (r.querySelector<HTMLInputElement>('input[name="name"]')?.value ?? '').trim()),
    );

const readLaneNames = (lane: Locator) =>
  lane
    .locator('section.board-column .board-column-name')
    .evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()));

const btn = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true });

test('settings statuses: pointer & keyboard drag, draft preservation, cancel/out-of-bounds, filter/archive, long list & rollback', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const p = await e2e.makeProject({ code: 'SETD', name: '设置拖拽排序' });
  const [todo, doing, done] = await listStatuses(actor, p.id);
  const review = await saveStatus(actor, p.id, { name: '待评审', category: 'started' });
  const disabledMid = await saveStatus(actor, p.id, { name: '停用占位', category: 'started' });
  await setStatusEnabled(actor, p.id, disabledMid.id, false);
  await reorderStatuses(actor, p.id, [todo.id, disabledMid.id, doing.id, review.id, done.id]);

  await page.goto(`${e2e.url}/projects/${p.id}/settings`);
  const section = page.locator('#settings-statuses');
  const scroller = page.locator('[data-settings-scroll-container="true"]');
  const getScrollTop = () => scroller.evaluate((el) => el.scrollTop);
  await section.scrollIntoViewIfNeeded();
  await expect(btn(section, '上移')).toHaveCount(0);
  await expect(btn(section, '下移')).toHaveCount(0);

  // Unsaved draft in another row survives drag reorder; focus & scroll stay stable
  await section.locator('ol > li').nth(1).getByLabel('状态名').fill('进行中-未保存草稿');
  const scrollBefore = await getScrollTop();
  const doneHandle = btn(section, '拖动排序 已完成');
  await pointerDrag(page, doneHandle, btn(section, '拖动排序 未开始'));
  await expect.poll(() => readSettingNames(page)).toEqual(['已完成', '未开始', '进行中-未保存草稿', '待评审']);
  await expect(doneHandle).toBeFocused();
  expect(Math.abs((await getScrollTop()) - scrollBefore)).toBeLessThanOrEqual(24);

  // Reload persists & matches Board columns; disabled status keeps exact slot
  await page.reload();
  await expect.poll(() => readSettingNames(page)).toEqual(['已完成', '未开始', '进行中', '待评审']);
  expect((await listStatuses(actor, p.id)).map((s) => s.name)).toEqual([
    '已完成',
    '停用占位',
    '未开始',
    '进行中',
    '待评审',
  ]);
  await page.goto(`${e2e.url}/projects/${p.id}?tab=board`);
  await expect
    .poll(() => readLaneNames(page.locator('section[data-lane-id]').first()))
    .toEqual(['已完成', '未开始', '进行中', '待评审']);

  // Keyboard drag + Escape cancel (0 POST) + drop outside list (0 POST)
  await page.goto(`${e2e.url}/projects/${p.id}/settings`);
  await section.scrollIntoViewIfNeeded();
  const todoHandle = btn(section, '拖动排序 未开始');
  await kbMove(
    page,
    todoHandle,
    section.locator('ol > li').nth(1),
    'ArrowUp',
    section.locator('ol > li').nth(0),
    'before',
  );
  await expect.poll(() => readSettingNames(page)).toEqual(['未开始', '已完成', '进行中', '待评审']);
  await expect(todoHandle).toBeFocused();

  expect(await countPosts(page, () => kbEscapeCancel(page, todoHandle, 'ArrowDown'))).toBe(0);
  expect(await countPosts(page, () => pointerDragOutside(page, todoHandle, 16, 16))).toBe(0);
  await expect.poll(() => readSettingNames(page)).toEqual(['未开始', '已完成', '进行中', '待评审']);

  // Type filter disables handles & shows switch-back-to-all hint
  const filterNav = section.getByRole('navigation', { name: '按类型查看状态' });
  await filterNav.getByRole('link', { name: '缺陷', exact: true }).click();
  await page.waitForURL(/statusType=defect/);
  await expect(todoHandle).toBeDisabled();
  const switchAll = section.getByRole('link', { name: '切回全部', exact: true });
  await expect(switchAll).toBeVisible();
  await switchAll.click();
  await page.waitForURL((u) => !u.searchParams.has('statusType'));
  await expect(todoHandle).toBeEnabled();

  // Save failure rolls back visual order and displays role="alert"
  await withPostFailure(page, `/projects/${p.id}/settings`, async () => {
    await pointerDrag(page, btn(section, '拖动排序 待评审'), todoHandle);
    await expect(section.locator('[role="alert"]')).toBeVisible();
    await expect.poll(() => readSettingNames(page)).toEqual(['未开始', '已完成', '进行中', '待评审']);
  });

  // Archived project disables handles
  const archivedProj = await e2e.makeProject({ code: 'SETA', name: '归档设置项目' });
  await setProjectArchived(actor, archivedProj.id, true);
  await page.goto(`${e2e.url}/projects/${archivedProj.id}/settings`);
  await expect(
    page
      .locator('#settings-statuses')
      .getByRole('button', { name: /^拖动排序 / })
      .first(),
  ).toBeDisabled();

  // Long status list (11 statuses): drag off-viewport bottom status to top via scrolling
  const longProj = await e2e.makeProject({ code: 'SETL', name: '长列表拖拽项目' });
  for (let i = 1; i <= 8; i += 1) {
    await saveStatus(actor, longProj.id, { name: `扩展状态${i}`, category: 'started' });
  }
  await page.goto(`${e2e.url}/projects/${longProj.id}/settings`);
  const bottomHandle = btn(page.locator('#settings-statuses'), '拖动排序 扩展状态8');
  await bottomHandle.scrollIntoViewIfNeeded();
  const sBox = (await bottomHandle.boundingBox())!;
  await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2 - 8, { steps: 2 });
  await page.mouse.wheel(0, -900);
  const topHandle = btn(page.locator('#settings-statuses'), '拖动排序 未开始');
  await expect(topHandle).toBeInViewport();
  const tBox = (await topHandle.boundingBox())!;
  await page.mouse.move(tBox.x + tBox.width / 2, tBox.y + tBox.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await readSettingNames(page))[0]).toBe('扩展状态8');
});

test('board columns: multi-swimlane sync, keyboard/cancel/out-of-bounds, filtered hidden slots, wide board, card isolation, rollback & permissions', async ({
  browser,
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const p = await e2e.makeProject({ code: 'BRDD', name: '看板列拖拽' });
  const member = await e2e.createReadyUser('brdd_member', '普通成员', { projectId: p.id, role: 'member' });
  const [todo, doing, done] = await listStatuses(actor, p.id);
  const reqOnly = await saveStatus(actor, p.id, {
    name: '仅需求态',
    category: 'started',
    applicableTypes: ['requirement'],
  });
  const disabledCol = await saveStatus(actor, p.id, { name: '停用列', category: 'started' });
  await setStatusEnabled(actor, p.id, disabledCol.id, false);
  await reorderStatuses(actor, p.id, [todo.id, reqOnly.id, disabledCol.id, doing.id, done.id]);
  await saveWorkflowRules(actor, p.id, 'task', {
    enforceTransitions: true,
    transitions: [{ fromStatusId: todo.id, toStatusId: doing.id }],
  });

  const scope = { kind: 'backlog' as const };
  const task1 = await createItem(actor, p.id, {
    title: '卡片甲',
    type: 'task',
    statusId: todo.id,
    scope,
    assigneeId: actor.userId,
  });
  await createItem(actor, p.id, { title: '卡片乙', type: 'task', statusId: todo.id, scope, assigneeId: actor.userId });
  await createItem(actor, p.id, {
    title: '成员卡片',
    type: 'task',
    statusId: doing.id,
    scope,
    assigneeId: member.userId,
  });

  await page.goto(`${e2e.url}/projects/${p.id}?tab=board&lanes=1`);
  const lanes = page.locator('section[data-lane-id]');
  await expect(lanes).toHaveCount(2);

  // ColumnHeaderMenu has only 编辑状态 & 停用 (no 左移/右移), and StatusManagerDialog works
  await btn(lanes.first(), '列操作 进行中').click();
  const colMenu = page.getByRole('menu', { name: '进行中 列操作' });
  await expect(colMenu.getByRole('menuitem', { name: '编辑状态', exact: true })).toBeVisible();
  await expect(colMenu.getByRole('menuitem', { name: '停用', exact: true })).toBeVisible();
  await expect(colMenu.getByRole('menuitem', { name: /左移|右移/ })).toHaveCount(0);
  await colMenu.getByRole('menuitem', { name: '编辑状态', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '管理看板状态' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '管理看板状态' })).toBeHidden();

  // Drag last column (empty 已完成) before first column from non-first swimlane -> all swimlanes sync
  const multiLaneSave = page.waitForResponse(
    (res) => res.request().method() === 'POST' && res.url().includes(`/projects/${p.id}`),
  );
  await pointerDrag(page, btn(lanes.nth(1), '拖动排序 已完成列'), btn(lanes.nth(1), '拖动排序 未开始列'), 'x');
  await multiLaneSave;
  const afterMultiLane = ['已完成', '未开始', '仅需求态', '进行中'];
  await expect.poll(() => readLaneNames(lanes.nth(0))).toEqual(afterMultiLane);
  await expect.poll(() => readLaneNames(lanes.nth(1))).toEqual(afterMultiLane);

  // Card status, assignee, and intra-column order remain untouched
  const lane0TodoCards = lanes
    .nth(0)
    .locator('section.board-column[aria-label="未开始"] article.board-card .board-card-link');
  await expect(lane0TodoCards).toHaveCount(2);
  await expect(lane0TodoCards.nth(0)).toContainText('卡片甲');
  await expect(lane0TodoCards.nth(1)).toContainText('卡片乙');
  await expect(lanes.nth(1).locator('section.board-column[aria-label="进行中"]')).toContainText('成员卡片');

  // Reload persists & Settings matches
  await page.reload();
  await expect.poll(() => readLaneNames(lanes.nth(0))).toEqual(afterMultiLane);
  await page.goto(`${e2e.url}/projects/${p.id}/settings`);
  await expect.poll(() => readSettingNames(page)).toEqual(afterMultiLane);

  // Flat board: keyboard column drag, Escape cancel (0 POST), drop outside (0 POST)
  await page.goto(`${e2e.url}/projects/${p.id}?tab=board`);
  const flatLane = page.locator('section[data-lane-id]').first();
  const todoColHandle = btn(flatLane, '拖动排序 未开始列');
  await todoColHandle.focus();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('board-column-drag-overlay')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(flatLane.locator('section.board-column[aria-label="已完成"]')).toHaveAttribute(
    'data-drop-position',
    'before',
  );
  await page.keyboard.press('Space');
  await expect(page.getByTestId('board-column-drag-overlay')).toHaveCount(0);
  await expect.poll(() => readLaneNames(flatLane)).toEqual(['未开始', '已完成', '仅需求态', '进行中']);
  await expect(todoColHandle).toBeFocused();

  expect(
    await countPosts(page, async () => {
      await page.keyboard.press('Space');
      await expect(page.getByTestId('board-column-drag-overlay')).toBeVisible();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('board-column-drag-overlay')).toHaveCount(0);
    }),
  ).toBe(0);
  expect(await countPosts(page, () => pointerDragOutside(page, todoColHandle, 16, 16, 'x'))).toBe(0);

  // Single-type filter (task): hidden 仅需求态 & disabled 停用列 keep exact original slots
  await page.getByRole('button', { name: /^筛选/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: '类型', exact: true }).click();
  await page.getByRole('checkbox', { name: '任务', exact: true }).check();
  await page.keyboard.press('Escape');
  await expect.poll(() => readLaneNames(flatLane)).toEqual(['未开始', '已完成', '进行中']);
  await pointerDrag(page, btn(flatLane, '拖动排序 进行中列'), btn(flatLane, '拖动排序 未开始列'), 'x');
  await expect.poll(() => readLaneNames(flatLane)).toEqual(['进行中', '未开始', '已完成']);
  await page.getByRole('button', { name: /^筛选/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: '清空全部筛选', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect.poll(() => readLaneNames(flatLane)).toEqual(['进行中', '未开始', '仅需求态', '已完成']);
  expect((await listStatuses(actor, p.id)).map((s) => s.name)).toEqual([
    '进行中',
    '未开始',
    '停用列',
    '仅需求态',
    '已完成',
  ]);

  // Card drag respects workflow rules & does not reorder columns
  const card1Handle = page.getByTestId(`drag-${task1.id}`);
  await pointerDrag(page, card1Handle, flatLane.locator('section.board-column[aria-label="已完成"]'), 'x');
  await expect(page.locator('main').getByRole('alert')).toBeVisible();
  await expect(flatLane.locator('section.board-column[aria-label="未开始"]')).toContainText('卡片甲');
  const doingCol = flatLane.locator('section.board-column[aria-label="进行中"]');
  await pointerDrag(page, card1Handle, doingCol, 'x');
  await expect(doingCol).toContainText('卡片甲');
  await expect.poll(() => readLaneNames(flatLane)).toEqual(['进行中', '未开始', '仅需求态', '已完成']);

  // Save failure rolls back all swimlanes and displays role="alert"
  await page.goto(`${e2e.url}/projects/${p.id}?tab=board&lanes=1`);
  await withPostFailure(page, `/projects/${p.id}`, async () => {
    await pointerDrag(page, btn(lanes.nth(0), '拖动排序 已完成列'), btn(lanes.nth(0), '拖动排序 进行中列'), 'x');
    await expect(page.locator('main').getByRole('alert')).toBeVisible();
    await expect.poll(() => readLaneNames(lanes.nth(0))).toEqual(['进行中', '未开始', '仅需求态', '已完成']);
    await expect.poll(() => readLaneNames(lanes.nth(1))).toEqual(['进行中', '未开始', '仅需求态', '已完成']);
  });

  // Non-admin member & archived project see zero column drag handles
  const memberCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await e2e.addSessionCookie(memberCtx, member.secret);
    const memberPage = await memberCtx.newPage();
    await memberPage.goto(`${e2e.url}/projects/${p.id}?tab=board`);
    await expect(memberPage.locator('section.board-column[aria-label="未开始"]')).toBeVisible();
    await expect(memberPage.locator('[data-col-drag-status]')).toHaveCount(0);
  } finally {
    await memberCtx.close();
  }
  const archBoard = await e2e.makeProject({ code: 'BRDA', name: '归档看板项目' });
  await setProjectArchived(actor, archBoard.id, true);
  await page.goto(`${e2e.url}/projects/${archBoard.id}?tab=board`);
  await expect(page.locator('section.board-column[aria-label="未开始"]')).toBeVisible();
  await expect(page.locator('[data-col-drag-status]')).toHaveCount(0);

  // Wide board (8 columns overflowing horizontally at 1280x800): drag off-viewport last column to first
  const wide = await e2e.makeProject({ code: 'BRDW', name: '宽看板横向滚动' });
  for (let i = 1; i <= 5; i += 1) await saveStatus(actor, wide.id, { name: `宽列${i}`, category: 'started' });
  await page.goto(`${e2e.url}/projects/${wide.id}?tab=board`);
  const wideLane = page.locator('section[data-lane-id]').first();
  const scroller = wideLane.locator('div.overflow-x-auto').first();
  expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  const lastHandle = btn(wideLane, '拖动排序 宽列5列');
  await lastHandle.scrollIntoViewIfNeeded();
  const sBox = (await lastHandle.boundingBox())!;
  await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(sBox.x + sBox.width / 2 - 10, sBox.y + sBox.height / 2, { steps: 2 });
  await scroller.evaluate((el) => el.scrollTo({ left: 0 }));
  const fBox = (await btn(wideLane, '拖动排序 未开始列').boundingBox())!;
  const wideSave = page.waitForResponse(
    (res) => res.request().method() === 'POST' && res.url().includes(`/projects/${wide.id}`),
  );
  await page.mouse.move(fBox.x + fBox.width / 2, fBox.y + fBox.height / 2, { steps: 12 });
  await page.mouse.up();
  await wideSave;
  await expect.poll(async () => (await readLaneNames(wideLane))[0]).toBe('宽列5');
  await page.reload();
  await expect.poll(async () => (await readLaneNames(wideLane))[0]).toBe('宽列5');
});

test('table group & sort popovers: real drag, Escape isolation, draft-only, cancel/outside-click/clear/reset', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const p = await e2e.makeProject({ code: 'TBLD', name: '表格配置拖拽' });
  const [todo, doing] = await e2e.getStatuses(p.id);
  const scope = { kind: 'backlog' as const };
  await createItem(actor, p.id, { title: '低优任务', type: 'task', priority: 'low', statusId: todo.id, scope });
  await createItem(actor, p.id, { title: '高优缺陷', type: 'defect', priority: 'high', statusId: doing.id, scope });
  await createItem(actor, p.id, {
    title: '紧急需求',
    type: 'requirement',
    priority: 'urgent',
    statusId: todo.id,
    scope,
  });

  await page.goto(`${e2e.url}/projects/${p.id}`);
  const baseUrl = page.url();

  // --- Group popover ---
  const groupBtn = page.getByRole('button', { name: /^分组/ });
  const groupSelect = (n: number) => page.locator('label', { hasText: `第 ${n} 级分组` }).locator('select');
  const pickThreeGroups = async () => {
    await groupSelect(1).selectOption('status');
    await groupSelect(2).selectOption('priority');
    await groupSelect(3).selectOption('type');
  };

  await groupBtn.click();
  await groupSelect(1).selectOption('status');
  await groupSelect(2).selectOption('priority');
  await expect(groupSelect(3)).toHaveValue('');
  await expect(page.getByRole('button', { name: /^拖动排序第 / })).toHaveCount(2);
  await groupSelect(3).selectOption('type');
  await expect(page.getByRole('button', { name: /向上移动分组|向下移动分组/ })).toHaveCount(0);
  await groupSelect(1).click();
  await expect(page.locator('[data-dragging="true"]')).toHaveCount(0);

  // Pointer drag level 3 -> level 1 is draft-only before 应用
  await pointerDrag(page, btn(page, '拖动排序第 3 级分组 类型'), btn(page, '拖动排序第 1 级分组 状态'));
  await expect(groupSelect(1)).toHaveValue('type');
  await expect(groupSelect(2)).toHaveValue('status');
  await expect(groupSelect(3)).toHaveValue('priority');
  expect(page.url()).toBe(baseUrl);
  await expect(page.locator('[data-group-level="1"]')).toHaveCount(0);

  // 取消 & outside click discard draft
  await btn(page, '取消').click();
  await expect(groupSelect(1)).toBeHidden();
  await groupBtn.click();
  await expect(groupSelect(1)).toHaveValue('');
  await groupSelect(1).selectOption('status');
  await page.mouse.click(10, 10);
  await expect(groupSelect(1)).toBeHidden();
  await groupBtn.click();
  await expect(groupSelect(1)).toHaveValue('');

  // Escape during active keyboard drag cancels drag ONLY; second Escape closes popover
  await pickThreeGroups();
  await kbEscapeCancel(page, btn(page, '拖动排序第 3 级分组 类型'), 'ArrowUp');
  await expect(groupSelect(1)).toBeVisible();
  await expect(groupSelect(3)).toHaveValue('type');
  await page.keyboard.press('Escape');
  await expect(groupSelect(1)).toBeHidden();

  // Apply dragged order & Clear grouping
  await groupBtn.click();
  await pickThreeGroups();
  await pointerDrag(page, btn(page, '拖动排序第 3 级分组 类型'), btn(page, '拖动排序第 1 级分组 状态'));
  await expect(groupSelect(1)).toHaveValue('type');
  await btn(page, '应用').click();
  await expect(groupSelect(1)).toBeHidden();
  await expect(page.locator('[data-group-level="3"]').first()).toBeVisible();
  await groupBtn.click();
  await expect(groupSelect(1)).toHaveValue('type');
  await btn(page, '清空').click();
  await expect(page.locator('[data-group-level="1"]')).toHaveCount(0);

  // --- Sort popover ---
  const sortBtn = page.getByRole('button', { name: /^排序/ });
  const addSortSelect = page.locator('label', { hasText: '添加排序字段' }).locator('select');
  const readSortRows = () =>
    page
      .locator('[data-slot="popover-content"] ol > li')
      .evaluateAll((rows) => rows.map((r) => (r as HTMLElement).innerText.replace(/\s+/g, ' ').trim()));
  const setupThreeSorts = async () => {
    await addSortSelect.selectOption('priority');
    await btn(page.locator('[data-slot="popover-content"] ol > li').nth(1), '升序').click();
    await addSortSelect.selectOption('status');
  };

  await sortBtn.click();
  await expect(btn(page, '优先')).toHaveCount(0);
  await setupThreeSorts();
  await expect.poll(readSortRows).toEqual(['1. 编号 升序 移除', '2. 优先级 降序 移除', '3. 状态 升序 移除']);

  // Pointer drag moves field + direction together (draft-only before 应用)
  const urlBeforeSort = page.url();
  await pointerDrag(page, btn(page, '拖动排序 优先级排序规则'), btn(page, '拖动排序 编号排序规则'));
  await expect.poll(readSortRows).toEqual(['1. 优先级 降序 移除', '2. 编号 升序 移除', '3. 状态 升序 移除']);
  expect(page.url()).toBe(urlBeforeSort);

  // 取消 & outside click discard draft
  await btn(page, '取消').click();
  await sortBtn.click();
  await expect.poll(readSortRows).toEqual(['1. 编号 升序 移除']);
  await addSortSelect.selectOption('priority');
  await page.mouse.click(10, 10);
  await sortBtn.click();
  await expect.poll(readSortRows).toEqual(['1. 编号 升序 移除']);

  // Keyboard drag + Escape isolation + Apply + Reset
  await setupThreeSorts();
  const prioSortHandle = btn(page, '拖动排序 优先级排序规则');
  await kbEscapeCancel(page, prioSortHandle, 'ArrowUp');
  await expect(addSortSelect).toBeVisible();
  await expect.poll(readSortRows).toEqual(['1. 编号 升序 移除', '2. 优先级 降序 移除', '3. 状态 升序 移除']);

  const sortRows = page.locator('[data-slot="popover-content"] ol > li');
  await kbMove(page, prioSortHandle, sortRows.nth(1), 'ArrowUp', sortRows.nth(0), 'before');
  await expect.poll(readSortRows).toEqual(['1. 优先级 降序 移除', '2. 编号 升序 移除', '3. 状态 升序 移除']);
  await btn(page, '应用').click();
  await expect(page.locator('.work-table-body .work-table-row').first()).toContainText('紧急需求');

  await sortBtn.click();
  await expect.poll(readSortRows).toEqual(['1. 优先级 降序 移除', '2. 编号 升序 移除', '3. 状态 升序 移除']);
  await btn(page, '重置').click();
  await expect(page.locator('.work-table-body .work-table-row').first()).toContainText('低优任务');
});
