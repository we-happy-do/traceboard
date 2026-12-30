import {
  type PathLike,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { runCapture } from '../../scripts/factory-ui/capture';
import { openAttempt } from '../../scripts/factory-ui/request';
import { planRequest } from '../../scripts/factory-ui/plan';
import items from '../fixtures/factory-ui-items.json';

function chunk(type: string, data: Buffer) {
  const b = Buffer.alloc(data.length + 12);
  b.writeUInt32BE(data.length);
  b.write(type, 4);
  data.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, -4)), b.length - 4);
  return b;
}
function png(w: number, h: number, pixels = Buffer.alloc((3 * w + 1) * h)) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w);
  header.writeUInt32BE(h, 4);
  header.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const small = png(1280, 800);
const large = png(1920, 1080);
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn();
});
function fixture(selected = [items[0]], retry = false) {
  const root = mkdtempSync(join(tmpdir(), 'ui-test-'));
  const git = { root, commonDir: join(root, '.git'), head: 'a'.repeat(40), tree: 'b'.repeat(40), dirty: false };
  const id = { schema_version: 1, run_id: 'r', head_sha: git.head, cycle: 0, attempt: Number(retry) };
  const dir = join(root, '.factory/runs/r/ui', git.head, '0/a' + id.attempt);
  const out = join(dir, 'out');
  mkdirSync(out, { recursive: true });
  const path = join(dir, 'request.json');
  const request = {
    ...id,
    output_dir: out,
    base_sha: 'c'.repeat(40),
    criteria: ['布局'],
    changed_files: [],
    design_context: selected.map(({ source, expected }) => ({ source, expected })),
    scope: { items: selected, non_visual: [] },
    gaps: [],
    prior_plan_sha256: null,
  };
  if (retry) {
    const prior = planRequest({ ...request, schema_version: 1, attempt: 0 });
    Object.assign(request, {
      prior_plan: prior.body,
      prior_plan_sha256: prior.plan_sha256,
      additions: [],
      gaps: [{ ...prior.targets[1], reason: '模糊' }],
    });
  }
  writeFileSync(path, JSON.stringify(request));
  const a = openAttempt(root, path, () => git);
  cleanup.push(() => {
    a.close();
    rmSync(root, { recursive: true, force: true });
  });
  const read = (file: string) => JSON.parse(readFileSync(join(out, file), 'utf8'));
  return { a, id, git, root, path, out, read, capture: join(out, 'capture.json') };
}

it.each([false, true])('先计划，仅发布本次新图，忽略共享目录，补拍 %s', async (retry) => {
  const { a, id, root, out, read, capture } = fixture(undefined, retry);
  const shared = join(root, 'screenshots');
  mkdirSync(shared);
  for (let i = 0; i < 40; i++) writeFileSync(join(shared, i + '.png'), small);
  const before = statSync(shared, { bigint: true });
  await runCapture(a, async (targets, emit) => {
    expect(readdirSync(out)).toEqual(['plan.json']);
    expect(read('plan.json')).toEqual({ ...id, ...planRequest(a.request).body });
    for (const s of targets) emit(s, s.viewport_id === '1280x800' ? small : large);
    expect(existsSync(capture)).toBe(false);
  });
  const files = [
    { scene_id: 'applied', viewport_id: '1280x800', path: 'applied-1280x800.png', source: 'fresh' },
    { scene_id: 'applied', viewport_id: '1920x1080', path: 'applied-1920x1080.png', source: 'fresh' },
  ].slice(Number(retry));
  expect(read('capture.json')).toEqual({ ...id, plan_sha256: planRequest(a.request).plan_sha256, files, gaps: [] });
  expect(statSync(capture).nlink).toBe(1);
  expect(readdirSync(out).sort()).toEqual(['capture.json', 'plan.json', ...files.map((f) => f.path)].sort());
  for (const f of files) expect(readFileSync(join(out, f.path))).toEqual(f.viewport_id === '1280x800' ? small : large);
  expect(statSync(shared, { bigint: true })).toEqual(before);
});
it('未知项仅发布未覆盖计划', async () => {
  const { a, read, out } = fixture([{ ...items[0], id: 'unknown' }]);
  let called = false;
  await expect(
    runCapture(a, async () => {
      called = true;
    }),
  ).rejects.toThrow();
  expect(called).toBe(false);
  expect(read('plan.json').uncovered).toEqual(['unknown']);
  expect(readdirSync(out)).toEqual(['plan.json']);
});
it.each([
  '中断',
  '丢槽',
  '多槽',
  '重放',
  '尺寸',
  '签名',
  '截断',
  '无像素',
  '超长像素',
  '过滤器',
  '同名',
  '污染',
  '旧清单',
  '硬链接',
  '软链接',
  '图片更改',
  '计划更改',
  '请求更改',
  '目录替换',
  'HEAD',
])('拒绝%s', async (mode) => {
  const { a, git, root, path, out, capture } = fixture(mode === '重放' ? [items[0], items[2]] : undefined);
  const file = join(out, 'applied-1280x800.png');
  if (mode === '旧清单') writeFileSync(capture, 'old');
  await expect(
    runCapture(a, async ([first, second, third, fourth], emit) => {
      if (mode === '同名') writeFileSync(file, small);
      const bad: Record<string, () => Buffer> = {
        尺寸: () => large,
        签名: () => Buffer.alloc(20),
        截断: () => small.subarray(0, -5),
        无像素: () => png(1280, 800, Buffer.alloc(0)),
        超长像素: () => png(1280, 800, Buffer.alloc(3841 * 800 + 1)),
        过滤器: () => png(1280, 800, Buffer.alloc(3841 * 800, 5)),
      };
      emit(first, bad[mode]?.() ?? small);
      if (mode === '丢槽') return;
      emit(second, large);
      if (mode === '重放') {
        emit(third, small);
        emit(fourth, large);
      }
      if (mode === '多槽') emit(first, small);
      if (mode === '中断') throw Error('采集进程失败');
      if (mode === '污染') writeFileSync(join(out, 'unrelated.png'), small);
      if (mode === '硬链接') linkSync(file, join(root, 'other'));
      if (mode === '软链接') {
        renameSync(file, join(root, 'other'));
        symlinkSync(join(root, 'other'), file);
      }
      if (mode === '图片更改') writeFileSync(file, large);
      if (mode === '计划更改') writeFileSync(join(out, 'plan.json'), '{}');
      if (mode === '请求更改') writeFileSync(path, '{}');
      if (mode === '目录替换') {
        renameSync(out, out + '1');
        mkdirSync(out);
      }
      if (mode === 'HEAD') git.head = 'f'.repeat(40);
    }),
  ).rejects.toThrow();
  if (mode === '旧清单') expect(readFileSync(capture, 'utf8')).toBe('old');
  else expect(existsSync(capture)).toBe(false);
  expect(existsSync(join(out + '1', 'capture.json'))).toBe(false);
});

