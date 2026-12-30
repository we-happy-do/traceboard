import { expect, it, vi } from 'vitest';
import { parseRequest, type RequestV1 } from '../../scripts/factory-ui/request';
import { planRequest, planDigest } from '../../scripts/factory-ui/plan';
import items from '../fixtures/factory-ui-items.json';

type Item = RequestV1['scope']['items'][number];
const [applied, hidden, pinned] = items;
const criteria = ['列设置', '刷新与宽度', '偏好隔离', '桌面布局'];
function request(selected: Item[], overrides: Partial<RequestV1> = {}) {
  const non_visual = criteria
    .map((_, i) => ({ source: 'ac:' + (i + 1), reason: '本次仅通过自动化流程断言验证此项' }))
    .filter((n) => !selected.some((i) => n.source === i.source));
  return parseRequest(
    JSON.stringify({
      schema_version: 1,
      run_id: 'sample',
      head_sha: 'a'.repeat(40),
      cycle: 0,
      attempt: 0,
      base_sha: 'b'.repeat(40),
      output_dir: 'out',
      criteria,
      changed_files: [],
      design_context: selected.map(({ source, expected }) => ({ source, expected })),
      scope: { items: selected, non_visual },
      gaps: [],
      prior_plan_sha256: null,
      ...overrides,
    }),
  );
}
const small = { scene_id: 'applied', viewport_id: '1280x800' };
const gap = { ...small, reason: '缺图' };
function retry(extra: Item[] = [hidden], overrides: Partial<RequestV1> = {}) {
  const prior = planRequest(request([applied]));
  return request([applied, ...extra], {
    attempt: 1,
    prior_plan: prior.body,
    prior_plan_sha256: prior.plan_sha256,
    gaps: [gap],
    additions: extra,
    ...overrides,
  });
}

it('完整覆盖审计中的 41 项并拒绝原范围的来源冲突', () => {
  const full = planRequest(request(items));
  expect(full.body.uncovered).toEqual([]);
  expect(full.body.scenes).toHaveLength(40);
  expect(full.body.scenes.flatMap((s) => s.item_ids)).toEqual(items.map((i) => i.id));
  expect(full.targets).toHaveLength(78);
  expect(() =>
    request(items, {
      scope: { items, non_visual: ['ac:2', 'ac:3', 'ac:4'].map((source) => ({ source, reason: '需逐帧或流程验证' })) },
    }),
  ).toThrow('冲突');
});
it.each(items)('$id 单项仅拍指定视口，语义漂移时无场景', (item) => {
  const views =
    item.id === 'desktop-small'
      ? ['1280x800']
      : item.id === 'desktop-large'
        ? ['1920x1080']
        : ['1280x800', '1920x1080'];
  const result = planRequest(request([item]));
  expect(result.targets).toEqual(views.map((viewport_id) => ({ scene_id: item.id, viewport_id })));
  expect(result.body.scenes[0]).toMatchObject({ order: 0, item_ids: [item.id], expected: item.expected });
  expect(planRequest(request([{ ...item, expected: '其他要求' }])).body).toEqual({ scenes: [], uncovered: [item.id] });
});
it('按首次出现排序，互斥项分开，未知项不拍', () => {
  const mixed = planRequest(request([hidden, pinned, applied, { ...hidden, id: 'toString' }]));
  expect(mixed.body.scenes.map((s) => [s.id, s.item_ids, s.order])).toEqual([
    ['applied-hidden', ['hidden', 'applied'], 0],
    ['pinned', ['pinned'], 1],
  ]);
  expect(mixed.body.uncovered).toEqual(['toString']);
  expect(
    planRequest(request([hidden, applied].map((i) => ({ ...i, exclusive_group: 'x' })))).body.scenes.map((s) => s.id),
  ).toEqual(['hidden', 'applied']);
});
it('补拍保留旧场景，只拍旧缺口和新增视口，允许撤销新增来源的非视觉理由', () => {
  const mixed = planRequest(retry());
  expect(mixed.body.scenes.slice(0, 1)).toEqual(planRequest(request([applied])).body.scenes);
  expect(mixed.body.scenes[1].order).toBe(1);
  expect(mixed.targets).toEqual([
    small,
    { scene_id: 'hidden', viewport_id: '1280x800' },
    { scene_id: 'hidden', viewport_id: '1920x1080' },
  ]);
  expect(planRequest(retry([])).targets).toEqual([small]);
  expect(planRequest(retry([items[36]], { gaps: [] })).targets).toEqual([
    { scene_id: 'desktop-small', viewport_id: '1280x800' },
  ]);
  expect(planRequest(retry([{ ...hidden, id: 'unsupported' }])).body.uncovered).toEqual(['unsupported']);
});
it('拒绝空补拍、非法缺口、伪新增和错误摘要', () => {
  for (const overrides of [
    { gaps: [gap, gap] },
    { gaps: [{ ...gap, scene_id: 'hidden' }] },
    { additions: [applied] },
    { additions: [hidden, hidden] },
    { additions: [{ ...hidden, source: 'ac:2' }] },
    { prior_plan_sha256: '0'.repeat(64) },
  ]) {
    expect(() => planRequest(retry([hidden], overrides))).toThrow();
  }
  expect(() => planRequest(retry([], { gaps: [] }))).toThrow();
});
it('重算摘要仍不能替换旧场景、顺序、覆盖或尺寸', () => {
  const prior = planRequest(request([applied, pinned])).body;
  const [a, p] = prior.scenes;
  for (const scenes of [
    [p, a],
    [a],
    [{ ...a, id: 'columns' }, p],
    [{ ...a, viewports: [{ ...a.viewports[0], width: 1 }] }, p],
    [{ ...a, order: 9 }, p],
  ]) {
    const prior_plan = { scenes, uncovered: [] };
    expect(() =>
      planRequest(
        request([applied, pinned], {
          attempt: 1,
          gaps: [gap],
          additions: [],
          prior_plan,
          prior_plan_sha256: planDigest(prior_plan),
        }),
      ),
    ).toThrow();
  }
});
it('与 Python sort_keys 紧凑 UTF-8 中文摘要一致', () => {
  expect(
    planDigest({
      scenes: [
        {
          id: 'desktop-small',
          title: '小屏桌面',
          region: '项目表格',
          state: '小屏桌面',
          expected: items[36].expected,
          order: 0,
          item_ids: ['desktop-small'],
          viewports: [{ id: '1280x800', width: 1280, height: 800 }],
        },
      ],
      uncovered: [],
    }),
  ).toBe('56cb334cab0784b1b10898312d9507bd85898e3bfbc1528936baf7e906f9e777');
});

