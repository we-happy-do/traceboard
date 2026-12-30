import { execFileSync } from 'node:child_process';
import { closeSync, readdirSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { z } from 'zod';
import { fdPath, openDirectory, openOutput, readRequest } from './files';

const text = z
  .string()
  .min(1)
  .refine((v) => v.trim() === v && !v.includes('\0') && !/\p{Surrogate}/u.test(v));
const gitSha = z.string().regex(/^[a-f0-9]{40}$/);
const relative = (v: string) =>
  !v.includes('\\') && !v.includes('\0') && v.split('/').every((p) => p && p !== '.' && p !== '..');
const context = z.strictObject({ source: text, expected: text });
const item = context.extend({ id: text, exclusive_group: z.union([text, z.literal(''), z.null()]) });
const scene = z.strictObject({
  id: text,
  title: text,
  region: text,
  state: text,
  expected: text,
  order: z.int(),
  item_ids: z.array(text).min(1),
  viewports: z.array(z.strictObject({ id: text, width: z.int().positive(), height: z.int().positive() })).min(1),
});
const schema = z.strictObject({
  schema_version: z.literal(1),
  run_id: text.refine((v) => relative(v) && !v.includes('/')),
  head_sha: gitSha,
  cycle: z.int().nonnegative(),
  attempt: z.union([z.literal(0), z.literal(1)]),
  base_sha: gitSha,
  output_dir: text,
  criteria: z.array(text),
  changed_files: z.array(z.string().refine(relative)),
  design_context: z.array(context),
  scope: z.strictObject({
    items: z.array(item).min(1),
    non_visual: z.array(z.strictObject({ source: text, reason: text })),
  }),
  gaps: z.array(z.strictObject({ scene_id: text, viewport_id: text, reason: text })),
  prior_plan_sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  prior_plan: z.strictObject({ scenes: z.array(scene), uncovered: z.array(text) }).optional(),
  additions: z.array(item).optional(),
});
export type RequestV1 = z.infer<typeof schema>;

export function identity({ schema_version, run_id, head_sha, cycle, attempt }: RequestV1) {
  return { schema_version, run_id, head_sha, cycle, attempt };
}
export type Identity = ReturnType<typeof identity>;

// 语法由 JSON.parse 校验。保留成员名原始位置以发现转义后的同名键和非整数字面量。
function checkTokens(raw: string) {
  const stack: Set<string>[] = [];
  for (const [token, , colon] of raw.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[{}]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) {
    if (token === '{') stack.push(new Set());
    else if (token === '}') stack.pop();
    else if (colon) {
      const name = JSON.parse(token.slice(0, -colon.length));
      const keys = stack[stack.length - 1];
      if (keys.has(name)) throw Error('请求包含重复成员');
      keys.add(name);
    } else if (!token.startsWith('"') && /[eE.]/.test(token)) throw Error('请求需要整数');
  }
}

export function parseRequest(raw: string): RequestV1 {
  const value: unknown = JSON.parse(raw);
  checkTokens(raw);
  const r = schema.parse(value);
  if (
    r.attempt === 0
      ? r.gaps.length || r.prior_plan_sha256 || r.prior_plan || r.additions
      : !r.prior_plan_sha256 || !r.prior_plan || !r.additions
  )
    throw Error('补拍字段与轮次不符');
  const required = new Set(r.criteria.map((_, i) => 'ac:' + (i + 1)));
  const seen = new Set<string>();
  function account(source: string) {
    const ref = source.slice(source.indexOf(':') + 1);
    if (
      !required.has(source) &&
      !(
        ref &&
        ref.trim() === ref &&
        (source.startsWith('design:') || (source.startsWith('diff:') && !ref.includes(':') && relative(ref)))
      )
    )
      throw Error('来源无效');
    seen.add(source);
  }
  const ids = new Set<string>();
  if (r.scope.items.length !== r.design_context.length) throw Error('上下文数量不符');
  for (const [i, { id, source, expected }] of r.scope.items.entries()) {
    if (ids.has(id)) throw Error('重复必验项');
    ids.add(id);
    if (source !== r.design_context[i].source || expected !== r.design_context[i].expected) throw Error('上下文不符');
    account(source);
  }
  for (const { source } of r.scope.non_visual) {
    if (seen.has(source)) throw Error('非视觉来源冲突');
    account(source);
  }
  for (const ac of required) if (!seen.has(ac)) throw Error('缺少验收条款 ' + ac);
  return r;
}

function readTarget(cwd: string) {
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: {
        NODE_ENV: 'test',
        PATH: process.env.PATH,
        GIT_OPTIONAL_LOCKS: '0',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_NO_REPLACE_OBJECTS: '1',
      },
    }).replace(/\n$/, '');
  const [root, commonDir, head, tree] = git(
    'rev-parse',
    '--path-format=absolute',
    '--show-toplevel',
    '--git-common-dir',
    'HEAD',
    'HEAD^{tree}',
  ).split('\n');
  return { root, commonDir, head, tree, dirty: git('status', '--porcelain', '--untracked-files=all') !== '' };
}

export interface Attempt {
  key: string;
  request: RequestV1;
  targetRoot: string;
  commonDir: string;
  tree: string;
  outFd: number;
  assertCurrent(): void;
  close(): void;
}

export function openAttempt(cwd: string, requestPath: string, readGit = readTarget): Attempt {
  const { root, commonDir, head, tree, dirty } = readGit(cwd);
  if (root !== cwd || dirty || basename(commonDir) !== '.git' || !gitSha.safeParse(tree).success)
    throw Error('需要干净的目标 Git 工作树根目录');
  const prefix = dirname(commonDir) + '/.factory/runs/';
  const rest = requestPath.slice(prefix.length);
  if (
    !requestPath.startsWith(prefix) ||
    !relative(rest) ||
    !/^[^/]+\/ui\/[a-f0-9]{40}\/(0|[1-9]\d*)\/a[01]\/request\.json$/.test(rest)
  )
    throw Error('请求路径无效');
  const dir = dirname(requestPath);
  function snapshot() {
    const parent = openDirectory(dir);
    try {
      const file = readRequest(parent.fd);
      const out = openOutput(parent.fd);
      return { ...file, fd: out.fd, key: parent.key + '|' + file.key + '|' + out.key };
    } finally {
      closeSync(parent.fd);
    }
  }
  const start = snapshot();
  let closed = false;
  function close() {
    if (!closed) {
      closed = true;
      closeSync(start.fd);
    }
  }
  try {
    const request = parseRequest(start.raw);
    const { run_id, head_sha, cycle, attempt, output_dir } = request;
    if (
      head !== head_sha ||
      dir !== prefix + run_id + '/ui/' + head + '/' + cycle + '/a' + attempt ||
      output_dir !== dir + '/out' ||
      readdirSync(fdPath(start.fd)).length
    )
      throw Error('请求身份或输出目录不符');
    function assertCurrent() {
      if (closed) throw Error('已关闭请求');
      const now = readGit(cwd);
      if (now.dirty || now.root !== root || now.commonDir !== commonDir || now.head !== head || now.tree !== tree)
        throw Error('目标工作树已变化');
      const next = snapshot();
      try {
        if (next.key !== start.key) throw Error('请求或目录已变化');
      } finally {
        closeSync(next.fd);
      }
    }
    assertCurrent();
    return { key: start.key, request, targetRoot: root, commonDir, tree, outFd: start.fd, assertCurrent, close };
  } catch (error) {
    close();
    throw error;
  }
}
