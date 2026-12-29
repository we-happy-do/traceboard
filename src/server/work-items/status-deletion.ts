import { DomainError, idSchema, itemTypeSchema, parse, type Actor, type Id, type ItemType } from '@/shared/contracts';
import { withProjectWriteTx } from '../projects/access';
import type { Status } from './types';
import { assertWorkflowInvariants } from './workflow-invariants';

const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  task: '任务',
  requirement: '需求',
  defect: '缺陷',
};

const statusColumns =
  'id,name,category,color,position,enabled,is_default as "isDefault",applicable_types as "applicableTypes"';

type StatusRefFlags = {
  hasActiveItems: boolean;
  hasArchivedItems: boolean;
  hasEventRefs: boolean;
};

/** 永久删除项目内未被引用且不破坏工作流不变量的流程状态。 */
export async function deleteStatus(actor: Actor, projectId: Id, id: Id): Promise<{ id: Id; name: string }> {
  return withProjectWriteTx(actor, projectId, 'admin', async (client) => {
    const statusId = parse(idSchema, id).toLowerCase();
    const {
      rows: [row],
    } = await client.query<Status>(`select ${statusColumns} from statuses where project_id=$1 and id=$2`, [
      projectId,
      statusId,
    ]);
    if (!row) {
      throw new DomainError('not_found', '状态不存在或已被删除');
    }

    const typeDefaults = await client.query<{ item_type: ItemType }>(
      'select item_type from project_type_defaults where project_id=$1 and status_id=$2 limit 1',
      [projectId, statusId],
    );
    if (row.isDefault || typeDefaults.rowCount) {
      throw new DomainError(
        'conflict',
        '该状态当前为默认状态，无法删除。请先在工作流规则中为对应类型切换其他默认状态后再删除。',
      );
    }

    const {
      rows: [refs],
    } = await client.query<StatusRefFlags>(
      `select
        exists (
          select 1 from work_items where project_id=$1 and status_id=$2::uuid and archived_at is null
        ) as "hasActiveItems",
        exists (
          select 1 from work_items where project_id=$1 and status_id=$2::uuid and archived_at is not null
        ) as "hasArchivedItems",
        exists (
          select 1 from work_item_events
          where project_id=$1
            and (lower(before_snapshot->>'statusId')=$2::text or lower(after_snapshot->>'statusId')=$2::text)
        ) as "hasEventRefs"`,
      [projectId, statusId],
    );

    if (refs?.hasActiveItems) {
      throw new DomainError(
        'conflict',
        '该状态仍有活跃工作项使用，无法永久删除；如需停用，请先将相关工作项转移到其他状态后再停用。',
      );
    }

    if (refs?.hasArchivedItems || refs?.hasEventRefs) {
      throw new DomainError(
        'conflict',
        row.enabled
          ? '该状态已被归档工作项或历史变更记录引用，无法永久删除；可改为「停用状态」将其收起，同时保留历史统计与归档恢复能力。'
          : '该状态已被归档工作项或历史变更记录引用，无法永久删除；请保留其停用状态以维持归档恢复与历史统计准确。',
      );
    }

    const enforcedEdges = await client.query<{ itemType: ItemType }>(
      `select distinct e.item_type as "itemType"
       from status_transitions e
       join project_workflow_rules r
         on r.project_id = e.project_id
        and r.item_type = e.item_type
        and r.enforce_transitions = true
       join statuses f
         on f.project_id = e.project_id
        and f.id = e.from_status_id
        and f.enabled
        and e.item_type = any(f.applicable_types)
       join statuses t
         on t.project_id = e.project_id
        and t.id = e.to_status_id
        and t.enabled
        and e.item_type = any(t.applicable_types)
       where e.project_id = $1
         and (e.from_status_id = $2 or e.to_status_id = $2)`,
      [projectId, statusId],
    );

    if (enforcedEdges.rows.length > 0) {
      const order = itemTypeSchema.options;
      const typeNames = enforcedEdges.rows
        .map((edge) => edge.itemType)
        .sort((a, b) => order.indexOf(a) - order.indexOf(b))
        .map((type) => ITEM_TYPE_LABELS[type])
        .join('、');
      throw new DomainError(
        'conflict',
        `该状态参与「${typeNames}」当前生效的受限流转规则，无法删除。请先在「工作流与审计」中调整对应类型的流转规则后再删除。`,
      );
    }

    await client.query(
      'delete from status_transitions where project_id=$1 and (from_status_id=$2 or to_status_id=$2)',
      [projectId, statusId],
    );
    const deleted = await client.query('delete from statuses where project_id=$1 and id=$2', [projectId, statusId]);
    if (!deleted.rowCount) {
      throw new DomainError('not_found', '状态不存在或已被删除');
    }

    await assertWorkflowInvariants(client, projectId);
    return { id: row.id, name: row.name };
  });
}
