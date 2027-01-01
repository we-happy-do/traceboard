import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'sandbox-'));
  dirs.push(root);
  mkdirSync(join(root, 'scripts'));
  for (const name of ['verify', 'with-test-lock']) {
    copyFileSync(`scripts/${name}.sh`, join(root, 'scripts', name + '.sh'));
  }
  writeFileSync(join(root, '.env.example'), '');
  return root;
}

function sandbox(...args: string[]) {
  return spawnSync('bash', ['scripts/verify-sandbox.sh', ...args], { encoding: 'utf8' });
}

it('提供帮助并拒绝未知参数和空命令', () => {
  expect(sandbox('--help').stdout).toContain('--export-evidence');
  expect(sandbox('--unknown').status).toBe(2);
  expect(sandbox('--').status).toBe(2);
});

it('预览独立网络、进程、内存库和工作区，默认没有宿主可写挂载', () => {
  const { status, stdout } = sandbox('--dry-run');
  expect(status).toBe(0);
  for (const flag of [
    '--unshare-pid',
    '--unshare-ipc',
    '--unshare-uts',
    '--unshare-net',
    '--die-with-parent',
    '--clearenv',
    '--proc /proc',
    '--dev /dev',
    '--tmpfs /tmp',
    '--tmpfs /dev/shm',
    '--tmpfs /run',
    '--tmp-overlay /workspace',
    '--chdir /workspace',
    '--setenv HOME /tmp/sandbox-home',
    'TEAM_KANBAN_TEST_LOCK_HELD 1',
    'TEAM_KANBAN_SKIP_DOCKER_DB 1',
    '127.0.0.1:55433/kanban_test',
  ])
    expect(stdout).toContain(flag);
  expect(stdout).not.toContain(`--ro-bind ${process.env.HOME} `);
  expect(stdout).not.toContain(' --bind ');
  expect(stdout.trim()).toMatch(/ bash scripts\/verify\.sh$/);
  expect(sandbox('--dry-run', '--skip-build').stdout.trim()).toMatch(/verify\.sh --skip-build$/);
});

it('自定义命令使用同一临时集群中的不同库名，保留专用测试库', () => {
  const { status, stdout } = sandbox('--dry-run', '--', 'npm', 'run', 'test:integration');
  expect(status).toBe(0);
  const test = new URL(stdout.match(/--setenv TEST_DATABASE_URL (\S+)/)![1]);
  const app = new URL(stdout.match(/--setenv DATABASE_URL (\S+)/)![1]);
  expect(test.host).toBe('127.0.0.1:55433');
  expect(test.username).toBe('kanban_test');
  expect(test.pathname).toBe('/kanban_test');
  expect(app.host).toBe(test.host);
  expect(decodeURIComponent(app.pathname)).not.toBe(test.pathname);
});

it('仅导出证据目录并保留自定义命令参数边界', () => {
  const { stdout } = sandbox('--dry-run', '--export-evidence', '--', 'echo', 'a b');
  expect(stdout.match(/ --bind /g)).toHaveLength(1);
  expect(stdout).toContain('/test-results/evidence /workspace/test-results/evidence');
  expect(stdout.trim()).toMatch(/ echo a\\ b$/);
});

it('遮蔽本地私有文件并拒绝通过符号链接扩大导出范围', () => {
  const root = fixture();
  copyFileSync('scripts/verify-sandbox.sh', join(root, 'scripts/verify-sandbox.sh'));
  mkdirSync(join(root, '.factory'));
  writeFileSync(join(root, '.env.local'), '');
  const preview = (args: string[]) =>
    spawnSync('bash', ['scripts/verify-sandbox.sh', '--dry-run', ...args], { cwd: root, encoding: 'utf8' });
  expect(preview([]).stdout).toContain('--tmpfs /workspace/.factory');
  expect(preview([]).stdout).toContain('--ro-bind /dev/null /workspace/.env.local');
  symlinkSync(root, join(root, 'test-results'));
  expect(preview(['--export-evidence']).status).toBe(2);
});

it.each(['0', '1'])('仅在显式跳过时免启 Docker，开关 %s', (skip) => {
  const root = fixture();
  for (const cmd of ['npm', 'docker'])
    writeFileSync(join(root, cmd), '#!/bin/sh\necho "called $0 $*"\n', { mode: 0o755 });
  const result = spawnSync('bash', ['scripts/verify.sh', '--skip-build'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE24_BIN: root,
      PATH: dirname(process.execPath) + ':' + process.env.PATH,
      TEAM_KANBAN_TEST_LOCK_HELD: '1',
      TEAM_KANBAN_SKIP_DOCKER_DB: skip,
    },
  });
  expect(result.status).toBe(0);
  expect(result.stdout.includes('/docker compose')).toBe(skip === '0');
  expect(result.stdout).toContain('/npm run test:e2e');
});

it('只有成功且工作树稳定的完整验证写入对应 Git 树印章', () => {
  const root = fixture();
  copyFileSync('scripts/verify-sandbox.sh', join(root, 'scripts/verify-sandbox.sh'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q');
  const stamp = join(root, '.git/verify-pass-tree');
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'pg_config'), '#!/bin/sh\necho "$PWD/bin"\n', { mode: 0o755 });
  for (const cmd of ['initdb', 'pg_ctl', 'postgres', 'createdb']) symlinkSync('/bin/false', join(bin, cmd));
  writeFileSync(
    join(bin, 'bwrap'),
    '#!/bin/sh\nif [ "$MODE" = drift ]; then touch changed; fi\n[ "$MODE" != fail ]\n',
    { mode: 0o755 },
  );
  const run = (mode: string, ...args: string[]) =>
    spawnSync('bash', ['scripts/verify-sandbox.sh', ...args], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, MODE: mode, PATH: bin + ':' + process.env.PATH },
    });
  expect(run('ok', '--skip-build').status).toBe(0);
  expect(run('ok', '--', 'true').status).toBe(0);
  expect(run('fail').status).toBe(1);
  expect(run('drift').status).toBe(1);
  expect(existsSync(stamp)).toBe(false);
  const result = run('ok');
  expect(result.status, result.stderr).toBe(0);
  expect(git('ls-files')).toBe('');
  git('add', '-A');
  expect(readFileSync(stamp, 'utf8').trim()).toBe(git('write-tree'));
});
