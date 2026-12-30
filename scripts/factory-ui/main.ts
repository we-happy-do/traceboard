import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { openAttempt } from './request';
import { runCapture } from './capture';
import { targetProducer } from './target';

async function main() {
  const a = openAttempt(process.cwd(), process.env.FACTORY_UI_REQUEST ?? '');
  try {
    if (process.env.TEAM_KANBAN_TEST_LOCK_FILE !== join(a.commonDir, 'test-runtime.lock'))
      throw Error('目标公共锁变化');
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([a.key, a.targetRoot, a.commonDir, a.tree, a.request.head_sha]))
      .digest('hex');
    if (process.argv[2] === '--inspect-attempt') {
      console.log(fingerprint);
      return;
    }
    if (process.env.TEAM_KANBAN_TEST_LOCK_HELD !== '1' || process.argv[2] !== fingerprint)
      throw Error('等待锁期间目标或请求变化');
    await runCapture(a, targetProducer(a));
  } finally {
    a.close();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : '采集失败');
  process.exitCode = 1;
});