it('缺口按计划排序，拒绝含未覆盖项的旧计划', () => {
  const large = { ...gap, viewport_id: '1920x1080' };
  expect(planRequest(retry([], { gaps: [large, gap] })).targets).toEqual([
    small,
    { scene_id: 'applied', viewport_id: '1920x1080' },
  ]);
  const unknown = { ...hidden, id: 'unknown' };
  const old = planRequest(request([applied, unknown]));
  expect(() =>
    planRequest(
      request([applied, unknown], {
        attempt: 1,
        prior_plan: old.body,
        prior_plan_sha256: old.plan_sha256,
        gaps: [gap],
        additions: [],
      }),
    ),
  ).toThrow('旧计划');
});

it('定向列设置与导航的每个计划场景均有处理器', async () => {
  const { scenes: handlers } = await import('../e2e/factory-ui/scenes');
  for (const id of [
    'applied',
    'hidden',
    'applied-hidden',
    'columns',
    'pinned',
    'board-return',
    'library-return',
    'shortcut-return',
    'project-return',
    'bare-refresh',
    'discard',
    'desktop-small',
    'desktop-large',
  ] as const) {
    expect(handlers[id], id).toBeTypeOf('function');
  }
});

it('桌面验收拒绝宽屏末列裁切，以及任一工具或首行单元格被遮挡', async () => {
  const { assertDesktop } = await import('../e2e/factory-ui/navigation');
  const complete = { overflow: 0, controls: [true, true], cells: [true, true, true] };
  expect(() => assertDesktop(complete, false)).not.toThrow();
  const narrow = { ...complete, overflow: 100 };
  expect(() => assertDesktop(narrow, true)).not.toThrow();
  expect(() => assertDesktop(narrow, false)).toThrow();
  for (const small of [true, false]) {
    expect(() => assertDesktop({ ...complete, controls: [false, true] }, small)).toThrow();
    expect(() => assertDesktop({ ...complete, cells: [true, true, false] }, small)).toThrow();
  }
});

it('列宽与挂起场景均注册到浏览器执行器', async () => {
  const { scenes } = await import('../e2e/factory-ui/scenes');
  for (const id of ['width-only', 'layout-only', 'combined', 'pending', 'delayed', 'reset', 'shared-width'] as const)
    expect(scenes[id], id).toBeTypeOf('function');
});

