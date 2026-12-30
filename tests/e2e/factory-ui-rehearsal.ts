// 仅由已持有原仓公共锁的显式演练命令启动，不进入 Playwright 自动发现。
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  constants,
  closeSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs, stripVTControlCharacters } from 'node:util';
import sharp from 'sharp';
import { z } from 'zod';
import items from '../fixtures/factory-ui-items.json';
import type { RequestV1 } from '../../scripts/factory-ui/request';

type Shot = { path: string; sha: string };
export function mergeShots<T extends Shot>(prior: T[], targets: string[], fresh: T[]) {
  assert.deepEqual(
    fresh.map((s) => s.path),
    targets,
  );
  const merged = [...prior.filter((s) => !targets.includes(s.path)), ...fresh];
  assert.equal(new Set(merged.map((s) => s.path)).size, merged.length);
  assert.equal(new Set(merged.map((s) => s.sha)).size, merged.length);
  return merged;
}

type Plan = NonNullable<RequestV1['prior_plan']>;
const hash = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
function digest(body: Plan) {
  return hash(
    JSON.stringify(body, (_, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : value,
    ),
  );
}
const screens = ['1280x800', '1920x1080'];
const select = (ids: string[]) =>
  ids.map((id) => {
    const item = items.find((i) => i.id === id);
    assert(item);
    return item;
  });
const snapshot = (dir: string) =>
  Object.fromEntries(readdirSync(dir).map((name) => [name, hash(readFileSync(join(dir, name)))]));
const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

async function inspect(r: RequestV1) {
  const { schema_version, run_id, head_sha, cycle, attempt, output_dir: dir } = r;
  const envelope = { schema_version, run_id, head_sha, cycle, attempt };
  const plan = json(join(dir, 'plan.json'));
  const body: Plan = { scenes: plan.scenes, uncovered: [] };
  assert.deepEqual(plan, { ...envelope, ...body });
  const ids = r.scope.items.map((i) => i.id);
  const paired = ids.includes('applied') && ids.includes('hidden');
  const expected = ids
    .filter((id) => !paired || id !== 'hidden')
    .map((id) => (paired && id === 'applied' ? 'applied-hidden' : id));
  assert.deepEqual(
    body.scenes.map((s) => s.id),
    expected,
  );
  if (r.prior_plan) assert.deepEqual(body.scenes.slice(0, r.prior_plan.scenes.length), r.prior_plan.scenes);
  const targets = [];
  for (const [order, scene] of body.scenes.entries()) {
    assert.equal(scene.order, order);
    assert(scene.title && scene.region && scene.state);
    const group = scene.id === 'applied-hidden' ? ['applied', 'hidden'] : [scene.id];
    assert.deepEqual(scene.item_ids, group);
    assert.equal(
      scene.expected,
      select(group)
        .map((i) => i.expected)
        .join(''),
    );
    const sizes = scene.id === 'desktop-small' ? [screens[0]] : scene.id === 'desktop-large' ? [screens[1]] : screens;
    assert.deepEqual(
      scene.viewports,
      sizes.map((id) => {
        const [width, height] = id.split('x').map(Number);
        return { id, width, height };
      }),
    );
    for (const viewport_id of sizes) {
      const scene_id = scene.id;
      if (
        order < (r.prior_plan?.scenes.length ?? 0) &&
        !r.gaps.some((g) => g.scene_id === scene_id && g.viewport_id === viewport_id)
      )
        continue;
      targets.push({ scene_id, viewport_id, path: scene_id + '-' + viewport_id + '.png', source: 'fresh' });
    }
  }
  const plan_sha256 = digest(body);
  assert.deepEqual(json(join(dir, 'capture.json')), { ...envelope, plan_sha256, files: targets, gaps: [] });
  assert.deepEqual(readdirSync(dir).sort(), ['plan.json', 'capture.json', ...targets.map((t) => t.path)].sort());
  const shots = [];
  for (const target of targets) {
    const file = join(dir, target.path);
    assert(lstatSync(file).isFile());
    const bytes = readFileSync(file);
    const image = sharp(bytes, { failOn: 'warning' });
    assert.equal((await image.metadata()).format, 'png');
    const { info } = await image.raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width + 'x' + info.height, target.viewport_id);
    shots.push({
      ...target,
      sha: hash(bytes),
      expected: body.scenes.find((s) => s.id === target.scene_id)!.expected,
      review: '场景断言与解码通过，待逐图人工核对',
    });
  }
  assert.equal(new Set(shots.map((s) => s.sha)).size, shots.length);
  return { body, plan_sha256, shots };
}

