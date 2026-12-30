import type { Browser, Page } from '@playwright/test';
import type { Slot } from '../../../scripts/factory-ui/plan';
import type { ScenarioId } from '../../../scripts/factory-ui/catalog';
import type { E2eContext } from '../../support/e2e-harness';
import { desktopViewports } from '../evidence-routes';
import { columns, navigate } from './navigation';
import { refreshScene } from './refresh';

import { preferencesScene } from './preferences';
import { interactionsScene } from './interactions';

export type SceneHandler = (
  ctx: E2eContext,
  page: Page,
  id: ScenarioId,
  shot: () => Promise<Buffer>,
) => Promise<Buffer>;
export const scenes: Record<ScenarioId, SceneHandler> = {
  'user-b': preferencesScene,
  'user-a': preferencesScene,
  'project-b': preferencesScene,
  override: preferencesScene,
  personal: preferencesScene,
  team: preferencesScene,
  'missing-view': preferencesScene,
  'bad-config': preferencesScene,
  renamed: preferencesScene,
  removed: preferencesScene,
  added: preferencesScene,
  empty: preferencesScene,
  'bad-layout': preferencesScene,
  'bad-width': preferencesScene,
  denied: preferencesScene,
  quota: preferencesScene,
  filtered: interactionsScene,
  grouped: interactionsScene,
  sorted: interactionsScene,
  'board-filter': interactionsScene,
  'timeline-filter': interactionsScene,
  bulk: interactionsScene,
  'width-only': refreshScene,
  'layout-only': refreshScene,
  combined: refreshScene,
  pending: refreshScene,
  delayed: refreshScene,
  reset: refreshScene,
  'shared-width': refreshScene,
  applied: columns,
  hidden: columns,
  'applied-hidden': columns,
  pinned: columns,
  columns,
  discard: columns,
  'desktop-small': columns,
  'desktop-large': columns,
  'board-return': navigate,
  'library-return': navigate,
  'shortcut-return': navigate,
  'project-return': navigate,
  'bare-refresh': navigate,
};

export async function runSlot(ctx: E2eContext, browser: Browser, slot: Slot) {
  const id = slot.scene_id as ScenarioId;
  const viewport = desktopViewports.find((v) => v.width + 'x' + v.height === slot.viewport_id);
  if (!viewport || !Object.hasOwn(scenes, id)) throw Error('未注册场景或视口 ' + id);
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    let image: Buffer | undefined;
    let calls = 0;
    const result = await scenes[id](ctx, page, id, async () => {
      if (++calls !== 1) throw Error('重复截图');
      await page.evaluate(async () => {
        await document.fonts.ready;
        let previous = '';
        for (let i = 0; i < 120; i++) {
          await new Promise(requestAnimationFrame);
          const current = JSON.stringify(
            [
              ...document.querySelectorAll(
                'header,.ws-toolbar,[data-col-key],.board-card,[data-slot="popover-content"]',
              ),
            ].map((el) => el.getBoundingClientRect()),
          );
          if (previous === current) return;
          previous = current;
        }
        throw Error('布局未稳定');
      });
      if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth))
        throw Error('页面横向溢出');
      image = await page.screenshot({ type: 'png', fullPage: false, animations: 'disabled' });
      return image;
    });
    if (calls !== 1 || !image || result !== image) throw Error('截图结果不符');
    return result;
  } finally {
    await context.close();
  }
}