it('刷新逐帧拒绝默认列闪现、遮罩、跳变、消失和帧数不足', async () => {
  const { assertFrames } = await import('../e2e/factory-ui/refresh');
  const cell = { key: 'title', left: 0, right: 300, width: 300, pinned: true, visible: true };
  const grid = { head: [cell], rows: [[cell]] };
  const ready = { tables: [grid], clear: false, visible: true };
  const busy = { tables: [], clear: true, visible: false };
  const before = Array(3).fill(busy);
  const after = Array(5).fill(ready);
  expect(() => assertFrames([grid], before, after, 0)).not.toThrow();
  for (const invalid of [before.slice(1), [busy, ready, ...before], [...before, { ...busy, clear: false }]])
    expect(() => assertFrames([grid], invalid, after, 0)).toThrow();
  expect(() => assertFrames([grid], before, after, 1)).toThrow();
  expect(() => assertFrames([grid], before, [ready, busy, ...after], 2)).toThrow();
  for (const change of [{ width: 302 }, { left: -2 }, { right: 302 }, { key: 'number' }, { pinned: false }]) {
    const jump = { ...ready, tables: [{ ...grid, rows: [[{ ...cell, ...change }]] }] };
    expect(() => assertFrames([grid], before, [jump, ...after], 1)).toThrow();
  }
});

it('冻结标题时标题移至编号之前，保留其他列顺序', async () => {
  const { pinnedKeys } = await import('../e2e/factory-ui/navigation');
  expect(pinnedKeys(['number', 'title', 'status', 'cf:1'])).toEqual(['title', 'number', 'status', 'cf:1']);
});

it('普通硬刷新须请求脚本，裸地址返回单独检查水合错误和首帧', async () => {
  const { assertNavigation } = await import('../e2e/factory-ui/refresh');
  const cell = { key: 'title', left: 10, right: 310, width: 300, pinned: true, visible: true };
  const grid = { head: [cell], rows: [[cell]] };
  const ready = { tables: [grid], clear: false, visible: true };
  const frames = Array(5).fill(ready);
  const flashed = { ...ready, tables: [{ ...grid, head: [{ ...cell, key: 'number' }] }] };
  const bare = { errors: [] as string[], intercepted: null, pending: null, frames, interactive: 0 };
  expect(() => assertNavigation([grid], bare)).not.toThrow();
  expect(() => assertNavigation([grid], { ...bare, errors: ['hydration'] })).toThrow();
  expect(() => assertNavigation([grid], { ...bare, frames: [flashed, ...frames], interactive: 1 })).toThrow();
  expect(() => assertNavigation([grid], { ...bare, intercepted: 0 })).toThrow();
  expect(() => assertNavigation([grid], { ...bare, intercepted: 1 })).not.toThrow();
});

it('真实帧采样排除移出视口、零高度和祖先裁切的列轨', async () => {
  const { sample } = await import('../e2e/factory-ui/refresh');
  const box = { left: 20, right: 40, top: 30, bottom: 50, width: 20 };
  const clip = {
    clientLeft: 1,
    clientTop: 1,
    clientWidth: 100,
    clientHeight: 80,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  const cell = {
    dataset: { colKey: 'title' },
    checkVisibility: () => true,
    parentElement: clip,
    getBoundingClientRect: () => box,
  };
  const table = { querySelector: () => ({ querySelectorAll: () => [cell] }), querySelectorAll: () => [] };
  const win = {
    innerWidth: 1280,
    innerHeight: 800,
    document: { querySelectorAll: () => [table], querySelector: () => null },
    getComputedStyle: () => ({ overflowX: 'hidden', overflowY: 'auto' }),
  } as unknown as Window;
  expect(sample(win).visible).toBe(true);
  clip.clientHeight = 29;
  expect(sample(win).visible).toBe(false);
  clip.clientHeight = 1000;
  clip.clientWidth = 19;
  expect(sample(win).visible).toBe(false);
  clip.clientWidth = 2000;
  box.bottom = 30;
  expect(sample(win).visible).toBe(false);
  box.top = 800;
  box.bottom = 820;
  expect(sample(win).visible).toBe(false);
  box.top = 30;
  box.bottom = 50;
  box.left = 1280;
  box.right = 1300;
  expect(sample(win).visible).toBe(false);
});

it('每项和合并场景可独立分派，未知场景在打开浏览器前拒绝', async () => {
  const { scenes, runSlot } = await import('../e2e/factory-ui/scenes');
  expect(Object.keys(scenes).sort()).toEqual([...items.map((i) => i.id), 'applied-hidden'].sort());
  for (const handler of Object.values(scenes)) expect(handler).toBeTypeOf('function');
  await expect(runSlot({} as never, {} as never, { ...small, scene_id: 'constructor' })).rejects.toThrow('未注册场景');
});

it('宽度证据只滚动项目列超出可视右边界的距离，扣除冻结操作列', async () => {
  const { revealWidth } = await import('../e2e/factory-ui/refresh');
  for (const [width, sticky, distance] of [
    [1150, false, 50],
    [1150, true, 98],
    [1600, false, 0],
  ] as const) {
    const action = { getBoundingClientRect: () => ({ left: 80 + width - 48 }) };
    const scroller = {
      ownerDocument: {
        defaultView: { innerWidth: 1920, getComputedStyle: () => ({ position: sticky ? 'sticky' : 'static' }) },
      },
      clientWidth: width,
      clientLeft: 0,
      scrollLeft: 0,
      getBoundingClientRect: () => ({ left: 80 }),
      querySelectorAll: () => [action],
    };
    revealWidth({ closest: () => scroller, getBoundingClientRect: () => ({ right: 1280 }) } as unknown as HTMLElement);
    expect(scroller.scrollLeft).toBe(distance);
  }
});

it('关键文本中点可见但左右被遮挡时拒绝取证', async () => {
  const { clearText } = await import('../e2e/factory-ui/interactions');
  const el = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 20 }),
    checkVisibility: () => true,
    contains: Boolean,
    ownerDocument: { elementFromPoint: (x: number): boolean => x === 50 },
  };
  expect(clearText(el as unknown as HTMLElement)).toBe(false);
  el.ownerDocument.elementFromPoint = () => true;
  expect(clearText(el as unknown as HTMLElement)).toBe(true);
});

