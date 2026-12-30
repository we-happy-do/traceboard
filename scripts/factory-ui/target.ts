import { execFileSync, fork, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readlinkSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Producer } from './capture';
import type { Attempt } from './request';

const toolRoot = join(import.meta.dirname, '../..');
function database(url: string | undefined) {
  if (!url || !/^postgres(?:ql)?:\/\/kanban_test(?::[^@/?#\s]*)?@127\.0\.0\.1:55433\/kanban_test$/.test(url))
    throw Error('TEST_DATABASE_URL 必须指向隔离测试库');
  return url;
}

// 直接按对象 ID 读取，避免 archive 属性、替换对象、工作树过滤器和未跟踪文件。
function exportTarget(a: Attempt, copy: string) {
  const git = (args: string[], input?: string) =>
    execFileSync('git', args, {
      cwd: a.targetRoot,
      stdio: 'pipe',
      input,
      maxBuffer: 128 << 20,
      env: {
        NODE_ENV: 'test',
        PATH: process.env.PATH,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_NO_REPLACE_OBJECTS: '1',
      },
    });
  const entries = git(['ls-tree', '-rz', a.request.head_sha])
    .toString()
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const match = /^(100644|100755) blob ([0-9a-f]{40})\t(.+)$/.exec(line);
      if (!match) throw Error('不能导出外链或特殊条目');
      const [, mode, id, name] = match;
      for (const part of name.split('/')) {
        if (
          [
            '',
            '.',
            '..',
            '.git',
            '.next',
            'node_modules',
            '.npmrc',
            '.global-npmrc',
            '.pgpass',
            '.pg_service.conf',
            '.postgresql',
            '.netrc',
            '.ssh',
            '.aws',
            '.gitconfig',
            '.git-credentials',
            '.docker',
            '.config',
            '.config.json',
            '.yarnrc',
            '.yarnrc.yml',
            '.factory',
          ].includes(part) ||
          (/^\.env/i.test(part) && !['.env.example', '.env.sample'].includes(part)) ||
          /^(?:credentials(?:\..+)?|id_rsa|id_ed25519|.*\.(?:pem|key|p12|pfx))$/i.test(part)
        )
          throw Error('目标包含禁止导出的文件');
      }
      return { id, name, mode };
    });
  const bytes = git(['cat-file', '--batch'], entries.map((e) => e.id + '\n').join(''));
  let offset = 0;
  for (const { id, name, mode } of entries) {
    const end = bytes.indexOf(10, offset);
    const header = bytes.toString('ascii', offset, end).split(' ');
    const size = Number(header[2]);
    offset = end + 1;
    if (
      header[0] !== id ||
      header[1] !== 'blob' ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      bytes[offset + size] !== 10
    )
      throw Error('目标对象不完整');
    const file = join(copy, name);
    mkdirSync(dirname(file), { recursive: true });
    let content = bytes.subarray(offset, offset + size);
    // 旧树的测试夹具使用阻塞锁。只适配隔离副本的取锁点，沿用原连接、身份检查和异常清理。
    if (name === 'tests/support/setup-db.ts') {
      const lock = "await lock.query('select pg_advisory_lock(821445);');";
      const source = content.toString();
      if (source.split(lock).length !== 2) throw Error('无法识别目标测试库取锁方式');
      content = Buffer.from(
        source.replace(
          lock,
          `
        while (!process.exitCode) {
          const result = await lock.query('select pg_try_advisory_lock(821445) as acquired');
          if (result.rows[0].acquired) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (process.exitCode) throw Error('已中止采集');
      `,
        ),
      );
    }
    writeFileSync(file, content, { flag: 'wx', mode: mode === '100755' ? 0o700 : 0o600 });
    offset += size + 1;
  }
}

type WorkerRun = (cwd: string, env: NodeJS.ProcessEnv, ...args: Parameters<Producer>) => Promise<void>;
function finished(child: ChildProcess) {
  return new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => (code === 0 ? resolve() : reject(Error('目标进程停止 ' + (signal ?? code)))));
  });
}
// 测试服务使用独立进程组，worker 被强杀时仍保留唯一的副本工作目录。
async function reapServices(cwd: string) {
  const groups = readdirSync('/proc').filter((id) => {
    if (!/^[1-9]\d*$/.test(id)) return false;
    try {
      const path = readlinkSync('/proc/' + id + '/cwd');
      return path === cwd || path === join(cwd, '.next/standalone');
    } catch {
      return false;
    }
  });
  for (const id of groups) {
    try {
      process.kill(-Number(id), 'SIGKILL');
      for (let i = 0; i < 50; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        process.kill(-Number(id), 0);
      }
      throw Error('测试服务进程组未退出');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
    }
  }
}
function runWorker(file: string): WorkerRun {
  return async (cwd, env, slots, emit) => {
    const child = fork(file, [], { cwd, env, execArgv: ['--import', 'tsx'], serialization: 'advanced' });
    const done = finished(child);
    let failure: unknown;
    let timer: NodeJS.Timeout | undefined;
    const stop = () => {
      if (timer) return;
      child.kill();
      timer = setTimeout(() => child.kill('SIGKILL'), 1500);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    child.on('message', (message) => {
      if (failure) return;
      try {
        if (
          !message ||
          typeof message !== 'object' ||
          !('slot' in message) ||
          !('png' in message) ||
          !Buffer.isBuffer(message.png)
        )
          throw Error('无效的采集消息');
        emit(message.slot as Parameters<typeof emit>[0], message.png);
      } catch (error) {
        failure = error;
        stop();
      }
    });
    child.send(slots);
    try {
      await done;
    } finally {
      clearTimeout(timer);
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      if (child.exitCode !== 0) await reapServices(cwd);
      if (failure) throw failure;
    }
  };
}

export function targetProducer(a: Attempt, tool = toolRoot, run?: WorkerRun): Producer {
  return async (slots, emit) => {
    if (!slots.length) return;
    a.assertCurrent();
    const started = Date.now();
    const dir = mkdtempSync('/tmp/traceboard-ui-');
    const copy = join(dir, 'app');
    const home = join(dir, 'home');
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH?.split(':')
        .filter((p) => p.startsWith('/') && !p.endsWith('/node_modules/.bin'))
        .join(':'),
      NODE_ENV: 'production',
      HOME: home,
      PGPASSFILE: '/dev/null',
      PGSERVICEFILE: '/dev/null',
      NPM_CONFIG_CACHE: process.env.npm_config_cache || process.env.NPM_CONFIG_CACHE || join(homedir(), '.npm'),
      NEXT_TELEMETRY_DISABLED: '1',
      NPM_CONFIG_USERCONFIG: '/dev/null',
      NPM_CONFIG_GLOBALCONFIG: join(home, 'global-npmrc'),
    };
    let cancelled = false;
    function cancel() {
      cancelled = true;
    }
    function check() {
      if (cancelled) throw Error('已中止采集');
      a.assertCurrent();
    }
    process.on('SIGTERM', cancel);
    process.on('SIGINT', cancel);
    try {
      mkdirSync(home);
      exportTarget(a, copy);
      const example = database(
        /^TEST_DATABASE_URL=([^\r\n]+)$/m.exec(readFileSync(join(copy, '.env.example'), 'utf8'))?.[1],
      );
      const db = process.env.TEST_DATABASE_URL === undefined ? example : database(process.env.TEST_DATABASE_URL);
      for (const args of [
        ['ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'],
        ['run', 'build'],
      ]) {
        check();
        await finished(spawn('npm', args, { cwd: copy, env, stdio: 'inherit' }));
      }
      check();
      const buildId = readFileSync(join(copy, '.next/BUILD_ID'), 'utf8').trim();
      if (!buildId || !lstatSync(join(copy, '.next/standalone/server.js')).isFile())
        throw Error('缺少 standalone 构建');
      const dest = mkdtempSync(join(copy, 'tests/e2e/factory-worker-'));
      const source = join(tool, 'tests/e2e/factory-ui');
      const version = createHash('sha256');
      for (const dir of [join(tool, 'scripts/factory-ui'), source]) {
        for (const name of readdirSync(dir).sort()) {
          if (!name.endsWith('.ts')) continue;
          const file = join(dir, name);
          if (!lstatSync(file).isFile()) throw Error('工具模块无效');
          version.update(name).update(readFileSync(file));
          if (dir === source) copyFileSync(file, join(dest, name));
        }
      }
      console.info(
        JSON.stringify({
          tool: version.digest('hex'),
          head: a.request.head_sha,
          tree: a.tree,
          buildId,
          buildMs: Date.now() - started,
        }),
      );
      check();
      await (run ?? runWorker(join(dest, 'worker.ts')))(
        copy,
        {
          ...env,
          TEST_WEB_MODE: 'prod',
          TEST_DATABASE_URL: db,
          NODE_ENV: 'test',
          PLAYWRIGHT_BROWSERS_PATH:
            process.env.PLAYWRIGHT_BROWSERS_PATH ||
            join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'ms-playwright'),
        },
        slots,
        emit,
      );
      check();
    } finally {
      process.off('SIGTERM', cancel);
      process.off('SIGINT', cancel);
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
