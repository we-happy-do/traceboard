import { spawn, spawnSync } from 'node:child_process';
import {
  cpSync,
  readdirSync,
  symlinkSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import items from '../fixtures/factory-ui-items.json';
import type { Attempt } from '../../scripts/factory-ui/request';

const roots: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const db = 'postgresql://kanban_test:test@127.0.0.1:55433/kanban_test';
const slot = { scene_id: 'one', viewport_id: '1280x800' };
function setup(mode = 'ok') {
  const targetRoot = mkdtempSync(join(tmpdir(), 'old target '));
  roots.push(targetRoot);
  const tool = join(targetRoot, 'tool tree');
  mkdirSync(join(tool, 'scripts/factory-ui'), { recursive: true });
  const commonDir = join(targetRoot, '.git');
  mkdirSync(commonDir);
  mkdirSync(join(tool, 'tests/e2e/factory-ui'), { recursive: true });
  writeFileSync(join(tool, 'tests/e2e/factory-ui/worker.ts'), '');
  const trace = join(targetRoot, 'trace');
  const head_sha = 'a'.repeat(40);
  const a = {
    targetRoot,
    commonDir,
    request: { head_sha },
    tree: 'b'.repeat(40),
    assertCurrent: vi.fn(),
  } as unknown as Attempt;
  const binary = (name: string, body: string) =>
    writeFileSync(join(targetRoot, name), '#!/bin/bash\nset -eu\n' + body, { mode: 0o755 });
  binary(
    'git',
    `echo "$PWD $*" >> "${trace}"
 case "$1" in
 ls-tree) printf '100644 blob %s\\t.env.example\\0' '${a.tree}' ;;
 cat-file)
   IFS= read -r object
   [[ "$2" == --batch && "$object" == '${a.tree}' ]]
   printf '%s blob %s\\n%s\\n' '${a.tree}' '${('TEST_DATABASE_URL=' + db).length}' 'TEST_DATABASE_URL=${db}' ;;
 rev-parse) if [[ "$*" == *HEAD* ]]; then printf '%s\\n' "${targetRoot}" "${commonDir}" "${head_sha}" "${a.tree}";else echo "${commonDir}";fi;;
 esac`,
  );
  binary(
    'npm',
    `echo "$PWD|$*|" >> "${trace}"
 if [[ "$1" == run ]];then
 ${mode === 'build' ? 'exit 2' : mode === 'signal' ? 'kill -TERM $$' : ':'}
 mkdir -p .next/standalone tests/e2e
 mkdir -p node_modules/tsx
 echo "{}" > node_modules/tsx/package.json
 touch node_modules/tsx/index.js
 echo sentinel > .next/BUILD_ID
 ${mode === 'missing' ? ':' : 'touch .next/standalone/server.js'}
 fi`,
  );
  vi.stubEnv('PATH', targetRoot + ':' + process.env.PATH);
  vi.stubEnv('TEST_DATABASE_URL', undefined);
  vi.stubEnv('FACTORY_UI_REQUEST', 'outside');
  vi.stubEnv('DATABASE_URL', 'outside');
  return { tool, a, trace, binary };
}
it('缺少 flock 时禁止以伪造已持锁状态启动', () => {
  const result = spawnSync('/bin/bash', ['scripts/factory-ui.sh'], {
    encoding: 'utf8',
    env: { NODE_ENV: 'test', PATH: '/missing', TEAM_KANBAN_TEST_LOCK_HELD: '1' },
  });
  expect(result.stderr).toContain('flock');
  expect(result.status).not.toBe(0);
});
it('固定目标公共锁，忽略伪造锁路径和已持锁标志', () => {
  const { a, tool, binary } = setup();
  mkdirSync(join(tool, 'node_modules/.bin'), { recursive: true });
  binary('tool tree/node_modules/.bin/tsx', 'echo fingerprint');
  for (const name of ['factory-ui.sh', 'with-test-lock.sh'])
    writeFileSync(join(tool, 'scripts', name), readFileSync(resolve('scripts', name)));
  binary('flock', 'echo "$TEAM_KANBAN_TEST_LOCK_FILE" >&2;exit 2');
  const result = spawnSync('bash', [join(tool, 'scripts/factory-ui.sh')], {
    cwd: a.targetRoot,
    encoding: 'utf8',
    env: { ...process.env, TEAM_KANBAN_TEST_LOCK_HELD: '1', TEAM_KANBAN_TEST_LOCK_FILE: 'bogus' },
  });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain(join(a.commonDir, 'test-runtime.lock'));
});
it('从没有入口的旧树导出目标提交，同一副本构建和运行，环境隔离且退出清理', async () => {
  const { tool, a, trace } = setup();
  const { targetProducer } = await import('../../scripts/factory-ui/target');
  vi.stubEnv('HOME', join(a.targetRoot, 'fake-home'));
  vi.stubEnv('PLAYWRIGHT_BROWSERS_PATH', undefined);
  vi.stubEnv('XDG_CACHE_HOME', join(a.targetRoot, 'cache'));
  vi.stubEnv('npm_config_cache', join(a.targetRoot, 'npm-cache'));
  let copy = '';
  const produce = targetProducer(a, tool, async (cwd, env, targets) => {
    copy = cwd;
    expect(env.HOME).not.toBe(process.env.HOME);
    expect(env).toMatchObject({
      PGPASSFILE: '/dev/null',
      PGSERVICEFILE: '/dev/null',
      NPM_CONFIG_USERCONFIG: '/dev/null',
      NPM_CONFIG_GLOBALCONFIG: join(env.HOME!, 'global-npmrc'),
      NPM_CONFIG_CACHE: join(a.targetRoot, 'npm-cache'),
      PLAYWRIGHT_BROWSERS_PATH: join(a.targetRoot, 'cache/ms-playwright'),
    });
    expect(targets).toEqual([slot]);
    expect(env).toMatchObject({ TEST_WEB_MODE: 'prod', TEST_DATABASE_URL: db });
    expect(env).not.toHaveProperty('DATABASE_URL');
    expect(env).not.toHaveProperty('FACTORY_UI_REQUEST');
  });
  await produce([slot], vi.fn());
  expect(copy).toBeTruthy();
  expect(copy).not.toBe(a.targetRoot);
  expect(copy).not.toBe(tool);
  expect(existsSync(copy)).toBe(false);
  const log = readFileSync(trace, 'utf8');
  expect(log).toContain(a.targetRoot + ' ls-tree -rz ' + a.request.head_sha);
  expect(log).toContain(copy + '|ci --include=dev --ignore-scripts --no-audit --no-fund --prefer-offline|');
  expect(log).toContain(copy + '|run build|');
  expect(existsSync(join(a.targetRoot, '.next'))).toBe(false);
});
it.each(['build', 'signal', 'missing'])('%s 失败停止并清理，不回退开发模式', async (mode) => {
  const { tool, a, trace } = setup(mode);
  const { targetProducer } = await import('../../scripts/factory-ui/target');
  const run = vi.fn();
  await expect(targetProducer(a, tool, run)([slot], vi.fn())).rejects.toThrow();
  const log = readFileSync(trace, 'utf8');
  const copy = log
    .split('\n')
    .find((l) => l.includes('|run build|'))!
    .split('|')[0];
  expect(existsSync(copy)).toBe(false);
  expect(run).not.toHaveBeenCalled();
  expect(log).not.toContain('run dev');
});
it.each([
  db.replace('127.0.0.1', 'localhost'),
  db.replace('55433', '5432'),
  db + 'x',
  db.replace('kanban_test:', 'admin:'),
  db + '?ssl=1',
  db + '#x',
  '',
])('拒绝越界测试地址 %s', async (url) => {
  const { a, tool } = setup();
  vi.stubEnv('TEST_DATABASE_URL', url);
  const { targetProducer } = await import('../../scripts/factory-ui/target');
  await expect(targetProducer(a, tool, vi.fn())([slot], vi.fn())).rejects.toThrow('TEST_DATABASE_URL');
});

it.each([
  '.pgpass',
  '.global-npmrc',
  '.pg_service.conf',
  '.envrc',
  'nested/.env.local',
  'dir/.config.json',
  '.npmrc',
  '.next/cache',
  'node_modules/old',
  'link',
])('读取对象内容前拒绝 %s', async (name) => {
  const { tool, a, binary, trace } = setup();
  binary(
    'git',
    `echo "$*" >> "${trace}"
 printf '${name === 'link' ? '120000' : '100644'} blob %s\\t%s\\0' '${a.tree}' '${name}'`,
  );
  const { targetProducer } = await import('../../scripts/factory-ui/target');
  await expect(targetProducer(a, tool, vi.fn())([slot], vi.fn())).rejects.toThrow(/禁止导出|外链/);
  expect(readFileSync(trace, 'utf8')).not.toContain('cat-file');
});
it('副本 worker 仅收到槽位，返回 Buffer 后异常退出仍中止并清理', async () => {
  const { tool, a, trace } = setup();
  writeFileSync(
    join(tool, 'tests/e2e/factory-ui/worker.ts'),
    `
 import 'tsx'
 process.once('message',slots=>{
 process.send({slot:slots[0],png:Buffer.from(JSON.stringify(slots))})
 process.exitCode=3
 })
 `,
  );
  const { targetProducer } = await import('../../scripts/factory-ui/target');
  const emit = vi.fn();
  await expect(targetProducer(a, tool)([slot], emit)).rejects.toThrow('目标进程停止 3');
  expect(emit).toHaveBeenCalledWith(slot, Buffer.from(JSON.stringify([slot])));
  const copy = readFileSync(trace, 'utf8')
    .split('\n')
    .find((l) => l.includes('|run build|'))!
    .split('|')[0];
  expect(existsSync(copy)).toBe(false);
});

it.each(['TERM', 'KILL', '卡死'])('入口 %s 后关闭独立进程组服务并清理副本与公共锁', async (mode) => {
  const { a, tool } = setup();
  const {
    targetRoot,
    commonDir,
    request: { head_sha },
  } = a;
  for (const name of [
    'scripts/factory-ui.sh',
    'scripts/with-test-lock.sh',
    'scripts/factory-ui',
    'tests/e2e/evidence-routes.ts',
    'tests/e2e/factory-ui/worker.ts',
    'package.json',
    'tsconfig.json',
  ]) {
    cpSync(name, join(tool, name), { recursive: true });
  }
  symlinkSync(resolve('node_modules'), join(tool, 'node_modules'), 'dir');
  const dir = join(targetRoot, '.factory/runs/r/ui', head_sha, '0/a0');
  const output_dir = join(dir, 'out');
  mkdirSync(output_dir, { recursive: true });
  const request = join(dir, 'request.json');
  const { source, expected } = items[0];
  writeFileSync(
    request,
    JSON.stringify({
      schema_version: 1,
      run_id: 'r',
      cycle: 0,
      attempt: 0,
      head_sha,
      base_sha: 'c'.repeat(40),
      output_dir,
      criteria: ['布局'],
      changed_files: [],
      design_context: [{ source, expected }],
      scope: { items: [items[0]], non_visual: [] },
      gaps: [],
      prior_plan_sha256: null,
    }),
  );
  const ready = join(targetRoot, 'ready');
  const npm = join(targetRoot, 'npm');
  writeFileSync(
    npm,
    readFileSync(npm, 'utf8') +
      `
 if [[ "$1" != run ]]; then exit 0; fi
 mkdir -p tests/support node_modules/@playwright/test
 ln -s "${resolve('node_modules/tsx/dist')}" node_modules/tsx/dist
 cp "${resolve('node_modules/tsx/package.json')}" node_modules/tsx/package.json
 echo 'export function testDatabaseUrl(){return process.env.TEST_DATABASE_URL}' > tests/support/setup-db.ts
 cat > tests/support/e2e-harness.ts <<'MOCK'
 import {spawn} from 'node:child_process'
 import {once} from 'node:events'
 import {writeFileSync} from 'node:fs'
 export async function createE2eContext(){
 const server=spawn('sleep',['12'],{detached:true,stdio:'ignore',cwd:'.next/standalone'})
 const stopped=once(server,'exit')
 process.once('SIGTERM',()=>writeFileSync(${JSON.stringify(ready + '.term')},'TERM'))
 writeFileSync(${JSON.stringify(ready)},JSON.stringify([server.pid,process.pid,process.cwd()]))
 console.log("service-ready")
 return {close:async()=>{server.kill();const [,signal]=await stopped;writeFileSync(${JSON.stringify(ready + '.closed')},String(signal))}}
 }
MOCK
 echo 'exports.chromium={launch:async()=>{await new Promise(r=>setTimeout(r,${mode === '卡死' ? 10000 : 400}));return {close:async()=>{}}}}' > node_modules/@playwright/test/index.js
 `,
  );
  writeFileSync(
    join(tool, 'tests/e2e/factory-ui/scenes.ts'),
    'export async function runSlot(){throw Error("不应进入场景")}',
  );
  const entry = spawn('bash', [join(tool, 'scripts/factory-ui.sh')], {
    cwd: targetRoot,
    env: { ...process.env, FACTORY_UI_REQUEST: request },
  });
  let logs = '';
  entry.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  const done = new Promise((resolve) => entry.once('close', resolve));
  try {
    for await (const chunk of entry.stdout) {
      if (String(chunk).includes('service-ready')) break;
    }
    expect(existsSync(ready), logs).toBe(true);
    const [server, worker, copy] = JSON.parse(readFileSync(ready, 'utf8'));
    if (mode === 'KILL') process.kill(worker, 'SIGKILL');
    else entry.kill('SIGTERM');
    expect(await done).not.toBe(0);
    if (mode === 'TERM') expect(existsSync(ready + '.term')).toBe(true);
    if (mode === 'TERM') expect(readFileSync(ready + '.closed', 'utf8')).toBe('SIGTERM');
    for (const pid of [worker, server]) expect(() => process.kill(pid, 0)).toThrow();
    expect(existsSync(copy)).toBe(false);
    expect(existsSync(join(commonDir, 'test-runtime.lock.holder'))).toBe(false);
    expect(existsSync(join(output_dir, 'capture.json'))).toBe(false);
  } finally {
    if (entry.exitCode === null) entry.kill('SIGTERM');
    await done;
  }
});

it.each([false, true])('取消数据库等待后不重建 schema（取锁结果 %s）', async (acquired) => {
  const { a, tool, binary } = setup();
  const setupDb = readFileSync('tests/support/setup-db.ts', 'utf8');
  const data = Buffer.from('TEST_DATABASE_URL=' + db);
  const blob = Buffer.from(setupDb);
  binary(
    'git',
    `if [[ "$1" == ls-tree ]]; then printf '100644 blob %s\\t.env.example\\000100644 blob %s\\ttests/support/setup-db.ts\\0' '${a.tree}' '${a.tree}';else
 printf '%s blob %s\\n' '${a.tree}' '${data.length}'
 echo '${data.toString('base64')}'|base64 -d
 printf '\\n%s blob %s\\n' '${a.tree}' '${blob.length}'
 echo '${blob.toString('base64')}'|base64 -d
 echo
 fi`,
  );
  const { targetProducer } = await import('../../scripts/factory-ui/target');
  await targetProducer(a, tool, async (cwd) => {
    const source = readFileSync(join(cwd, 'tests/support/setup-db.ts'), 'utf8');
    const queries: string[] = [];
    const state = { env: {}, exitCode: 0 };
    class Client {
      async connect() {}
      async query(sql: string) {
        queries.push(sql);
        if (sql.includes('current_database')) return { rows: [{ db: 'kanban_test', role: 'kanban_test' }] };
        state.exitCode = 1;
        return { rows: [{ acquired }] };
      }
      async end() {
        queries.push('end');
      }
    }
    const { stripTypeScriptTypes } = await import('node:module');
    const fn = new Function(
      'Client',
      'process',
      'testDatabaseUrl',
      stripTypeScriptTypes(
        source.slice(source.indexOf('export async function withTestDatabase')).replace('export ', ''),
      ) + ';return withTestDatabase',
    );
    await expect(fn(Client, state, () => db)()).rejects.toThrow();
    expect(queries.some((q) => q.includes('drop schema'))).toBe(false);
    expect(queries.at(-1)).toBe('end');
  })([slot], vi.fn());
});

it('中止整场演练会等待子进程退出并清理临时克隆', async () => {
  const { a, binary } = setup();
  const root = a.targetRoot;
  const out = join(root, 'results');
  mkdirSync(out);
  writeFileSync(join(a.commonDir, 'test-runtime.lock'), '');
  binary('flock', 'exit 1');
  binary(
    'git',
    `case "$1" in
 rev-parse) if [[ "$*" == *common-dir* ]]; then echo "${a.commonDir}";elif [[ "$PWD" == *"/target" ]];then echo '${a.request.head_sha}';else echo '${a.tree}';fi;;
 clone) mkdir "$6";;
 worktree) mkdir "$4"; echo '{"scripts":{}}' > "$4/package.json";;
 esac`,
  );
  binary(
    'npm',
    `trap 'touch "${root}/stopped"; exit 1' TERM
 touch "${root}/ready"
 for ((i=0;i<60;i++)); do sleep 0.05;done
 exit 1`,
  );
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'tests/e2e/factory-ui-rehearsal.ts', '--target-sha', a.request.head_sha, '--out', out],
    { env: { ...process.env, TMPDIR: root, TEAM_KANBAN_TEST_LOCK_HELD: '1' } },
  );
  const done = new Promise((resolve) => child.once('close', resolve));
  for (let i = 0; i < 100 && !existsSync(join(root, 'ready')) && child.exitCode === null; i++)
    await new Promise((resolve) => setTimeout(resolve, 20));
  child.kill('SIGTERM');
  expect(await done).not.toBe(0);
  expect(existsSync(join(root, 'ready'))).toBe(true);
  expect(existsSync(join(root, 'stopped'))).toBe(true);
  expect(readdirSync(root).filter((name) => name.startsWith('traceboard-rehearsal-'))).toEqual([]);
});
