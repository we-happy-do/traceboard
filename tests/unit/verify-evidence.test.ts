import { refreshSummary, mergeShots, diagnostics, safeManualSummary } from '../e2e/factory-ui-rehearsal';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  parseVerifyEvidenceArgs,
  renderSimpleEvidenceMarkdown,
  runVerifyEvidenceCli,
  type SimpleEvidenceSummary,
} from '../../scripts/verify-evidence';

describe('verify-evidence', () => {
  it('parses_flags_and_validates_route_slugs', () => {
    expect(parseVerifyEvidenceArgs([])).toEqual({
      skipScreenshots: false,
      screenshotsOnly: false,
    });
    expect(parseVerifyEvidenceArgs(['--skip-screenshots'])).toEqual({
      skipScreenshots: true,
      screenshotsOnly: false,
    });
    expect(parseVerifyEvidenceArgs(['--screenshots-only', '--routes', '01-login,05-project-board'])).toEqual({
      skipScreenshots: false,
      screenshotsOnly: true,
      routes: ['01-login', '05-project-board'],
    });
    expect(parseVerifyEvidenceArgs(['--routes=03-project-table,03-project-table-bulk,09-project-timeline'])).toEqual({
      skipScreenshots: false,
      screenshotsOnly: false,
      routes: ['03-project-table', '03-project-table-bulk', '09-project-timeline'],
    });

    expect(() => parseVerifyEvidenceArgs(['--skip-screenshots', '--screenshots-only'])).toThrow(/不能同时使用/);
    expect(() => parseVerifyEvidenceArgs(['--skip-screenshots', '--routes', '01-login'])).toThrow(/不能同时使用/);
    expect(() => parseVerifyEvidenceArgs(['--routes', 'unknown-route'])).toThrow(/未知路由/);
    expect(() => parseVerifyEvidenceArgs(['--routes'])).toThrow(/缺少取值/);
    expect(() => parseVerifyEvidenceArgs(['--bad-flag'])).toThrow(/未知参数/);
  });

  it('renders_concise_markdown_summary', () => {
    const passing: SimpleEvidenceSummary = {
      generatedAt: '2026-12-09T00:00:00.000Z',
      overallPassed: true,
      gates: [{ name: '静态检查与单测', passed: true, detail: 'npm run check 通过' }],
      visual: {
        executed: true,
        passed: true,
        pages: [
          {
            route: '/login',
            label: '登录页',
            viewport: '1920x1080',
            overflowPx: 0,
            seriousA11yViolations: 0,
            screenshotRelPath: 'screenshots/01-login-1920x1080.png',
          },
          {
            route: '/login',
            label: '登录页',
            viewport: '1280x800',
            overflowPx: 0,
            seriousA11yViolations: 0,
            screenshotRelPath: 'screenshots/01-login-1280x800.png',
          },
        ],
      },
    };
    const md = renderSimpleEvidenceMarkdown(passing);
    expect(md).toContain('# 验证摘要（通过）');
    expect(md).toContain('| 静态检查与单测 | 通过 |');
    expect(md).toContain('| 登录页 | 1280x800 | 0px | 0 | screenshots/01-login-1280x800.png |');

    const skippedMd = renderSimpleEvidenceMarkdown({
      generatedAt: '2026-12-09T00:00:00.000Z',
      overallPassed: false,
      gates: [{ name: 'DB 全局不变量', passed: false, detail: '巡检失败（退出码 1）' }],
      visual: { executed: false, passed: true, pages: [] },
    });
    expect(skippedMd).toContain('# 验证摘要（失败）');
    expect(skippedMd).toContain('已跳过浏览器截图采集。');
  });

  it('enforces_default_test_database_isolation_guard', async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'verify-evidence-db-guard-'));
    const prevTestDb = process.env.TEST_DATABASE_URL;
    const prevDb = process.env.DATABASE_URL;
    try {
      delete process.env.TEST_DATABASE_URL;
      await expect(runVerifyEvidenceCli(['--skip-screenshots'], tempDir)).rejects.toThrow(/隔离测试库校验失败/);

      process.env.TEST_DATABASE_URL = 'postgresql://kanban:kanban@127.0.0.1:55432/kanban';
      await expect(runVerifyEvidenceCli(['--skip-screenshots'], tempDir)).rejects.toThrow(/隔离测试库校验失败/);
    } finally {
      if (prevTestDb === undefined) {
        delete process.env.TEST_DATABASE_URL;
      } else {
        process.env.TEST_DATABASE_URL = prevTestDb;
      }
      if (prevDb === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = prevDb;
      }
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('orchestrates_gates_and_screenshots_via_injected_runners', async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'verify-evidence-lean-'));
    const okPage = {
      route: '/login',
      label: '登录页',
      viewport: '1280x800' as const,
      overflowPx: 0,
      seriousA11yViolations: 0,
      screenshotRelPath: 'screenshots/01-login-1280x800.png',
    };
    try {
      expect(await runVerifyEvidenceCli(['--help'], tempDir)).toBe(0);

      const commands: string[] = [];
      const capturedSlugs: Array<readonly string[] | undefined> = [];

      const okCode = await runVerifyEvidenceCli(['--routes', '01-login'], tempDir, {
        assertTestDb: () => undefined,
        runCommand: (cmd, args) => {
          commands.push(`${cmd} ${args.join(' ')}`);
          return 0;
        },
        captureVisual: async (_outDir, options) => {
          capturedSlugs.push(options?.slugs);
          return [okPage];
        },
      });
      expect(okCode).toBe(0);
      expect(commands).toEqual([
        'npm run check',
        'npm run test:integration -- tests/integration/permission-matrix.test.ts tests/integration/query-budgets.test.ts tests/integration/stateful-model.property.test.ts tests/integration/api.test.ts',
        'npm run cli -- test seed --scenario complex-workspace',
        'npm run cli -- test check-invariants',
      ]);
      expect(capturedSlugs).toEqual([['01-login']]);
      expect(readFileSync(path.join(tempDir, 'test-results/evidence/summary.md'), 'utf8')).toContain(
        '# 验证摘要（通过）',
      );

      const seedFailCommands: string[] = [];
      const seedFailCode = await runVerifyEvidenceCli(['--skip-screenshots'], tempDir, {
        assertTestDb: () => undefined,
        runCommand: (cmd, args) => {
          const full = `${cmd} ${args.join(' ')}`;
          seedFailCommands.push(full);
          return args.includes('seed') ? 1 : 0;
        },
      });
      expect(seedFailCode).toBe(1);
      expect(seedFailCommands.some((c) => c.includes('check-invariants'))).toBe(false);

      let gateCalled = false;
      const screenshotsOnlyCode = await runVerifyEvidenceCli(['--screenshots-only'], tempDir, {
        assertTestDb: () => undefined,
        runCommand: () => {
          gateCalled = true;
          return 0;
        },
        captureVisual: async () => [okPage],
      });
      expect(screenshotsOnlyCode).toBe(0);
      expect(gateCalled).toBe(false);

      let captureCalled = false;
      const failCode = await runVerifyEvidenceCli(['--skip-screenshots'], tempDir, {
        assertTestDb: () => undefined,
        runCommand: (_cmd, args) => (args.includes('check') ? 1 : 0),
        captureVisual: async () => {
          captureCalled = true;
          return [okPage];
        },
      });
      expect(failCode).toBe(1);
      expect(captureCalled).toBe(false);

      const throwCode = await runVerifyEvidenceCli(['--screenshots-only'], tempDir, {
        assertTestDb: () => undefined,
        captureVisual: async () => {
          throw new Error('chromium 启动失败');
        },
      });
      expect(throwCode).toBe(1);
      expect(readFileSync(path.join(tempDir, 'test-results/evidence/summary.md'), 'utf8')).toContain(
        '采集失败：chromium 启动失败',
      );

      expect(
        await runVerifyEvidenceCli(['--screenshots-only'], tempDir, {
          assertTestDb: () => undefined,
          captureVisual: async () => [{ ...okPage, overflowPx: 12 }],
        }),
      ).toBe(1);

      expect(
        await runVerifyEvidenceCli(['--screenshots-only'], tempDir, {
          assertTestDb: () => undefined,
          captureVisual: async () => [{ ...okPage, seriousA11yViolations: 1 }],
        }),
      ).toBe(1);

      expect(
        await runVerifyEvidenceCli(['--screenshots-only'], tempDir, {
          assertTestDb: () => undefined,
          captureVisual: async () => [],
        }),
      ).toBe(1);

      const { captureVisualEvidence } = await import('../e2e/evidence.capture');
      await expect(captureVisualEvidence(tempDir, { slugs: ['unknown-slug'] })).rejects.toThrow(/未知路由/);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

it('补拍只替换指定槽，禁止重拍已通过槽或复用保留图', () => {
  const kept = { path: 'pending-1920x1080.png', sha: 'wide' };
  const gap = { path: 'pending-1280x800.png', sha: 'old' };
  const replacement = { ...gap, sha: 'new' };
  const addition = { path: 'delayed-1280x800.png', sha: 'added' };
  const merge = (...shots: (typeof gap)[]) => mergeShots([kept, gap], [gap.path, addition.path], shots);
  expect(merge(replacement, addition)).toEqual([kept, replacement, addition]);
  expect(() => merge(kept, replacement, addition)).toThrow();
  expect(() => merge(replacement)).toThrow();
  expect(() => merge({ ...replacement, sha: kept.sha }, addition)).toThrow();
});

it('工厂变量不改变手动路由模式与默认门禁', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'manual-evidence-'));
  const gates: string[] = [];
  const capturedSlugs: Array<readonly string[] | undefined> = [];
  vi.stubEnv('FACTORY_UI_REQUEST', path.join(root, 'invalid.json'));
  try {
    const runners: NonNullable<Parameters<typeof runVerifyEvidenceCli>[2]> = {
      assertTestDb: () => undefined,
      runCommand: (cmd, args) => {
        gates.push([cmd, ...args].join(' '));
        return 0;
      },
      captureVisual: async (_, options) => {
        capturedSlugs.push(options?.slugs);
        return [
          {
            route: '/table',
            label: '表格',
            viewport: '1280x800',
            overflowPx: 0,
            seriousA11yViolations: 0,
            screenshotRelPath: 'screenshots/03-project-table-1280x800.png',
          },
        ];
      },
    };
    expect(await runVerifyEvidenceCli(['--screenshots-only', '--routes', '03-project-table'], root, runners)).toBe(0);
    expect(capturedSlugs).toEqual([['03-project-table']]);
    expect(gates).toEqual([]);
    expect(await runVerifyEvidenceCli([], root, runners)).toBe(0);
    expect(capturedSlugs).toEqual([['03-project-table'], undefined]);
    expect(gates).toHaveLength(4);
  } finally {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});

