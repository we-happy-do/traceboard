import { execFileSync } from 'node:child_process';
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { identity, openAttempt } from '../../scripts/factory-ui/request';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'factory ui '));
  roots.push(root);
  const git = { root, commonDir: join(root, '.git'), head: 'a'.repeat(40), tree: 'b'.repeat(40), dirty: false };
  mkdirSync(git.commonDir);
  const envelope = { schema_version: 1, run_id: 'r', head_sha: git.head, cycle: 2, attempt: 0 };
  const dir = join(root, '.factory/runs/r/ui', git.head, '2/a0');
  const path = join(dir, 'request.json');
  const output_dir = join(dir, 'out');
  mkdirSync(output_dir, { recursive: true });
  const context = { source: 'ac:1', expected: '显示标题' };
  const item = { id: 'one', ...context, exclusive_group: null };
  const request = {
    ...envelope,
    output_dir,
    base_sha: 'c'.repeat(40),
    criteria: ['有标题'],
    changed_files: ['src/app.ts'],
    design_context: [context],
    scope: { items: [item], non_visual: [] },
    gaps: [],
    prior_plan_sha256: null,
  };
  const raw = JSON.stringify(request);
  writeFileSync(path, raw);
  const open = (name = path, cwd = root) => openAttempt(cwd, name, () => git);
  return { git, envelope, path, output_dir, request, open, item, raw, root };
}

it('仅投影五字段，复核请求字节、目标树和输出身份', () => {
  for (const change of ['request', 'head', 'tree', 'out', 'parent']) {
    const { open, envelope, path, raw, git, output_dir, root } = fixture();
    const a = open();
    try {
      expect(identity(a.request)).toEqual(envelope);
      a.assertCurrent();
      if (change === 'request') writeFileSync(path, raw.replace('标题', '正文'));
      if (change === 'head') git.head = 'd'.repeat(40);
      if (change === 'tree') git.tree = 'e'.repeat(40);
      if (change === 'out') {
        renameSync(output_dir, output_dir + '1');
        mkdirSync(output_dir);
      }
      if (change === 'parent') {
        renameSync(root + '/.factory', root + '/old');
        symlinkSync(root + '/old', root + '/.factory');
      }
      expect(() => a.assertCurrent()).toThrow();
    } finally {
      a.close();
    }
  }
});
it('拒绝身份漂移、范围冲突和非法编码，不写输出', () => {
  const { request: r, path, item, open, output_dir, raw } = fixture();
  const bad = [
    { schema_version: 2 },
    { run_id: '..' },
    { run_id: 'rx' },
    { head_sha: 'b'.repeat(40) },
    { base_sha: 'bad' },
    { cycle: -1 },
    { cycle: 3 },
    { attempt: 2 },
    { attempt: 1 },
    { output_dir: output_dir + 'x' },
    { output_dir: output_dir + '/../out' },
    { scope: undefined },
    { extra: true },
    { criteria: ['1', '2'] },
    { design_context: [] },
    { changed_files: ['../src'] },
    { scope: { ...r.scope, items: [item, item] }, design_context: [...r.design_context, ...r.design_context] },
    ...['ac:1', 'ac:2', 'diff:../x', 'diff:/a', 'diff:a\\b', 'design: '].map((source) => ({
      scope: { ...r.scope, non_visual: [{ source, reason: '说明' }] },
    })),
  ];
  for (const value of [
    ...bad.map((p) => JSON.stringify({ ...r, ...p })),
    raw.replace('"id"', '"\\u0069d":"x","id"'),
    raw.replace('"cycle":2', '"cycle":2.0'),
    Buffer.concat([Buffer.from(raw.split('有标题')[0]), Buffer.from([255]), Buffer.from(raw.split('有标题')[1])]),
    raw + ' '.repeat(8 * 1024 * 1024),
  ]) {
    writeFileSync(path, value);
    expect(() => open()).toThrow();
    expect(readdirSync(output_dir)).toEqual([]);
  }
});
it('拒绝目录别名、非根、脏树与旧输出', () => {
  const { open, path, root, git, output_dir } = fixture();
  for (const p of [
    path.replace('/runs', '/runs/../runs'),
    path.replace('/runs', '//runs'),
    path.replace('/runs', '/r\\uns'),
    path.replace(root, root + '1'),
    path.slice(1),
  ])
    expect(() => open(p)).toThrow();
  expect(() => open(path, root + '/.factory')).toThrow();
  git.dirty = true;
  expect(() => open()).toThrow();
  git.dirty = false;
  writeFileSync(output_dir + '/old', '');
  expect(() => open()).toThrow();
});
it('拒绝链接和 FIFO 请求', () => {
  const { open, path } = fixture();
  renameSync(path, path + '.old');
  symlinkSync(path + '.old', path);
  expect(() => open()).toThrow();
  unlinkSync(path);
  linkSync(path + '.old', path);
  expect(() => open()).toThrow();
  unlinkSync(path);
  execFileSync('mkfifo', [path], { stdio: 'ignore' });
  expect(() => open()).toThrow();
});