function checkTree(entries: string) {
  for (const line of entries.split('\0').filter(Boolean)) {
    assert.match(line, /^100(?:644|755) blob [a-f0-9]{40}\t[^\n\t]+$/);
    for (const part of line.split('\t')[1].split('/')) {
      if (['.env.example', '.env.sample'].includes(part)) continue;
      assert.doesNotMatch(
        part,
        /^(?:\.env.*|\.git.*credentials|\.gitconfig|\.git|\.factory|\.next.*|node_modules|\.npmrc|\.global-npmrc|\.pg.*|\.postgresql|\.netrc|\.ssh|\.aws|\.docker|\.config(?:\.json)?|\.yarnrc.*|credentials(?:\..*)?|id_rsa|id_ed25519|.*\.(?:key|pem|pfx|p12))$/i,
      );
    }
  }
}
const bundle = [
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'scripts/factory-ui.sh',
  'scripts/with-test-lock.sh',
  'tests/e2e/evidence-routes.ts',
  ...['main', 'target', 'request', 'files', 'plan', 'catalog', 'capture'].map((s) => 'scripts/factory-ui/' + s + '.ts'),
  ...['worker', 'scenes', 'layout', 'refresh', 'preferences', 'interactions', 'navigation'].map(
    (s) => 'tests/e2e/factory-ui/' + s + '.ts',
  ),
];

