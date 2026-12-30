import { chromium } from '@playwright/test';
import type { Slot } from '../../../scripts/factory-ui/plan';
import { createE2eContext } from '../../support/e2e-harness';
import { testDatabaseUrl } from '../../support/setup-db';

import { runSlot } from './scenes';

async function collect(slots: Slot[]) {
  if (
    process.env.TEST_WEB_MODE !== 'prod' ||
    !/^postgres(?:ql)?:\/\/kanban_test(?::[^@/?#\s]*)?@127\.0\.0\.1:55433\/kanban_test$/.test(testDatabaseUrl())
  )
    throw Error('测试环境不符');
  const ctx = await createE2eContext();
  try {
    const browser = await chromium.launch();
    try {
      for (const slot of slots) {
        if (process.exitCode) throw Error('已中止采集');
        const png = await runSlot(ctx, browser, slot);
        await new Promise<void>((resolve, reject) =>
          process.send!({ slot, png }, (error: Error | null) => (error ? reject(error) : resolve())),
        );
      }
    } finally {
      await browser.close();
    }
  } finally {
    await ctx.close();
  }
}
function abort() {
  process.exitCode = 1;
}
process.on('SIGTERM', abort);
process.on('SIGINT', abort);
process.once('message', (slots: Slot[]) => {
  collect(slots)
    .catch((error) => {
      console.error(error);
      abort();
    })
    .finally(() => process.disconnect());
});
