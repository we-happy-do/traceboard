import { expect, type Page } from '@playwright/test';
import { saveView } from '../../../src/server/views/preferences';
import { saveCustomField } from '../../../src/server/work-items/custom-fields';
import { defaultView } from '../../../src/shared/view-config';
import type { E2eContext } from '../../support/e2e-harness';
import {
  appliedKeys,
  applyLayout,
  assertGrid,
  assertValues,
  button,
  seedLayout,
  switchBuiltins,
  tail,
  type Layout,
} from './layout';
import { assertAdaptiveTitle, measureGrid, widenColumns } from './refresh';
import { unobstructed } from './interactions';
import type { SceneHandler } from './scenes';

const widthKey = 'kanban:table-column-widths';
const storageKey = (user: string, layout: Layout) => 'kanban:table-layout:' + user + ':' + layout.project.id;
const read = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);
const swapped = ['assignee', 'status', ...tail.slice(2)];

async function saved(page: Page, key: string, columns: string[], titlePinned: boolean) {
  const value = await read(page, key);
  expect(JSON.parse(value ?? 'null')).toMatchObject({ v: 1, columns, titlePinned });
  return value;
}

async function isolation(ctx: E2eContext, page: Page, a: Layout, id: string, before: string | null) {
  let b = a;
  let user = ctx.actor.userId;
  if (id === 'project-b') {
    b = await seedLayout(ctx, page, 'desktop-large');
    expect(b.key).not.toBe(a.key);
  } else {
    const account = await ctx.createReadyUser(
      id + '-' + page.viewportSize()!.width + '-' + a.project.id.slice(0, 8),
      '列布局乙',
      { projectId: a.project.id },
    );
    user = account.userId;
    await ctx.addSessionCookie(page.context(), account.secret);
    await page.goto(a.url);
  }
  const ka = storageKey(ctx.actor.userId, a),
    kb = storageKey(user, b);
  await assertGrid(page, b.defaultKeys, false);
  expect(await read(page, kb)).toBeNull();
  await switchBuiltins(page);
  const columns = ['number', 'title', ...swapped, b.key];
  await assertGrid(page, columns, false);
  const second = await saved(page, kb, columns, false);
  if (id === 'project-b') {
    await page.goto(a.url);
    await assertGrid(page, appliedKeys(a.key), true);
  }
  await page.goto(b.url);
  await assertGrid(page, columns, false);
  if (id === 'user-a') {
    await ctx.addSessionCookie(page.context());
    await page.goto(a.url);
    await assertGrid(page, appliedKeys(a.key), true);
  }
  expect(await read(page, ka)).toBe(before);
  expect(await read(page, kb)).toBe(second);
  const current = id === 'user-a' ? a : b;
  await expect(page).toHaveURL(current.url);
  await expect(page.locator('header h1')).toContainText(current.project.name);
  await assertValues(page, current);
  for (const col of ['status', 'assignee'])
    await unobstructed(page.locator('.work-table-head [data-col-key="' + col + '"]'));
}

async function view(ctx: E2eContext, page: Page, a: Layout, id: string) {
  const personal = await saveView(ctx.actor, a.project.id, {
    name: '个人布局',
    kind: 'personal',
    config: { ...defaultView, columns: ['title', 'priority'] },
  });
  const team = await saveView(ctx.actor, a.project.id, {
    name: '团队布局',
    kind: 'team',
    config: { ...defaultView, columns: ['title', 'status'] },
  });
  const config = JSON.stringify({ ...defaultView, columns: ['title', 'type'] });
  const cases: Record<string, [Record<string, string>, string[], string?]> = {
    personal: [{ view: personal.id }, ['title', 'priority']],
    team: [{ view: team.id }, ['title', 'status']],
    override: [{ view: team.id, config }, ['title', 'type']],
    'missing-view': [{ view: a.project.id, config }, a.defaultKeys, '所选视图已删除或不可见'],
    'bad-config': [{ config: 'bad' }, appliedKeys(a.key), '无法使用所选配置'],
  };
  const [params, columns, warning] = cases[id];
  const url = a.url + '?' + new URLSearchParams(params);
  await page.goto(url);
  await assertGrid(page, columns, id === 'bad-config');
  await expect(page).toHaveURL(url);
  if (warning) await unobstructed(page.getByRole('alert').filter({ hasText: warning }));
  await unobstructed(page.locator('.work-table-head [data-col-key]').nth(1));
}