it.each(['plan.json', 'capture.json'])('发布前最后一次身份复核期间发生变化，保留外部 %s', async (name) => {
  const { a, out, capture } = fixture();
  await expect(
    runCapture(a, async ([first, second], emit) => {
      emit(first, small);
      emit(second, large);
      const check = a.assertCurrent;
      a.assertCurrent = () => {
        check();
        if (readdirSync(out).some((entry) => entry.endsWith('.json') && entry !== 'plan.json'))
          writeFileSync(join(out, name), 'external');
      };
    }),
  ).rejects.toThrow();
  expect(readFileSync(join(out, name), 'utf8')).toBe('external');
  if (name === 'plan.json') expect(existsSync(capture)).toBe(false);
  expect(
    readdirSync(out)
      .filter((s) => s.endsWith('.json'))
      .sort(),
  ).toEqual(name === 'plan.json' ? ['plan.json'] : ['capture.json', 'plan.json']);
});

const race = vi.hoisted(() => ({ beforeLink: undefined as undefined | (() => void) }));
vi.mock(import('node:fs'), async (load) => {
  const fs = await load();
  return {
    ...fs,
    linkSync: (from: PathLike, to: PathLike) => {
      race.beforeLink?.();
      fs.linkSync(from, to);
    },
  };
});
vi.mock(import('node:child_process'), async (load) => {
  const child = await load();
  return {
    ...child,
    execFileSync: new Proxy(child.execFileSync, {
      apply(fn, self, args) {
        if (args[0] === '/usr/bin/ln') race.beforeLink?.();
        return Reflect.apply(fn, self, args);
      },
    }),
  };
});

it('最终校验后替换临时名，禁止发布替换物，保留外来文件', async () => {
  const { a, out, capture } = fixture();
  let replaced = '';
  race.beforeLink = () => {
    const temp = readdirSync(out).find((s) => s.endsWith('.json') && s !== 'plan.json');
    if (!temp) throw Error('未找到临时清单');
    replaced = join(out, temp);
    renameSync(replaced, replaced + '.old');
    writeFileSync(replaced, 'external');
  };
  try {
    await expect(
      runCapture(a, async ([first, second], emit) => {
        emit(first, small);
        emit(second, large);
      }),
    ).rejects.toThrow();
    expect(readFileSync(replaced, 'utf8')).toBe('external');
    expect(existsSync(capture)).toBe(false);
  } finally {
    race.beforeLink = undefined;
  }
});

it('最终链接期间替换截图时撤销本轮清单并保留外来图', async () => {
  const { a, out, capture } = fixture();
  const path = join(out, 'applied-1280x800.png');
  race.beforeLink = () => writeFileSync(path, large);
  try {
    await expect(
      runCapture(a, async ([first, second], emit) => {
        emit(first, small);
        emit(second, large);
      }),
    ).rejects.toThrow();
    expect(existsSync(capture)).toBe(false);
    expect(readFileSync(path).equals(large)).toBe(true);
  } finally {
    race.beforeLink = undefined;
  }
});

it('拒绝同视口不同场景逆序交付', async () => {
  const { a, capture } = fixture([items[0], items[2]]);
  const other = png(1280, 800, Buffer.alloc(3841 * 800, 1));
  const wide = png(1920, 1080, Buffer.alloc(5761 * 1080, 1));
  await expect(
    runCapture(a, async ([first, second, third, fourth], emit) => {
      emit(third, other);
      emit(second, large);
      emit(first, small);
      emit(fourth, wide);
    }),
  ).rejects.toThrow('意外槽位');
  expect(existsSync(capture)).toBe(false);
});
