import { expect, test } from '@playwright/test';
import { saveView } from '../../src/server/views/preferences';
import { defaultView } from '../../src/server/views/queries';
import { createItem, editItem } from '../../src/server/work-items/commands';
import { listStatuses, reorderStatuses, saveStatus, setStatusEnabled } from '../../src/server/work-items/settings';
import { saveWorkflowRules } from '../../src/server/work-items/workflows';
import {
  createE2eContext,
  expectNoPageOverflow,
  expectNoSeriousA11yViolations,
  type E2eActor,
  type E2eContext,
} from '../support/e2e-harness';
import { desktopViewports } from './evidence-routes';

const password = 'Status deletion E2E password 2026!';

test.describe.serial('Project settings status deletion & collapsed disabled rows E2E', () => {
  let e2e: E2eContext;
  let actor: E2eActor;

  let reorderProjectId = '';
  let deleteProjectId = '';
  let rejectProjectId = '';
  let savedViewProjectId = '';
  let savedTeamViewId = '';
  let viewDeletedStatusId = '';

  test.beforeAll(async () => {
    e2e = await createE2eContext({
      login: 'sdel_root',
      displayName: '状态删除验收管理员',
      password,
      seed: async (s) => {
        actor = s.actor;

        // 1. Project for collapsed disabled rows, type filter, reorder & dual-viewport a11y
        const p1 = await s.makeProject({ code: 'SD1', name: '折叠与重排项目' });
        reorderProjectId = p1.id;
        const p1Base = await listStatuses(actor, reorderProjectId);
        const p1Todo = p1Base.find((st) => st.category === 'unstarted')!;
        const p1Doing = p1Base.find((st) => st.category === 'started')!;
        const p1Done = p1Base.find((st) => st.category === 'completed')!;
        const disabledMid = await saveStatus(actor, reorderProjectId, {
          name: '停用占位',
          category: 'started',
          applicableTypes: ['task', 'requirement'],
        });
        const disabledDefect = await saveStatus(actor, reorderProjectId, {
          name: '停用缺陷',
          category: 'started',
          applicableTypes: ['defect'],
        });
        await setStatusEnabled(actor, reorderProjectId, disabledMid.id, false);
        await setStatusEnabled(actor, reorderProjectId, disabledDefect.id, false);
        await reorderStatuses(actor, reorderProjectId, [
          p1Todo.id,
          disabledMid.id,
          p1Doing.id,
          disabledDefect.id,
          p1Done.id,
        ]);

        // 2. Project for direct delete (enabled & disabled), draft safety, duplicate-name isolation
        const p2 = await s.makeProject({ code: 'SD2', name: '直接删除与同名隔离项目' });
        deleteProjectId = p2.id;
        await saveStatus(actor, deleteProjectId, { name: '冗余待删', category: 'started' });
        const unusedDisabled = await saveStatus(actor, deleteProjectId, {
          name: '冗余已停用',
          category: 'started',
        });
        await setStatusEnabled(actor, deleteProjectId, unusedDisabled.id, false);
        const usedDup = await saveStatus(actor, deleteProjectId, { name: '待测试', category: 'started' });
        await saveStatus(actor, deleteProjectId, { name: '待测试', category: 'started' });
        await createItem(actor, deleteProjectId, {
          title: '占用同名状态的任务',
          scope: { kind: 'backlog' },
          statusId: usedDup.id,
        });

        // 3. Project for active ref, historical event snapshot ref & active enforced transition rejection
        const p3 = await s.makeProject({ code: 'SD3', name: '引用拦截验证项目' });
        rejectProjectId = p3.id;
        const p3Base = await listStatuses(actor, rejectProjectId);
        const p3Todo = p3Base.find((st) => st.category === 'unstarted')!;
        const p3Doing = p3Base.find((st) => st.category === 'started')!;
        const activeRef = await saveStatus(actor, rejectProjectId, { name: '活跃占用态', category: 'started' });
        await createItem(actor, rejectProjectId, {
          title: '活跃占用工作项',
          scope: { kind: 'backlog' },
          statusId: activeRef.id,
        });
        const historyRef = await saveStatus(actor, rejectProjectId, { name: '历史快照态', category: 'started' });
        const movedItem = await createItem(actor, rejectProjectId, {
          title: '已迁出工作项',
          scope: { kind: 'backlog' },
          statusId: historyRef.id,
        });
        await editItem(actor, rejectProjectId, movedItem.id, movedItem.version, { statusId: p3Doing.id });
        const transitionRef = await saveStatus(actor, rejectProjectId, { name: '受限流转态', category: 'started' });
        await saveWorkflowRules(actor, rejectProjectId, 'requirement', {
          enforceTransitions: true,
          transitions: [
            { fromStatusId: p3Todo.id, toStatusId: transitionRef.id },
            { fromStatusId: p3Todo.id, toStatusId: p3Doing.id },
          ],
        });

        // 4. Project for saved team view with deleted sole status filter
        const p4 = await s.makeProject({ code: 'SD4', name: '保存视图筛选验证项目' });
        savedViewProjectId = p4.id;
        const p4Base = await listStatuses(actor, savedViewProjectId);
        const p4Todo = p4Base.find((st) => st.category === 'unstarted')!;
        const viewTarget = await saveStatus(actor, savedViewProjectId, {
          name: '视图独占待删态',
          category: 'started',
        });
        viewDeletedStatusId = viewTarget.id;
        await createItem(actor, savedViewProjectId, {
          title: '基准可见任务',
          scope: { kind: 'backlog' },
          statusId: p4Todo.id,
        });
        const teamView = await saveView(actor, savedViewProjectId, {
          name: '团队已删状态视图',
          kind: 'team',
          config: { ...defaultView, filters: { statusIds: [viewTarget.id] } },
        });
        savedTeamViewId = teamView.id;
      },
    });
  });

  test.afterAll(async () => {
    await e2e?.close();
  });

  test('1. Collapsed disabled statuses, type filter, and reorder across collapsed disabled rows', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: desktopViewports[0] });
    try {
      await e2e.addSessionCookie(ctx);
      const page = await ctx.newPage();
      await page.goto(`${e2e.url}/projects/${reorderProjectId}/settings`);

      const statusSection = page.locator('#settings-statuses');
      await expect(statusSection).toContainText('启用 3 个 · 已停用 2 个');

      const disabledToggle = statusSection.getByRole('button', { name: /已停用状态（2）/ });
      await expect(disabledToggle).toBeVisible();
      await expect(disabledToggle).toHaveAttribute('aria-expanded', 'false');

      const enabledRows = statusSection.locator('ol > li');
      await expect(enabledRows).toHaveCount(3);
      await expect(enabledRows.nth(0).getByLabel('状态名')).toHaveValue('未开始');
      await expect(enabledRows.nth(1).getByLabel('状态名')).toHaveValue('进行中');
      await expect(enabledRows.nth(2).getByLabel('状态名')).toHaveValue('已完成');
      await expect(statusSection.getByRole('button', { name: '上移', exact: true })).toHaveCount(0);
      await expect(statusSection.getByRole('button', { name: '下移', exact: true })).toHaveCount(0);

      // Dragging 进行中 above 未开始 skips collapsed 停用占位 and immediately swaps with 未开始
      const doingHandle = statusSection.getByRole('button', { name: '拖动排序 进行中', exact: true });
      const todoHandle = statusSection.getByRole('button', { name: '拖动排序 未开始', exact: true });
      await doingHandle.scrollIntoViewIfNeeded();
      const fromBox = (await doingHandle.boundingBox())!;
      const toBox = (await todoHandle.boundingBox())!;
      await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2 - 8, { steps: 2 });
      await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 12 });
      await page.mouse.up();
      await expect(enabledRows.nth(0).getByLabel('状态名')).toHaveValue('进行中');
      await expect(enabledRows.nth(1).getByLabel('状态名')).toHaveValue('未开始');

      // Switch type filter to 缺陷 -> collapsed count updates to 1 and drag handles are disabled
      const filterNav = statusSection.getByRole('navigation', { name: '按类型查看状态' });
      await filterNav.getByRole('link', { name: '缺陷', exact: true }).click();
      await page.waitForURL(/statusType=defect/);
      const defectDisabledToggle = statusSection.getByRole('button', { name: /已停用状态（1）/ });
      await expect(defectDisabledToggle).toBeVisible();
      await expect(defectDisabledToggle).toHaveAttribute('aria-expanded', 'false');
      await expect(enabledRows.nth(1).getByRole('button', { name: /^拖动排序 / })).toBeDisabled();

      // Switch back to 全部 and expand disabled list
      await filterNav.getByRole('link', { name: '全部', exact: true }).click();
      await page.waitForURL((url) => !url.searchParams.has('statusType'));
      await disabledToggle.click();
      await expect(disabledToggle).toHaveAttribute('aria-expanded', 'true');

      const disabledRows = statusSection.locator('ul > li');
      await expect(disabledRows).toHaveCount(2);
      for (let i = 0; i < 2; i += 1) {
        await expect(disabledRows.nth(i).getByRole('button', { name: '启用状态', exact: true })).toBeVisible();
        await expect(disabledRows.nth(i).getByRole('button', { name: '删除', exact: true })).toBeVisible();
        await expect(disabledRows.nth(i).getByRole('button', { name: /^拖动排序 / })).toHaveCount(0);
      }
    } finally {
      await ctx.close();
    }
  });

  test('2. Direct delete (enabled & disabled), unsaved draft safety, duplicate-name isolation, cancel no-op & sync', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: desktopViewports[0] });
    try {
      await e2e.addSessionCookie(ctx);
      const page = await ctx.newPage();
      await page.goto(`${e2e.url}/projects/${deleteProjectId}/settings`);

      const statusSection = page.locator('#settings-statuses');
      const targetRow = statusSection.locator('ol > li').nth(3);
      await expect(targetRow.getByLabel('状态名')).toHaveValue('冗余待删');

      // Edit input without saving -> dialog must display saved name, cancel leaves row intact
      await targetRow.getByLabel('状态名').fill('草稿未保存');
      await targetRow.getByRole('button', { name: '删除', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: '确认删除状态' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('状态名称：冗余待删');
      await expect(dialog).not.toContainText('草稿未保存');
      await expect(dialog).toContainText('适用类型：任务、需求、缺陷');
      await expect(dialog).toContainText('删除后将永久移除该状态，操作不可恢复。');
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(statusSection.locator('ol > li')).toHaveCount(6);

      // Confirm delete enabled status 冗余待删
      await targetRow.getByRole('button', { name: '删除', exact: true }).click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: '确认删除', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('已删除状态「冗余待删」。')).toBeVisible();
      await expect(statusSection.locator('input[value="冗余待删"]')).toHaveCount(0);

      // Expand and delete disabled status 冗余已停用
      await statusSection.getByRole('button', { name: /已停用状态（1）/ }).click();
      const disabledRow = statusSection.locator('ul > li').filter({ has: page.locator('input[value="冗余已停用"]') });
      await disabledRow.getByRole('button', { name: '删除', exact: true }).click();
      await expect(dialog).toContainText('状态名称：冗余已停用');
      await dialog.getByRole('button', { name: '确认删除', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('已删除状态「冗余已停用」。')).toBeVisible();
      await expect(statusSection.getByRole('button', { name: /已停用状态/ })).toHaveCount(0);

      // Duplicate-name isolation: delete unused second 待测试, keep used first 待测试
      const dupRows = statusSection.locator('ol > li').filter({ has: page.locator('input[value="待测试"]') });
      await expect(dupRows).toHaveCount(2);
      await dupRows.nth(1).getByRole('button', { name: '删除', exact: true }).click();
      await dialog.getByRole('button', { name: '确认删除', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(dupRows).toHaveCount(1);

      // Workflow section & board sync + reload persistence
      const workflowSection = page.locator('#settings-workflow');
      await expect(workflowSection).not.toContainText('冗余待删');
      await expect(workflowSection).not.toContainText('冗余已停用');

      await page.goto(`${e2e.url}/projects/${deleteProjectId}?tab=board`);
      await expect(page.locator('section.board-column[aria-label="冗余待删"]')).toHaveCount(0);
      await expect(page.locator('section.board-column[aria-label="冗余已停用"]')).toHaveCount(0);
      await expect(page.locator('section.board-column[aria-label="待测试"]')).toBeVisible();

      await page.goto(`${e2e.url}/projects/${deleteProjectId}/settings`);
      await page.reload();
      await expect(statusSection.locator('input[value="冗余待删"]')).toHaveCount(0);
      await expect(statusSection.locator('input[value="冗余已停用"]')).toHaveCount(0);
      await expect(statusSection.locator('input[value="待测试"]')).toHaveCount(1);
    } finally {
      await ctx.close();
    }
  });

  test('3. Reference (active + historical event snapshot) & active enforced transition-rule rejection UX', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: desktopViewports[0] });
    try {
      await e2e.addSessionCookie(ctx);
      const page = await ctx.newPage();
      await page.goto(`${e2e.url}/projects/${rejectProjectId}/settings`);

      const statusSection = page.locator('#settings-statuses');
      const alert = statusSection.locator('.ws-alert[role="alert"]');
      const dialog = page.getByRole('dialog', { name: '确认删除状态' });

      // (a) Active work item reference
      const activeRow = statusSection.locator('ol > li').filter({ has: page.locator('input[value="活跃占用态"]') });
      await activeRow.getByRole('button', { name: '删除', exact: true }).click();
      await dialog.getByRole('button', { name: '确认删除', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(alert).toContainText('仍有活跃工作项使用');
      await expect(alert).toContainText('转移到其他状态');

      // (b) Historical event snapshot only (item moved out)
      const historyRow = statusSection.locator('ol > li').filter({ has: page.locator('input[value="历史快照态"]') });
      await historyRow.getByRole('button', { name: '删除', exact: true }).click();
      await dialog.getByRole('button', { name: '确认删除', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(alert).toContainText('历史变更记录引用');
      await expect(alert).toContainText('停用状态');

      // (c) Enabled status in active enforced transition rule
      const transRow = statusSection.locator('ol > li').filter({ has: page.locator('input[value="受限流转态"]') });
      await transRow.getByRole('button', { name: '删除', exact: true }).click();
      await expect(dialog).toContainText('参与「需求」当前生效的受限流转规则');
      await dialog.getByRole('button', { name: '确认删除', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(alert).toContainText('参与「需求」当前生效的受限流转规则');

      // Reload confirms all three statuses remain intact
      await page.reload();
      await expect(statusSection.locator('input[value="活跃占用态"]')).toBeVisible();
      await expect(statusSection.locator('input[value="历史快照态"]')).toBeVisible();
      await expect(statusSection.locator('input[value="受限流转态"]')).toBeVisible();
    } finally {
      await ctx.close();
    }
  });

  test('4. Saved team view with deleted sole status filter stays empty with clearable pill', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: desktopViewports[0] });
    try {
      await e2e.addSessionCookie(ctx);
      const page = await ctx.newPage();

      // Delete the status used by the saved team view
      await page.goto(`${e2e.url}/projects/${savedViewProjectId}/settings`);
      const statusSection = page.locator('#settings-statuses');
      const targetRow = statusSection.locator('ol > li').filter({ has: page.locator('input[value="视图独占待删态"]') });
      await targetRow.getByRole('button', { name: '删除', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: '确认删除状态' });
      await dialog.getByRole('button', { name: '确认删除', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('已删除状态「视图独占待删态」。')).toBeVisible();

      // Open saved team view -> 0 rows, clearable 状态: 已删除状态 pill (no raw UUID)
      await page.goto(`${e2e.url}/projects/${savedViewProjectId}?view=${savedTeamViewId}`);
      await expect(page.locator('.work-table-body .work-table-row')).toHaveCount(0);
      await expect(page.getByText('基准可见任务')).toHaveCount(0);

      const filterBar = page.getByRole('region', { name: '当前筛选' });
      await expect(filterBar).toBeVisible();
      await expect(filterBar).toContainText('状态:');
      await expect(filterBar).toContainText('已删除状态');
      await expect(filterBar).not.toContainText(viewDeletedStatusId);

      // Clicking × clears the stale deleted-status filter and reveals project items
      await filterBar.getByRole('button', { name: '移除筛选 状态：已删除状态' }).click();
      await expect(filterBar).toHaveCount(0);
      await expect(page.getByRole('link', { name: /基准可见任务/ })).toBeVisible();
    } finally {
      await ctx.close();
    }
  });

  test('5. Dual-viewport (1280x800 & 1920x1080) zero-overflow & axe-core accessibility check', async ({ browser }) => {
    for (const viewport of desktopViewports) {
      const tag = `${viewport.width}x${viewport.height}`;
      const ctx = await browser.newContext({ viewport });
      try {
        await e2e.addSessionCookie(ctx);
        const page = await ctx.newPage();
        await page.goto(`${e2e.url}/projects/${reorderProjectId}/settings`);

        const statusSection = page.locator('#settings-statuses');
        await statusSection.scrollIntoViewIfNeeded();

        // Collapsed state
        await expectNoPageOverflow(page);
        await expectNoSeriousA11yViolations(page, `settings-statuses collapsed (${tag})`);

        // Expanded disabled state
        await statusSection.getByRole('button', { name: /已停用状态（2）/ }).click();
        await expect(statusSection.locator('ul > li')).toHaveCount(2);
        await expectNoPageOverflow(page);
        await expectNoSeriousA11yViolations(page, `settings-statuses expanded (${tag})`);

        // Open delete-confirmation dialog
        await statusSection.locator('ul > li').first().getByRole('button', { name: '删除', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: '确认删除状态' });
        await expect(dialog).toBeVisible();
        await expectNoPageOverflow(page);
        await expectNoSeriousA11yViolations(page, `settings-statuses delete dialog (${tag})`);
        await dialog.getByRole('button', { name: '取消', exact: true }).click();
        await expect(dialog).toBeHidden();
      } finally {
        await ctx.close();
      }
    }
  });
});
