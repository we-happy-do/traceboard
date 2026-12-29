import { expect, type Locator, type Page } from '@playwright/test';

export async function pointerDrag(page: Page, from: Locator, to: Locator, axis: 'x' | 'y' = 'y'): Promise<void> {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  const sx = a.x + a.width / 2;
  const sy = a.y + a.height / 2;
  const tx = b.x + b.width / 2;
  const ty = b.y + b.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  const dx = axis === 'x' ? (tx >= sx ? 8 : -8) : 0;
  const dy = axis === 'y' ? (ty >= sy ? 8 : -8) : 0;
  await page.mouse.move(sx + dx, sy + dy, { steps: 2 });
  await page.mouse.move(tx, ty, { steps: 12 });
  await page.mouse.up();
  // @dnd-kit/core AbstractPointerSensor detaches its document-capture click suppressor after 50ms.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 60)));
}

export async function pointerDragOutside(page: Page, from: Locator, x: number, y: number, axis: 'x' | 'y' = 'y') {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const sx = a.x + a.width / 2;
  const sy = a.y + a.height / 2;
  const activeDrag = page.locator('[data-dragging="true"], [data-testid="board-column-drag-overlay"]');
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(axis === 'x' ? sx + 8 : sx, axis === 'y' ? sy + 8 : sy, { steps: 2 });
  await expect(activeDrag.first()).toBeVisible();
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.up();
  await expect(activeDrag).toHaveCount(0);
  // @dnd-kit/core AbstractPointerSensor detaches its document-capture click suppressor after 50ms.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 60)));
}

export async function countPosts(page: Page, action: () => Promise<void>): Promise<number> {
  let count = 0;
  const onReq = (req: { method(): string }) => {
    if (req.method() === 'POST') count += 1;
  };
  page.on('request', onReq);
  try {
    await action();
  } finally {
    page.off('request', onReq);
  }
  return count;
}

export async function withPostFailure(page: Page, pathname: string, action: () => Promise<void>): Promise<void> {
  const matcher = (u: URL) => u.pathname === pathname;
  await page.route(matcher, async (route) =>
    route.request().method() === 'POST' ? route.fulfill({ status: 500, body: 'Error' }) : route.continue(),
  );
  try {
    await action();
  } finally {
    await page.unroute(matcher);
  }
}

export async function kbMove(
  page: Page,
  handle: Locator,
  draggingEl: Locator,
  key: string,
  targetEl: Locator,
  pos: string,
) {
  await handle.focus();
  await page.keyboard.press('Space');
  await expect(draggingEl).toHaveAttribute('data-dragging', 'true');
  await page.keyboard.press(key);
  await expect(targetEl).toHaveAttribute('data-drop-position', pos);
  await page.keyboard.press('Space');
}

export async function kbEscapeCancel(page: Page, handle: Locator, key: string) {
  await handle.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('[data-dragging="true"]')).toHaveCount(1);
  await page.keyboard.press(key);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-dragging="true"]')).toHaveCount(0);
}