it('逐帧检查单列闪烁，同时允许基线中视口外的列', async () => {
  const { sample, assertFrames } = await import('../e2e/factory-ui/refresh');
  let hidden = false;
  const cells = ['title', 'status', 'priority'].map((colKey, i) => ({
    dataset: { colKey },
    checkVisibility: () => i !== 1 || !hidden,
    getBoundingClientRect: () => ({ left: i * 100, right: i * 100 + 100, width: 100, top: 20, bottom: 40 }),
  }));
  const table = { querySelector: () => ({ querySelectorAll: () => cells }), querySelectorAll: () => [] };
  const win = {
    innerWidth: 200,
    innerHeight: 800,
    document: { querySelectorAll: () => [table], querySelector: () => null },
    getComputedStyle: () => ({}),
  } as unknown as Window;
  const ready = sample(win);
  const frames = Array(5).fill(ready);
  expect(() => assertFrames(ready.tables, null, frames, 0)).not.toThrow();
  hidden = true;
  expect(() => assertFrames(ready.tables, null, [sample(win), ...frames], 1)).toThrow(/可见性/);
});

it('挂起前无布局帧可跳过，布局首帧的遮罩不能跳过', async () => {
  const { assertFrames, sample } = await import('../e2e/factory-ui/refresh');
  const pending = { tables: [], visible: false, clear: true };
  const before = sample({ document: { querySelectorAll: () => [], querySelector: () => null } } as unknown as Window);
  const ready = {
    tables: [{ head: [{ key: 'title', width: 100, left: 0, right: 100, pinned: false, visible: true }], rows: [] }],
    visible: true,
    clear: false,
  };
  const check = (first: typeof before) =>
    assertFrames(ready.tables, [before, first, pending, pending, pending], Array(5).fill(ready), 0);
  expect(() => check(pending)).not.toThrow();
  expect(() => check({ ...pending, clear: false })).toThrow(/遮挡/);
});

it('排序场景让普通任务与紧急排查的状态顺序和优先级顺序相反', async () => {
  const statuses: Record<string, string> = { 普通: 'todo' };
  const stop = Error('造数完成');
  vi.doMock('../e2e/factory-ui/layout', () => ({
    seedLayout: async () => ({ project: { id: 'p' }, key: 'cf:1', rows: [{ title: '普通', statusId: 'todo' }] }),
    applyLayout: async () => {
      throw stop;
    },
  }));
  vi.doMock('../../src/server/work-items/commands', () => ({
    editItem: async (...args: unknown[]) => {
      statuses.普通 = (args[4] as { statusId?: string }).statusId ?? statuses.普通;
    },
    createItem: async (_actor: unknown, _project: unknown, item: { title: string; statusId: string }) => {
      statuses[item.title] = item.statusId;
      return item;
    },
  }));
  try {
    vi.resetModules();
    const { interactionsScene } = await import('../e2e/factory-ui/interactions');
    const ctx = { getStatuses: async () => [{ category: 'started', id: 'doing' }] };
    await expect(interactionsScene(ctx as never, {} as never, 'sorted', async () => Buffer.alloc(0))).rejects.toBe(
      stop,
    );
    expect(statuses).toEqual({ 普通: 'doing', 紧急排查: 'todo', 紧急复核: 'doing' });
  } finally {
    vi.doUnmock('../e2e/factory-ui/layout');
    vi.doUnmock('../../src/server/work-items/commands');
    vi.resetModules();
  }
});