async function fields(ctx: E2eContext, page: Page, a: Layout, id: string) {
  const fieldId = a.key.slice(3);
  let columns = appliedKeys(a.key);
  if (id === 'added') {
    await button(page, '更多').click();
    await page
      .getByRole('listitem')
      .filter({ has: button(page, '拖动排序 项目列') })
      .getByRole('button', { name: '隐藏' })
      .click();
    await button(page, '应用').click();
    await assertGrid(page, ['title', ...tail], true);
    const raw = await saved(page, storageKey(ctx.actor.userId, a), ['title', ...tail], true);
    expect(JSON.parse(raw!).knownFieldIds).toContain(fieldId);
    const added = await saveCustomField(ctx.actor, a.project.id, {
      name: '库存量',
      fieldType: 'number',
      showInTable: true,
    });
    columns = ['title', ...tail, 'cf:' + added.id];
  } else {
    const field = await saveCustomField(ctx.actor, a.project.id, {
      id: fieldId,
      name: id === 'removed' ? '项目' : '渠道编号',
      enabled: id !== 'removed',
    });
    expect(field.id).toBe(fieldId);
    if (id === 'removed') columns = ['title', ...tail];
  }
  await page.goto(a.url);
  await assertGrid(page, columns, true);
  if (id === 'renamed') await assertValues(page, a);
  const key = id === 'added' ? columns.at(-1) : columns[1];
  const header = page.locator('.work-table-head [data-col-key="' + key + '"]');
  await expect(header).toContainText(id === 'added' ? '库存量' : id === 'removed' ? '状态' : '渠道编号');
  await header.scrollIntoViewIfNeeded();
  await unobstructed(header);
  await unobstructed(page.locator('[data-row-context-target] [data-col-key="' + key + '"]'));
}

async function storage(page: Page, a: Layout, id: string, key: string, before: string | null) {
  const widths = await widenColumns(page, a.key);
  const raw = await read(page, widthKey);
  if (id === 'denied') {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          Reflect.set(window, 'factoryDenied', true);
          throw new DOMException('拒绝', 'SecurityError');
        },
      });
    });
  } else if (id === 'quota') {
    await page.addInitScript((target) => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (this === localStorage && k === target) {
          Reflect.set(window, 'factoryQuota', true);
          throw new DOMException('写满', 'QuotaExceededError');
        }
        write.call(this, k, v);
      };
    }, key);
  } else {
    const broken = id === 'bad-layout' ? key : widthKey;
    await page.evaluate((k) => localStorage.setItem(k, '{'), broken);
    expect(await read(page, broken)).toBe('{');
  }
  await page.goto(a.url);
  const restored = id === 'bad-width' || id === 'quota';
  await assertGrid(page, restored ? appliedKeys(a.key) : a.defaultKeys, restored);
  const [{ head }] = await measureGrid(page);
  expect(head.find((c) => c.key === 'status')?.width).toBe(id === 'quota' || id === 'bad-layout' ? widths.status : 112);
  if (id === 'denied') {
    expect(await page.evaluate(() => Reflect.get(window, 'factoryDenied'))).toBe(true);
    await button(page, '更多').click();
    await expect(page.getByLabel('冻结标题列')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByLabel('冻结标题列')).toBeHidden();
  } else {
    if (id === 'quota') {
      expect(await page.evaluate(() => Reflect.has(window, 'factoryQuota'))).toBe(false);
      await switchBuiltins(page);
      await assertGrid(page, ['title', a.key, ...swapped], false);
      expect(await page.evaluate(() => Reflect.get(window, 'factoryQuota'))).toBe(true);
    }
    if (restored) expect(await read(page, key)).toBe(before);
    if (id !== 'bad-width') expect(await read(page, widthKey)).toBe(raw);
    else await assertAdaptiveTitle(page);
  }
  await unobstructed(page.locator('.work-table-head [data-col-key="status"]'));
}

export const preferencesScene: SceneHandler = async (ctx, page, id, shot) => {
  const a = await seedLayout(ctx, page, id);
  const key = storageKey(ctx.actor.userId, a);
  if (id === 'empty') {
    for (const k of [key, widthKey]) expect(await read(page, k)).toBeNull();
    await assertGrid(page, a.defaultKeys, false);
    await assertAdaptiveTitle(page);
  } else {
    await applyLayout(page);
    await assertGrid(page, appliedKeys(a.key), true);
    const before = await saved(page, key, appliedKeys(a.key), true);
    if (['user-a', 'user-b', 'project-b'].includes(id)) await isolation(ctx, page, a, id, before);
    else if (['added', 'removed', 'renamed'].includes(id)) await fields(ctx, page, a, id);
    else if (['denied', 'quota', 'bad-layout', 'bad-width'].includes(id)) await storage(page, a, id, key, before);
    else {
      await view(ctx, page, a, id);
      expect(await read(page, key)).toBe(before);
    }
  }
  await unobstructed(page.locator('[data-row-context-target] [data-col-key="title"]'));
  return shot();
};
