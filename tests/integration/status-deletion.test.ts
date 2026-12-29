import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { db } from '@/server/db';
import { defaultView, queryTable } from '@/server/views/queries';
import { listViews, saveView } from '@/server/views/preferences';
import { archiveItem, createItem, editItem, getItem } from '@/server/work-items/commands';
import {
  deleteStatus,
  listStatuses,
  reorderStatus,
  reorderStatuses,
  saveStatus,
  setStatusEnabled,
} from '@/server/work-items/settings';
import { saveWorkflowTemplate } from '@/server/work-items/templates';
import { getProjectWorkflowConfig, saveWorkflowRules, setTypeDefaultStatus } from '@/server/work-items/workflows';
import { DomainError, type Id } from '@/shared/contracts';
import { assertDatabaseInvariants } from '../support/db-invariants';
import { BACKLOG_SCOPE, createIntegrationEnv, expectDomainError, type UserActor } from '../support/integration-env';

describe('安全删除流程状态与折叠感知重排', () => {
  let env: Awaited<ReturnType<typeof createIntegrationEnv>>;
  let actor: UserActor;

  beforeAll(async () => {
    env = await createIntegrationEnv({
      login: 'status-del-root',
      displayName: '状态删除管理员',
      password: 'Status deletion test 2026!',
    });
    actor = env.actor;
  });

  afterAll(async () => {
    await env?.cleanup();
  });

  async function seedProject(code: string) {
    const project = await env.makeProject({ code, name: `项目-${code}` });
    const statuses = await env.getStatuses(project.id);
    return { p: project.id, ...statuses };
  }

  test('deletes_unused_enabled_and_disabled_statuses_and_isolates_duplicate_names', async () => {
    const { p } = await seedProject('DEL1');
    const usedDup = await saveStatus(actor, p, { name: '待测试', category: 'started' });
    const unusedDup = await saveStatus(actor, p, { name: '待测试', category: 'started' });
    const unusedDisabled = await saveStatus(actor, p, { name: '历史废弃态', category: 'started' });
    await setStatusEnabled(actor, p, unusedDisabled.id, false);

    const activeTask = await createItem(actor, p, {
      title: '占用同名状态的任务',
      scope: BACKLOG_SCOPE,
      statusId: usedDup.id,
    });

    // 直接删除未使用的启用状态（无需先停用），同时验证大写 UUID 规范化
    const deletedEnabled = await deleteStatus(actor, p, unusedDup.id.toUpperCase());
    expect(deletedEnabled).toEqual({ id: unusedDup.id, name: '待测试' });

    // 删除未使用的已停用状态
    const deletedDisabled = await deleteStatus(actor, p, unusedDisabled.id);
    expect(deletedDisabled).toEqual({ id: unusedDisabled.id, name: '历史废弃态' });

    const remaining = await listStatuses(actor, p);
    expect(remaining.map((s) => s.id)).not.toContain(unusedDup.id);
    expect(remaining.map((s) => s.id)).not.toContain(unusedDisabled.id);
    expect(remaining.find((s) => s.id === usedDup.id)?.name).toBe('待测试');

    const persistedItem = await getItem(actor, p, activeTask.id);
    expect(persistedItem.statusId).toBe(usedDup.id);

    await assertDatabaseInvariants();
  });

  test('rejects_statuses_referenced_by_active_archived_or_historical_event_snapshots', async () => {
    const { p, unstarted: open, started: doing } = await seedProject('DEL2');

    // 1. 活跃工作项引用
    const activeStatus = await saveStatus(actor, p, { name: '活跃占用态', category: 'started' });
    await createItem(actor, p, { title: '活跃任务', scope: BACKLOG_SCOPE, statusId: activeStatus.id });
    await expectDomainError(deleteStatus(actor, p, activeStatus.id), 'conflict', '仍有活跃工作项使用');
    await expectDomainError(deleteStatus(actor, p, activeStatus.id), 'conflict', '转移到其他状态');
    // 原有停用保护在活跃工作项存在时仍应拒绝
    await expectDomainError(setStatusEnabled(actor, p, activeStatus.id, false), 'conflict');

    // 2. 归档工作项引用（启用态 vs 已停用态）
    const archivedStatus = await saveStatus(actor, p, { name: '归档占用态', category: 'started' });
    const toArchive = await createItem(actor, p, {
      title: '归档任务',
      scope: BACKLOG_SCOPE,
      statusId: archivedStatus.id,
    });
    await archiveItem(actor, p, toArchive.id, toArchive.version);
    await expectDomainError(deleteStatus(actor, p, archivedStatus.id), 'conflict', '停用状态');

    // 原有停用操作在仅有归档/历史引用时应继续允许
    await setStatusEnabled(actor, p, archivedStatus.id, false);
    await expectDomainError(deleteStatus(actor, p, archivedStatus.id), 'conflict', '保留其停用状态');

    // 3. 工作项曾处于某状态但已迁出（work_items 中 0 条持有，仅 work_item_events 历史快照包含）
    const movedOutStatus = await saveStatus(actor, p, { name: '曾途经状态', category: 'started' });
    const movedItem = await createItem(actor, p, {
      title: '迁出任务',
      scope: BACKLOG_SCOPE,
      statusId: movedOutStatus.id,
    });
    await editItem(actor, p, movedItem.id, movedItem.version, { statusId: doing.id });
    const currentCount = await db.query<{ cnt: string }>(
      'select count(*)::text as cnt from work_items where project_id=$1 and status_id=$2',
      [p, movedOutStatus.id],
    );
    expect(Number(currentCount.rows[0]?.cnt)).toBe(0);

    await expectDomainError(deleteStatus(actor, p, movedOutStatus.id), 'conflict', '停用状态');
    await setStatusEnabled(actor, p, movedOutStatus.id, false);
    await expectDomainError(deleteStatus(actor, p, movedOutStatus.id), 'conflict', '保留其停用状态');

    // 独立验证仅 before_snapshot 命中与仅 after_snapshot 命中（含大小写差异）
    const beforeOnlyStatus = await saveStatus(actor, p, { name: '仅前快照引用', category: 'started' });
    const afterOnlyStatus = await saveStatus(actor, p, { name: '仅后快照引用', category: 'started' });
    const anchorItem = await createItem(actor, p, {
      title: '快照锚点任务',
      scope: BACKLOG_SCOPE,
      statusId: open.id,
    });
    await db.query(
      `insert into work_item_events(id,project_id,item_id,actor_id,change_id,kind,occurred_at,before_snapshot,after_snapshot)
       values ($1,$2,$3,$4,$5,'status',clock_timestamp(),$6::jsonb,$7::jsonb)`,
      [
        randomUUID(),
        p,
        anchorItem.id,
        actor.userId,
        randomUUID(),
        JSON.stringify({ statusId: beforeOnlyStatus.id.toUpperCase() }),
        JSON.stringify({ statusId: open.id }),
      ],
    );
    await db.query(
      `insert into work_item_events(id,project_id,item_id,actor_id,change_id,kind,occurred_at,before_snapshot,after_snapshot)
       values ($1,$2,$3,$4,$5,'status',clock_timestamp(),$6::jsonb,$7::jsonb)`,
      [
        randomUUID(),
        p,
        anchorItem.id,
        actor.userId,
        randomUUID(),
        JSON.stringify({ statusId: open.id }),
        JSON.stringify({ statusId: afterOnlyStatus.id.toUpperCase() }),
      ],
    );
    await expectDomainError(deleteStatus(actor, p, beforeOnlyStatus.id), 'conflict', '停用状态');
    await expectDomainError(deleteStatus(actor, p, afterOnlyStatus.id), 'conflict', '停用状态');

    await assertDatabaseInvariants();
  });

  test('protects_type_defaults_legacy_default_and_category_floor_with_full_rollback', async () => {
    const { p, unstarted: open, completed: done } = await seedProject('DEL3');

    // task 默认（同时也是 legacy is_default）不可删
    await expectDomainError(deleteStatus(actor, p, open.id), 'conflict', '默认状态');

    // 为 requirement 和 defect 分别指定独立默认状态，验证 project_type_defaults 保护
    const reqDefault = await saveStatus(actor, p, {
      name: '需求待评审',
      category: 'unstarted',
      applicableTypes: ['requirement'],
    });
    const defectDefault = await saveStatus(actor, p, {
      name: '缺陷待确认',
      category: 'unstarted',
      applicableTypes: ['defect'],
    });
    await setTypeDefaultStatus(actor, p, 'requirement', reqDefault.id);
    await setTypeDefaultStatus(actor, p, 'defect', defectDefault.id);

    await expectDomainError(deleteStatus(actor, p, reqDefault.id), 'conflict', '默认状态');
    await expectDomainError(deleteStatus(actor, p, defectDefault.id), 'conflict', '默认状态');

    // 在非受限规则下为最后一个 completed 状态写入残留边，删除时因底线校验失败须整体回滚（状态与边均保留）
    await saveWorkflowRules(actor, p, 'task', {
      enforceTransitions: false,
      transitions: [{ fromStatusId: open.id, toStatusId: done.id }],
    });
    await expectDomainError(deleteStatus(actor, p, done.id), 'conflict', '至少保留一个启用状态');

    const remainingStatuses = await listStatuses(actor, p);
    expect(remainingStatuses.some((s) => s.id === done.id)).toBe(true);
    const { rows: remainingEdges } = await db.query<{ from_status_id: Id; to_status_id: Id }>(
      'select from_status_id, to_status_id from status_transitions where project_id=$1 and item_type=$2',
      [p, 'task'],
    );
    expect(remainingEdges).toEqual([{ from_status_id: open.id, to_status_id: done.id }]);

    await assertDatabaseInvariants();
  });

  test('blocks_active_enforced_transitions_and_cleans_only_target_residual_edges', async () => {
    const { p, unstarted: open, started: doing, completed: done } = await seedProject('DEL4');
    const { p: otherProject, unstarted: otherOpen, started: otherDoing } = await seedProject('DEL4B');

    const incomingTarget = await saveStatus(actor, p, { name: '受限入边态', category: 'started' });
    const outgoingTarget = await saveStatus(actor, p, { name: '受限出边态', category: 'started' });
    const nonEnforcedTarget = await saveStatus(actor, p, { name: '非受限残留态', category: 'started' });
    const disabledEnforcedTarget = await saveStatus(actor, p, { name: '停用残留态', category: 'started' });

    // 其他项目的流转规则用于验证隔离性
    await saveWorkflowRules(actor, otherProject, 'task', {
      enforceTransitions: true,
      transitions: [{ fromStatusId: otherOpen.id, toStatusId: otherDoing.id }],
    });

    // 为 requirement 开启受限流转：incomingTarget 仅有入边，outgoingTarget 仅有出边
    await saveWorkflowRules(actor, p, 'requirement', {
      enforceTransitions: true,
      transitions: [
        { fromStatusId: open.id, toStatusId: incomingTarget.id },
        { fromStatusId: outgoingTarget.id, toStatusId: done.id },
        { fromStatusId: open.id, toStatusId: doing.id },
        { fromStatusId: open.id, toStatusId: disabledEnforcedTarget.id },
      ],
    });
    // 为 defect 保存非受限残留边
    await saveWorkflowRules(actor, p, 'defect', {
      enforceTransitions: false,
      transitions: [
        { fromStatusId: open.id, toStatusId: nonEnforcedTarget.id },
        { fromStatusId: nonEnforcedTarget.id, toStatusId: done.id },
        { fromStatusId: open.id, toStatusId: doing.id },
      ],
    });
    // 保存一份工作流模板用于验证模板不受影响
    const tpl = await saveWorkflowTemplate(actor, p, { name: '删除前后不变模板' });

    // 1. 受限入边与受限出边均被拒绝且提示包含类型名「需求」
    await expectDomainError(deleteStatus(actor, p, incomingTarget.id), 'conflict', '需求');
    await expectDomainError(deleteStatus(actor, p, outgoingTarget.id), 'conflict', '需求');

    // 2. 删除非受限残留边关联的启用状态 -> 仅清理该状态的边
    await deleteStatus(actor, p, nonEnforcedTarget.id);

    // 3. 将 disabledEnforcedTarget 停用（其在 status_transitions 中仍有受限流转残留边）后删除 -> 放行并仅清理其残留边
    await setStatusEnabled(actor, p, disabledEnforcedTarget.id, false);
    await deleteStatus(actor, p, disabledEnforcedTarget.id);

    const { rows: leftEdges } = await db.query<{
      item_type: string;
      from_status_id: Id;
      to_status_id: Id;
    }>(
      'select item_type, from_status_id, to_status_id from status_transitions where project_id=$1 order by item_type, from_status_id, to_status_id',
      [p],
    );
    expect(leftEdges).not.toContainEqual(expect.objectContaining({ from_status_id: nonEnforcedTarget.id }));
    expect(leftEdges).not.toContainEqual(expect.objectContaining({ to_status_id: nonEnforcedTarget.id }));
    expect(leftEdges).not.toContainEqual(expect.objectContaining({ to_status_id: disabledEnforcedTarget.id }));
    expect(leftEdges).toContainEqual({ item_type: 'requirement', from_status_id: open.id, to_status_id: doing.id });
    expect(leftEdges).toContainEqual({ item_type: 'defect', from_status_id: open.id, to_status_id: doing.id });

    // project_workflow_rules、workflow_templates 与其他项目流转规则完好无损
    const config = await getProjectWorkflowConfig(actor, p);
    expect(config.rules.requirement).toBe(true);
    expect(config.rules.defect).toBe(false);
    const { rowCount: tplCount } = await db.query('select 1 from workflow_templates where id=$1', [tpl.id]);
    expect(tplCount).toBe(1);
    const { rows: otherEdges } = await db.query('select 1 from status_transitions where project_id=$1', [otherProject]);
    expect(otherEdges).toHaveLength(1);

    await assertDatabaseInvariants();
  });

  test('preserves_saved_views_without_expanding_empty_results_or_mutating_private_views', async () => {
    const { p, unstarted: open } = await seedProject('DEL5');
    const member = await env.createReadyUser('status-del-member', '普通成员', { projectId: p, role: 'member' });

    const unused = await saveStatus(actor, p, { name: '待删除筛选态', category: 'started' });
    const openItem = await createItem(actor, p, {
      title: '未开始基准项',
      scope: BACKLOG_SCOPE,
      statusId: open.id,
    });

    const teamView = await saveView(actor, p, {
      name: '团队已删状态视图',
      kind: 'team',
      config: { ...defaultView, filters: { statusIds: [unused.id] } },
    });
    const privateView = await saveView(member.actor, p, {
      name: '成员个人已删状态视图',
      kind: 'personal',
      config: { ...defaultView, filters: { statusIds: [unused.id] } },
    });
    const combinedView = await saveView(actor, p, {
      name: '混合状态视图',
      kind: 'team',
      config: { ...defaultView, filters: { statusIds: [unused.id, open.id] } },
    });

    await deleteStatus(actor, p, unused.id);

    // 视图配置原样保留，不篡改团队或他人私有视图
    const adminViews = await listViews(actor, p);
    expect(adminViews.find((v) => v.id === teamView.id)?.config.filters.statusIds).toEqual([unused.id]);
    expect(adminViews.find((v) => v.id === combinedView.id)?.config.filters.statusIds).toEqual([unused.id, open.id]);
    const memberViews = await listViews(member.actor, p);
    expect(memberViews.find((v) => v.id === privateView.id)?.config.filters.statusIds).toEqual([unused.id]);

    // 仅含已删除状态 ID 的视图必须返回 0 条结果，绝不放宽为全量
    const emptyRes = await queryTable(actor, p, BACKLOG_SCOPE, {
      config: { ...defaultView, filters: { statusIds: [unused.id] } },
    });
    expect(emptyRes.kind).toBe('flat');
    if (emptyRes.kind === 'flat') {
      expect(emptyRes.items).toEqual([]);
    }

    // 混合筛选仅命中仍然有效的 open 状态工作项
    const combinedRes = await queryTable(actor, p, BACKLOG_SCOPE, {
      config: { ...defaultView, filters: { statusIds: [unused.id, open.id] } },
    });
    expect(combinedRes.kind).toBe('flat');
    if (combinedRes.kind === 'flat') {
      expect(combinedRes.items.map((item) => item.id)).toEqual([openItem.id]);
    }

    await assertDatabaseInvariants();
  });

  test('enforces_cross_project_concurrency_and_duplicate_delete_atomicity', async () => {
    const { p: p1 } = await seedProject('DEL6A');
    const { p: p2 } = await seedProject('DEL6B');

    const foreignStatus = await saveStatus(actor, p2, { name: '外部项目状态', category: 'started' });
    await expectDomainError(deleteStatus(actor, p1, foreignStatus.id), 'not_found');

    // 重复并发删除同一状态：恰好 1 次成功、1 次 not_found
    const dupTarget = await saveStatus(actor, p1, { name: '并发重复删', category: 'started' });
    const dupResults = await Promise.allSettled([
      deleteStatus(actor, p1, dupTarget.id),
      deleteStatus(actor, p1, dupTarget.id),
    ]);
    const dupFulfilled = dupResults.filter((r) => r.status === 'fulfilled');
    const dupRejected = dupResults.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(dupFulfilled).toHaveLength(1);
    expect(dupRejected).toHaveLength(1);
    expect(dupRejected[0].reason).toBeInstanceOf(DomainError);
    expect((dupRejected[0].reason as DomainError).code).toBe('not_found');

    // 删除状态与并发创建引用该状态的工作项竞争：串行化，绝不同时成功，无部分写入
    const raceTarget = await saveStatus(actor, p1, { name: '并发竞争删', category: 'started' });
    const [delResult, createResult] = await Promise.allSettled([
      deleteStatus(actor, p1, raceTarget.id),
      createItem(actor, p1, { title: '并发项', scope: BACKLOG_SCOPE, statusId: raceTarget.id }),
    ]);
    const bothSucceeded = delResult.status === 'fulfilled' && createResult.status === 'fulfilled';
    expect(bothSucceeded).toBe(false);
    if (delResult.status === 'fulfilled') {
      expect(createResult.status).toBe('rejected');
      expect((createResult as PromiseRejectedResult).reason).toBeInstanceOf(DomainError);
    } else {
      expect(createResult.status).toBe('fulfilled');
      expect((delResult.reason as DomainError).code).toBe('conflict');
    }

    await assertDatabaseInvariants();
  });

  test('reorders_enabled_status_across_interleaved_disabled_statuses', async () => {
    const { p, unstarted: e1, started: e2, completed: e3 } = await seedProject('DEL7');
    const d0 = await saveStatus(actor, p, { name: '前置已停用', category: 'started' });
    const d1 = await saveStatus(actor, p, { name: '中间已停用', category: 'started' });
    const d2 = await saveStatus(actor, p, { name: '尾部已停用', category: 'started' });
    await setStatusEnabled(actor, p, d0.id, false);
    await setStatusEnabled(actor, p, d1.id, false);
    await setStatusEnabled(actor, p, d2.id, false);

    // 排列为 [D0(disabled), E1, D1(disabled), E2, E3, D2(disabled)]
    await reorderStatuses(actor, p, [d0.id, e1.id, d1.id, e2.id, e3.id, d2.id]);

    // E1 前方仅有已停用的 D0，上移应为 no-op
    const beforeNoop = (await listStatuses(actor, p)).map((s) => s.id);
    await reorderStatus(actor, p, e1.id, 'up');
    expect((await listStatuses(actor, p)).map((s) => s.id)).toEqual(beforeNoop);

    // E3 后方仅有已停用的 D2，下移应为 no-op
    await reorderStatus(actor, p, e3.id, 'down');
    expect((await listStatuses(actor, p)).map((s) => s.id)).toEqual(beforeNoop);

    // E2 上移应跳过中间的 D1，直接与 E1 交换，立即在启用序列中排在 E1 之前
    await reorderStatus(actor, p, e2.id, 'up');
    const enabledAfterUp = (await listStatuses(actor, p)).filter((s) => s.enabled).map((s) => s.id);
    expect(enabledAfterUp).toEqual([e2.id, e1.id, e3.id]);

    // E2 再下移应跳过中间的 D1，回到 E1 之后
    await reorderStatus(actor, p, e2.id, 'down');
    const enabledAfterDown = (await listStatuses(actor, p)).filter((s) => s.enabled).map((s) => s.id);
    expect(enabledAfterDown).toEqual([e1.id, e2.id, e3.id]);

    await assertDatabaseInvariants();
  });
});