async function rehearse() {
  const { values } = parseArgs({ options: { 'target-sha': { type: 'string' }, out: { type: 'string' } } });
  const head = values['target-sha'] ?? '';
  assert(head && /^[a-f0-9]{40}$/.test(head) && values.out);
  const base = resolve(values.out);
  assert.equal(realpathSync(base), base);
  assert.deepEqual(readdirSync(base), []);
  const out = mkdtempSync(join(base, 'proof-'));
  assert.equal(process.env.TEAM_KANBAN_TEST_LOCK_HELD, '1');
  const root = process.cwd();
  const temp = mkdtempSync(join(tmpdir(), 'traceboard-rehearsal-'));
  const repo = join(temp, 'main'),
    target = join(temp, 'target'),
    tool = join(temp, 'tool'),
    legacy = join(temp, 'legacy');
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    PATH: process.env.PATH?.split(':')
      .filter((p) => p.startsWith('/') && !p.endsWith('/node_modules/.bin'))
      .join(':'),
    HOME: temp,
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'core.hooksPath',
    GIT_CONFIG_VALUE_0: '/dev/null',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_NO_REPLACE_OBJECTS: '1',
    PGPASSFILE: '/dev/null',
    PGSERVICEFILE: '/dev/null',
    NEXT_TELEMETRY_DISABLED: '1',
    NPM_CONFIG_CACHE: process.env.NPM_CONFIG_CACHE || join(homedir(), '.npm'),
    NPM_CONFIG_USERCONFIG: '/dev/null',
    NPM_CONFIG_GLOBALCONFIG: join(temp, 'global-npmrc'),
    PLAYWRIGHT_BROWSERS_PATH:
      process.env.PLAYWRIGHT_BROWSERS_PATH ||
      join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'ms-playwright'),
  };
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort();
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe', maxBuffer: 32 << 20 }).replace(/\n$/, '');
  let record = 0;
  let step = '校验原仓锁和目标 Git 对象';
  const manual = join(legacy, 'test-results/evidence');
  const report = (data: unknown) => {
    record++;
    writeFileSync(join(out, 'report-' + record + '.json'), JSON.stringify(data, null, 2), { flag: 'wx' });
  };
  try {
    const common = git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    const lock = join(common, 'test-runtime.lock');
    assert(existsSync(lock) && spawnSync('flock', ['-n', lock, 'true'], { env }).status === 1, '未持有原仓公共锁');
    const revision = git(root, 'rev-parse', 'HEAD');
    assert.notEqual(revision, head);
    checkTree(git(root, 'ls-tree', '-rz', head));
    const base_sha = git(root, 'merge-base', 'origin/main', head);
    const changed_files = git(root, 'diff', '--name-only', '--no-renames', '-z', base_sha, head)
      .split('\0')
      .filter(Boolean)
      .sort();
    step = '创建隔离克隆和目标工作树';
    git(root, 'clone', '--no-checkout', '--no-hardlinks', '--local', root, repo);
    git(repo, 'worktree', 'add', '--detach', target, head);
    const stamp = git(target, 'rev-parse', '--path-format=absolute', '--git-path', 'verify-pass-tree');
    const state = () => ({
      head: git(target, 'rev-parse', 'HEAD'),
      tree: git(target, 'rev-parse', 'HEAD^{tree}'),
      status: git(target, 'status', '--porcelain'),
      stamp: existsSync(stamp) ? hash(readFileSync(stamp)) : null,
    });
    const original = state();
    assert.equal(original.head, head);
    assert.equal(original.status, '');
    assert(
      !existsSync(join(target, 'scripts/factory-ui.sh')) &&
        !json(join(target, 'package.json')).scripts['evidence:factory'],
    );
    mkdirSync(join(target, '.next'));
    writeFileSync(join(target, '.next/BUILD_ID'), 'ignored-stale-build');
    step = '展开可携工具';
    const version = createHash('sha256');
    for (const file of bundle) {
      assert(lstatSync(file).isFile() && realpathSync(file) === join(root, file));
      mkdirSync(dirname(join(tool, file)), { recursive: true });
      copyFileSync(file, join(tool, file));
      version.update(file).update(readFileSync(file));
    }
    report({
      toolHead: revision,
      toolBundle: version.digest('hex'),
      original,
      base_sha,
      changed_files,
      mode: '计划使用真实浏览器，模拟请求、补拍与异常。逐帧、水合、导航、存储和 CSV 由旧版 E2E 另验。仅以各步骤结果为准，人工审核未执行。',
    });
    const ci = ['ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'];
    async function npm(cwd: string, args: string[], extra: Partial<NodeJS.ProcessEnv> = {}) {
      step = (cwd === tool ? '工具' : '独立旧版') + ' npm ' + args.join(' ');
      const start = Date.now();
      signal.throwIfAborted();
      const child = spawn('npm', args, { cwd, env: { ...env, ...extra }, detached: true });
      const stop = () => {
        if (child.pid)
          try {
            process.kill(-child.pid, 'SIGTERM');
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
          }
      };
      signal.addEventListener('abort', stop);
      let output = '';
      const collect = (data: string) => {
        if (output.length <= 32 << 20) output += data;
        if (output.length > 32 << 20) stop();
      };
      child.stdout.setEncoding('utf8').on('data', collect);
      child.stderr.setEncoding('utf8').on('data', collect);
      const [status, exitSignal] = await once(child, 'close').finally(() => signal.removeEventListener('abort', stop));
      signal.throwIfAborted();
      assert(output.length <= 32 << 20);
      const log = diagnostics(output);
      const logFile = args[1] === 'test:e2e' ? 'table-layout.log.json' : undefined;
      if (logFile) writeFileSync(join(out, logFile), JSON.stringify(log, null, 2), { flag: 'wx' });
      report({
        step,
        command: ['npm', ...args],
        code: status,
        signal: exitSignal,
        ms: Date.now() - start,
        logFile,
        log,
      });
      assert.equal(status, 0);
    }
    await npm(tool, ci);
    const run_id = randomUUID();
    let cycle = 0;
    function request(scopeItems: typeof items, previous?: Plan, gap = false): RequestV1 {
      if (!previous) cycle++;
      const attempt = previous ? 1 : 0;
      const output_dir = join(repo, '.factory/runs', run_id, 'ui', head, String(cycle), 'a' + attempt, 'out');
      mkdirSync(output_dir, { recursive: true });
      const additions = previous ? scopeItems.slice(previous.scenes.flatMap((s) => s.item_ids).length) : [];
      const criteria = ['列布局应用与恢复', '列宽与挂起', '偏好隔离与回退', '桌面视口'].slice(
        0,
        Math.max(...scopeItems.map((i) => Number(i.source.match(/^ac:(\d+)$/)?.[1] ?? 0))),
      );
      const non_visual = criteria
        .map((_, i) => 'ac:' + (i + 1))
        .filter((source) => !scopeItems.some((i) => i.source === source))
        .map((source) => ({ source, reason: '本轮仅核对桌面尺寸，其他行为由独立布局测试核验。' }));
      return {
        schema_version: 1,
        run_id,
        head_sha: head,
        cycle,
        attempt,
        base_sha,
        changed_files,
        output_dir,
        criteria,
        scope: { items: scopeItems, non_visual },
        design_context: scopeItems.map(({ source, expected }) => ({ source, expected })),
        gaps: gap ? [{ scene_id: 'pending', viewport_id: '1280x800', reason: '模拟单槽复审' }] : [],
        prior_plan_sha256: previous ? digest(previous) : null,
        ...(previous ? { prior_plan: previous, additions } : {}),
      };
    }
    async function execute(r: RequestV1, mode: 'capture' | 'wait' | 'interrupt' | 'unknown' | 'invalid') {
      signal.throwIfAborted();
      step = '定向采集 ' + mode + ' cycle-' + r.cycle + '-a' + r.attempt;
      const file = join(dirname(r.output_dir), 'request.json');
      writeFileSync(file, JSON.stringify(r), { flag: 'wx' });
      const start = Date.now();
      const fd = mode === 'wait' ? openSync(join(repo, '.git/test-runtime.lock'), 'a') : undefined;
      if (fd !== undefined) execFileSync('flock', ['-n', '3'], { stdio: ['ignore', 'ignore', 'ignore', fd] });
      const child = spawn('bash', [join(tool, 'scripts/factory-ui.sh')], {
        cwd: target,
        env: { ...env, FACTORY_UI_REQUEST: file },
      });
      const stop = () => child.kill('SIGTERM');
      signal.addEventListener('abort', stop);
      let stdout = '',
        stderr = '',
        changed = false,
        interrupted = false;
      child.stdout.setEncoding('utf8').on('data', (s) => {
        stdout += s;
      });
      child.stderr.setEncoding('utf8').on('data', (s) => {
        stderr += s;
        if (fd !== undefined && !changed && stderr.includes('正在等待')) {
          writeFileSync(file, JSON.stringify({ ...r, criteria: r.criteria.map((c) => c + '变更') }));
          changed = true;
          closeSync(fd);
        }
      });
      const poll =
        mode === 'interrupt'
          ? setInterval(() => {
              if (!interrupted && existsSync(join(r.output_dir, 'plan.json'))) interrupted = child.kill('SIGTERM');
            }, 20)
          : undefined;
      const [code, childSignal] = await once(child, 'close').finally(() => {
        signal.removeEventListener('abort', stop);
        clearInterval(poll);
        if (fd !== undefined && !changed) closeSync(fd);
      });
      signal.throwIfAborted();
      const evidence = 'cycle-' + r.cycle + '-a' + r.attempt;
      mkdirSync(join(out, evidence));
      for (const name of readdirSync(r.output_dir)) {
        assert(lstatSync(join(r.output_dir, name)).isFile());
        copyFileSync(join(r.output_dir, name), join(out, evidence, name), constants.COPYFILE_EXCL);
      }
      const phase = stdout.includes('{"tool":')
        ? '浏览器场景'
        : stdout.includes('next build')
          ? '目标构建'
          : '请求、锁或目标准备';
      const planned = join(r.output_dir, 'plan.json');
      const pending = existsSync(planned)
        ? (json(planned) as Plan).scenes
            .flatMap((scene) =>
              scene.viewports
                .filter(
                  (v) =>
                    scene.order >= (r.prior_plan?.scenes.length ?? 0) ||
                    r.gaps.some((g) => g.scene_id === scene.id && g.viewport_id === v.id),
                )
                .map((v) => scene.id + '-' + v.id + '.png'),
            )
            .find((name) => !existsSync(join(r.output_dir, name)))
        : undefined;
      report({
        step,
        phase,
        firstMissingSlot: pending,
        command: 'bash <tool>/scripts/factory-ui.sh',
        mode,
        code,
        signal: childSignal,
        ms: Date.now() - start,
        evidence,
        criteria: r.criteria,
        design_context: r.design_context,
        gaps: r.gaps,
        scope: r.scope,
        refresh: refreshSummary(stdout),
        diagnostics: diagnostics(stdout + '\n' + stderr),
      });
      assert.deepEqual(state(), original);
      assert.equal(readFileSync(join(target, '.next/BUILD_ID'), 'utf8'), 'ignored-stale-build');
      if (mode !== 'capture') {
        assert.notEqual(code, 0);
        assert(!existsSync(join(r.output_dir, 'capture.json')));
        if (mode === 'unknown') {
          assert.deepEqual(readdirSync(r.output_dir), ['plan.json']);
          assert.deepEqual(json(join(r.output_dir, 'plan.json')).uncovered, ['unknown']);
        } else if (mode === 'interrupt') assert(interrupted);
        else {
          assert.deepEqual(readdirSync(r.output_dir), []);
          if (mode === 'wait') assert(changed && stderr.includes('等待锁期间'));
          else assert.match(stderr, /请求身份/);
        }
        return;
      }
      assert.equal(code, 0);
      const build = JSON.parse(stdout.split('\n').find((s) => s.startsWith('{"tool":')) ?? 'null');
      assert(
        build &&
          build.head === head &&
          build.tree === original.tree &&
          build.buildId &&
          build.buildId !== 'ignored-stale-build',
      );
      report({ evidence, build });
    }
    async function capture(r: RequestV1, count: number) {
      await execute(r, 'capture');
      step = '校验计划、清单和图片 cycle-' + r.cycle + '-a' + r.attempt;
      const result = await inspect(r);
      assert.equal(result.shots.length, count);
      report({ cycle: r.cycle, attempt: r.attempt, ...result });
      return result;
    }
    const wide = select(['desktop-large']);
    await execute({ ...request(wide), head_sha: revision }, 'invalid');
    await execute(request([{ ...wide[0], id: 'unknown' }]), 'unknown');
    await execute(request(wide), 'wait');
    await execute(request(wide), 'interrupt');
    await capture(request(wide), 1);
    assert.equal(items.length, 41);
    await capture(request(items), 78);
    const subset = select(['columns', 'discard', 'pending']);
    const junk = join(target, 'test-results/evidence/screenshots');
    mkdirSync(junk, { recursive: true });
    for (const [gap, add] of [
      [true, true],
      [true, false],
      [false, true],
    ]) {
      const first = request(subset);
      const prior = await capture(first, 6);
      const before = snapshot(first.output_dir);
      if (!readdirSync(junk).length) {
        for (let i = 0; i < 40; i++)
          copyFileSync(
            join(first.output_dir, prior.shots[0].path),
            join(junk, 'noise-' + i + '.png'),
            constants.COPYFILE_EXCL,
          );
      }
      const noise = snapshot(junk);
      const next = request(add ? [...subset, ...select(['delayed'])] : subset, prior.body, gap);
      const targets = [
        ...(gap ? ['pending-1280x800.png'] : []),
        ...(add ? screens.map((s) => 'delayed-' + s + '.png') : []),
      ];
      const fresh = await capture(next, targets.length);
      assert.deepEqual(snapshot(first.output_dir), before);
      assert.deepEqual(snapshot(junk), noise);
      assert.equal(prior.plan_sha256 !== fresh.plan_sha256, add);
      const merged = mergeShots(prior.shots, targets, fresh.shots);
      assert.equal(merged.length, add ? 8 : 6);
      report({
        cycle,
        merged: merged.map(({ path, sha }) => ({ path, sha, attempt: targets.includes(path) ? 1 : 0 })),
      });
    }
    step = '检出独立旧版测试副本';
    git(repo, 'worktree', 'add', '--detach', legacy, head);
    await npm(legacy, ci);
    await npm(legacy, ['run', 'build']);
    const db = /^TEST_DATABASE_URL=([^\r\n]+)$/m.exec(readFileSync(join(legacy, '.env.example'), 'utf8'))?.[1];
    assert(db && /^postgres(?:ql)?:\/\/kanban_test(?::[^@/?#\s]*)?@127\.0\.0\.1:55433\/kanban_test$/.test(db));
    const test = { NODE_ENV: 'test' as const, TEST_WEB_MODE: 'prod', TEST_DATABASE_URL: db };
    await npm(legacy, ['run', 'test:e2e', '--', 'tests/e2e/table-layout.spec.ts'], test);
    await npm(legacy, ['run', 'verify:evidence', '--', '--screenshots-only', '--routes', '03-project-table'], test);
    step = '核对手动路由、双视口、axe 与溢出';
    const summary = readFileSync(join(manual, 'summary.md'), 'utf8');
    assert(summary.includes('# 验证摘要（通过）'));
    assert.deepEqual(
      readdirSync(join(manual, 'screenshots')).sort(),
      screens.map((s) => '03-project-table-' + s + '.png'),
    );
    mkdirSync(join(out, 'manual'));
    for (const size of screens) {
      const name = '03-project-table-' + size + '.png';
      assert(summary.includes('| ' + size + ' | 0px | 0 | screenshots/' + name + ' |'));
      const file = join(manual, 'screenshots', name);
      const { width, height } = await sharp(file).metadata();
      assert(width === Number(size.split('x')[0]) && height && height >= Number(size.split('x')[1]));
      copyFileSync(file, join(out, 'manual', name), constants.COPYFILE_EXCL);
    }
    writeFileSync(join(out, 'manual/summary.md'), safeManualSummary(summary), { flag: 'wx' });
    assert.deepEqual(state(), original);
    report({
      final: state(),
      manual: 'manual/summary.md',
      legacyBuild: readFileSync(join(legacy, '.next/BUILD_ID'), 'utf8').trim(),
      pending: '逐图人工巡检、工厂接入与批准均未执行',
    });
  } catch (error) {
    const summaryFile = join(manual, 'summary.md');
    const failureLog =
      existsSync(summaryFile) && realpathSync(summaryFile) === summaryFile && lstatSync(summaryFile).isFile()
        ? 'manual-failure.md'
        : undefined;
    if (failureLog)
      writeFileSync(join(out, failureLog), safeManualSummary(readFileSync(summaryFile, 'utf8')), { flag: 'wx' });
    report({
      failure: diagnostics(error instanceof Error ? (error.stack ?? error.message) : ''),
      step,
      failureLog,
      previousRecord: record,
    });
    throw error;
  } finally {
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
    rmSync(temp, { recursive: true, force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  rehearse().catch(() => {
    console.error('独立演练未通过，请检查参数、锁及输出日志。');
    process.exitCode = 1;
  });
}

// 只提取固定诊断类别、已知文件位置和数值。日志中可能含有 URL、凭证、用户路径或页面正文。
export function diagnostics(log: string) {
  const clean = stripVTControlCharacters(log);
  const signals = new Set<string>();
  for (const [text] of clean.matchAll(
    /Failed to compile|Type error|SyntaxError|AssertionError|TimeoutError|Error:|Test timeout|Timed out|Timeout \d{1,8}ms|toBeVisible|toHaveText|toHaveCount|toHaveAttribute|toEqual|toBeCloseTo|toBeHidden|toBeEnabled|toBe|deepStrictEqual|strictEqual|browserType.launch|Executable doesn't exist|page.goto|page.reload|locator.click|locator.waitFor|ECONNREFUSED|ENOSPC|ENOENT|EACCES|EPERM|EINTEGRITY|ENOTFOUND|ENOBUFS|未覆盖要求|请求身份|等待锁期间|中止采集|重复图片|采集失败|目标进程停止|缺少 standalone 构建|水合|逐帧|列宽|布局|导航|CSV|\b\d{1,5} (?:passed|failed|skipped|flaky)\b/g,
  ))
    signals.add(text);
  const locations = new Set<string>();
  for (const [, name, position] of clean.matchAll(/(?:^|[\s(/])([\w.-]+\.tsx?):(\d{1,6}:\d{1,5})\b/gm)) {
    const known =
      /^(?:table-layout\.spec|table-layout-frames|factory-ui-rehearsal|worker|scenes|layout|navigation|interactions|preferences|refresh|target|capture|request|files|plan|main|verify-evidence|evidence\.capture|e2e-harness|setup-db)\.ts$/.test(
        name,
      );
    locations.add((known ? name : '<源码>') + ':' + position);
  }
  return { signals: [...signals], locations: [...locations].slice(0, 80) };
}
export function safeManualSummary(summary: string) {
  const title = summary.includes('# 验证摘要（通过）') ? '# 验证摘要（通过）' : '# 验证摘要（失败）';
  const rows =
    summary.match(
      /\| (?:1280x800|1920x1080) \| \d{1,6}px \| \d{1,5} \| screenshots\/03-project-table-(?:1280x800|1920x1080)\.png \|/g,
    ) ?? [];
  return [
    title,
    '',
    '| 视口 | 溢出 | axe | 截图 |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
    JSON.stringify(diagnostics(summary)),
  ].join('\n');
}

// 仅保留按列序排列的 [左边界, 右边界, 宽度, 冻结]，首行为表头。丢弃自定义字段 ID 和错误原文。
const track = z
  .object({ left: z.number(), right: z.number(), width: z.number().positive(), pinned: z.boolean() })
  .transform((b) => [b.left, b.right, b.width, Number(b.pinned)]);
const tracks = z.array(track).nonempty();
const frameCounts = z.object({
  id: z.enum(['width-only', 'layout-only', 'combined', 'pending', 'delayed']),
  viewport: z
    .union([
      z.object({ width: z.literal(1280), height: z.literal(800) }),
      z.object({ width: z.literal(1920), height: z.literal(1080) }),
    ])
    .transform((v) => v.width + 'x' + v.height),
  frames: z.int().nonnegative(),
  interactive: z.int().nonnegative(),
});
const observation = z.union([
  frameCounts.extend({ phase: z.literal('裸地址') }),
  frameCounts
    .extend({
      documents: z.int().nonnegative(),
      intercepted: z.int().nonnegative(),
      pending: z.int().nonnegative().optional(),
      expected: z.array(z.object({ head: tracks, rows: z.array(tracks).nonempty() })).nonempty(),
    })
    .transform(({ expected, pending, ...counts }) => ({
      ...counts,
      pending: pending ?? 0,
      baseline: expected.map((g) => [g.head, ...g.rows]),
    })),
]);

export function refreshSummary(stdout: string) {
  return stdout.split('\n').flatMap((line) => {
    if (!line.startsWith('{')) return [];
    try {
      const result = observation.safeParse(JSON.parse(line));
      return result.success ? [result.data] : [];
    } catch {
      return [];
    }
  });
}