it('保存旧测试、构建和浏览器失败位置，不转发任意日志、凭证或本机路径', () => {
  const log = `Failed to compile. SECRET
./src/ui/secret-file.tsx:21:5
Error: expect(locator).toBeVisible() failed SECRET
    at /private/factory-worker-Abc/navigation.ts:87:16
✘ 1 tests/e2e/table-layout.spec.ts:93:1 › SECRET
  1 failed SECRET
  3 passed
请求身份 SECRET
postgres://SECRET`;
  const summary = JSON.stringify(diagnostics(log));
  for (const detail of [
    'Failed to compile',
    'toBeVisible',
    'navigation.ts:87:16',
    'table-layout.spec.ts:93:1',
    '1 failed',
    '3 passed',
    '请求身份',
    '21:5',
  ])
    expect(summary).toContain(detail);
  expect(summary).not.toMatch(/SECRET|private|postgres|secret-file/);
});

it('手动截图失败保留视口、溢出、axe 与诊断，去除原始异常文本', () => {
  const summary = safeManualSummary(
    '# 验证摘要（失败）\n| 表格 | 1280x800 | 12px | 2 | screenshots/03-project-table-1280x800.png |\n采集失败：TimeoutError SECRET',
  );
  expect(summary).toContain('# 验证摘要（失败）');
  expect(summary).toContain('| 1280x800 | 12px | 2 |');
  expect(summary).toContain('TimeoutError');
  expect(summary).not.toContain('SECRET');
});

it('刷新演练按场景和视口仅保留数值基线与计数，拒绝未知 ID、伪造计数与任意日志', () => {
  const box = { key: 'cf:secret', left: 40, right: 260, width: 220, pinned: true };
  const record = {
    id: 'pending',
    viewport: { width: 1280, height: 800 },
    expected: [{ head: [box], rows: [[box]] }],
    documents: 1,
    intercepted: 4,
    pending: 3,
    interactive: 10,
    frames: 15,
    errors: ['https://secret'],
  };
  const invalid = [
    { id: 'secret' },
    { viewport: { width: 1280, height: 1080 } },
    { frames: '15' },
    { pending: -1 },
    { interactive: 1.5 },
    { intercepted: null },
    { expected: [{ head: [{ ...box, width: 'secret' }], rows: [] }] },
  ];
  const logs = [
    'secret',
    '{bad',
    ...invalid.map((change) => JSON.stringify({ ...record, ...change })),
    JSON.stringify(record),
  ];
  expect(refreshSummary(logs.join('\n'))).toEqual([
    {
      id: 'pending',
      viewport: '1280x800',
      documents: 1,
      intercepted: 4,
      pending: 3,
      interactive: 10,
      frames: 15,
      baseline: [[[[40, 260, 220, 1]], [[40, 260, 220, 1]]]],
    },
  ]);
});
