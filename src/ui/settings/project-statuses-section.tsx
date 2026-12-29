'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import { changeSettings, manageProjectStatus } from '@/actions/project';
import { deleteStatusAction } from '@/actions/project-workflows';
import { cn } from '@/lib/utils';
import { itemTypeSchema, statusCategorySchema, type Id, type ItemType } from '@/shared/contracts';
import { englishError } from '@/shared/i18n/errors';
import { statusLabel } from '@/shared/i18n/status';
import { hasOrderChanged, mergeStatusOrder, reorderItemsByIds } from '@/shared/status-order';
import type { Status } from '@/shared/work-item-types';
import type { ProjectWorkflowConfig } from '@/shared/workflow-helpers';
import { useLocale } from '@/ui/i18n/locale-context';
import * as ms from '@/ui/management/styles';
import { ConfirmDialog } from '@/ui/settings/confirm-action-button';
import { PendingSubmitButton } from '@/ui/settings/pending-submit-button';
import {
  SettingsActionForm,
  SettingsSectionProvider,
  useSettingsSectionReportError,
} from '@/ui/settings/settings-action-form';
import { StatusNameInput, StatusRowActions } from '@/ui/settings/settings-row-actions';
import { getTypeLabels } from '@/ui/table/config';
import { SortableHandle, SortableList, SortableRow } from '@/ui/workspace/sortable-list';
import { StatusColorPicker } from '@/ui/workspace/status-color-picker';
import { resolveStatusColor } from '@/ui/workspace/status-colors';
import { StatusTypeFields } from '@/ui/workspace/status-type-fields';
import * as ws from '@/ui/workspace/styles';
import { notifySuccess } from '@/ui/workspace/toast';

const categoryNameKeys = {
  unstarted: 'set.wf.catUnstarted',
  started: 'set.wf.catStarted',
  completed: 'set.wf.catCompleted',
} as const;

type ProjectStatusesSectionProps = {
  projectId: Id;
  statuses: Status[];
  workflow: ProjectWorkflowConfig;
  selectedType?: ItemType;
  projectArchived: boolean;
};

function ProjectStatusesSectionBody({
  projectId,
  allStatuses,
  enabledStatuses,
  disabledStatuses,
  workflow,
  selectedType,
  projectArchived,
}: Omit<ProjectStatusesSectionProps, 'statuses'> & {
  allStatuses: Status[];
  enabledStatuses: Status[];
  disabledStatuses: Status[];
}) {
  const { locale, t } = useLocale();
  const router = useRouter();
  const reportError = useSettingsSectionReportError();
  const disabledListId = useId();
  const typeLabels = getTypeLabels(locale);
  const filterKey = selectedType ?? 'all';
  const [expandedFilterKey, setExpandedFilterKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Status | null>(null);
  const [deleting, startDelete] = useTransition();
  const [optimisticOrder, setOptimisticOrder] = useState<{ baseKey: string; ids: string[] } | null>(null);
  const [reordering, setReordering] = useState(false);
  const reorderingRef = useRef(false);
  const pendingFocusStatusIdRef = useRef<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const serverEnabledKey = enabledStatuses.map((s) => s.id).join('|');
  if (optimisticOrder && optimisticOrder.baseKey !== serverEnabledKey) {
    setOptimisticOrder(null);
  }
  const displayEnabledStatuses = useMemo(() => {
    if (!optimisticOrder || optimisticOrder.baseKey !== serverEnabledKey) {
      return enabledStatuses;
    }
    return reorderItemsByIds(enabledStatuses, optimisticOrder.ids, (s) => s.id);
  }, [enabledStatuses, optimisticOrder, serverEnabledKey]);

  useEffect(() => {
    if (reordering || !pendingFocusStatusIdRef.current) return;
    const targetId = pendingFocusStatusIdRef.current;
    pendingFocusStatusIdRef.current = null;
    const root = containerRef.current;
    if (!root) return;
    const active = document.activeElement;
    const isStatusHandle =
      active instanceof HTMLElement &&
      active.dataset.testid?.startsWith('status-drag-') === true &&
      root.contains(active);
    const focusStillUnclaimed =
      active === null || active === document.body || active === document.documentElement || isStatusHandle;
    if (!focusStillUnclaimed) return;
    const handle = root.querySelector<HTMLButtonElement>(`[data-testid="status-drag-${targetId}"]`);
    if (handle && !handle.disabled) {
      handle.focus({ preventScroll: true });
    }
  }, [reordering, displayEnabledStatuses]);

  const showDisabled = expandedFilterKey === filterKey;
  const action = (operation: string, id?: string) => (fd: FormData) => changeSettings(projectId, operation, id, fd);

  async function handleStatusReorder(nextEnabledIds: string[], activeId: string) {
    if (reorderingRef.current || projectArchived || selectedType) return;
    const currentAllIds = allStatuses.map((s) => s.id);
    const merged = mergeStatusOrder(currentAllIds, nextEnabledIds);
    if (!merged || !hasOrderChanged(currentAllIds, merged)) return;

    pendingFocusStatusIdRef.current = activeId;
    setOptimisticOrder({ baseKey: serverEnabledKey, ids: nextEnabledIds });
    reorderingRef.current = true;
    setReordering(true);

    try {
      const res = await manageProjectStatus(projectId, { kind: 'reorder-all', orderedIds: merged });
      if (!res.ok) {
        setOptimisticOrder(null);
        reportError(locale === 'en' ? englishError(res.error) : res.error);
        return;
      }
      reportError(null);
      router.refresh();
    } catch {
      setOptimisticOrder(null);
      reportError(t('set.row.reorderFailed'));
    } finally {
      reorderingRef.current = false;
      setReordering(false);
    }
  }

  const statusById = new Map(allStatuses.map((s) => [s.id, s]));
  const activeTransitionTypes =
    deleteTarget && deleteTarget.enabled
      ? itemTypeSchema.options.filter(
          (type) =>
            workflow.rules[type] &&
            deleteTarget.applicableTypes.includes(type) &&
            workflow.transitions.some((e) => {
              if (e.itemType !== type) return false;
              if (e.fromStatusId !== deleteTarget.id && e.toStatusId !== deleteTarget.id) return false;
              const fromStatus = statusById.get(e.fromStatusId);
              const toStatus = statusById.get(e.toStatusId);
              return Boolean(
                fromStatus?.enabled &&
                fromStatus.applicableTypes.includes(type) &&
                toStatus?.enabled &&
                toStatus.applicableTypes.includes(type),
              );
            }),
        )
      : [];
  const joinTypes = (types: readonly ItemType[]) => types.map((ty) => typeLabels[ty]).join(t('set.wf.listSep'));

  function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    startDelete(async () => {
      reportError(null);
      try {
        const res = await deleteStatusAction(projectId, target.id);
        setDeleteTarget(null);
        if (!res.ok) {
          reportError(locale === 'en' ? englishError(res.error) : res.error);
          return;
        }
        notifySuccess(t('set.row.statusDeleted', { name: statusLabel(res.data.name, t) }));
        router.refresh();
      } catch {
        setDeleteTarget(null);
        reportError(t('set.page.errGeneric'));
      }
    });
  }

  function renderStatusRowContent(s: Status) {
    const color = resolveStatusColor(s.color, s.category);
    return (
      <>
        <SettingsActionForm action={action('status', s.id)} className="contents">
          <label className={ws.appField}>
            <span className="sr-only">{t('set.page.statusName')}</span>
            <StatusNameInput key={s.name} name={s.name} />
          </label>
          <span
            className={cn(ws.wsStatusPill, 'justify-self-start')}
            data-category={s.category}
            data-status-color={color}
          >
            <span className={ws.wsStatusDot} data-status-color={color} aria-hidden="true" />
            {t(categoryNameKeys[s.category])}
          </span>
          <StatusColorPicker
            key={s.color ?? ''}
            defaultValue={s.color ?? ''}
            category={s.category}
            ariaLabel={t('set.page.color')}
          />
          <StatusTypeFields key={s.applicableTypes.join()} types={s.applicableTypes} iconOnly />
          <PendingSubmitButton
            className={ws.wsBtn(undefined, 'justify-self-start')}
            pendingLabel={t('set.common.saving')}
          >
            {t('set.page.save')}
          </PendingSubmitButton>
        </SettingsActionForm>
        <StatusRowActions
          statusName={s.name}
          enabled={s.enabled}
          isTypeDefault={Object.values(workflow.typeDefaults).includes(s.id)}
          canSetDefault={s.category === 'unstarted' && s.enabled && !s.isDefault && s.applicableTypes.includes('task')}
          projectArchived={projectArchived}
          onRequestDelete={() => setDeleteTarget(s)}
          disableAction={action('status-disable', s.id)}
          enableAction={action('status-enable', s.id)}
          defaultAction={action('status-default', s.id)}
        />
        <div className="col-span-full flex flex-wrap gap-1.5 empty:hidden">
          {itemTypeSchema.options
            .filter((type) => workflow.typeDefaults[type] === s.id)
            .map((type) => (
              <span key={type} className={ws.appChip('primary')}>
                {t('set.page.typeDefault', { type: typeLabels[type] })}
              </span>
            ))}
          {!s.enabled && <span className={ws.appChip('muted')}>{t('set.cf.disabledChip')}</span>}
        </div>
      </>
    );
  }

  return (
    <div ref={containerRef}>
      <nav className={cn(ms.mgmtWorkflowTypes, ms.mgmtStatusFilter)} aria-label={t('set.page.statusFilterAria')}>
        <Link
          className={ws.wsBtn()}
          scroll={false}
          aria-current={selectedType ? undefined : 'true'}
          href={`/projects/${projectId}/settings#project-statuses`}
        >
          {t('set.page.all')}
        </Link>
        {itemTypeSchema.options.map((type) => (
          <Link
            className={ws.wsBtn()}
            scroll={false}
            key={type}
            aria-current={type === selectedType ? 'true' : undefined}
            href={`/projects/${projectId}/settings?statusType=${type}#project-statuses`}
          >
            {typeLabels[type]}
          </Link>
        ))}
      </nav>

      {selectedType && (
        <p className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-border bg-[var(--ws-surface-subtle)] px-3 py-2 text-xs text-[var(--ws-text-secondary)]">
          <span>{t('set.page.reorderFilteredHint')}</span>
          <Link
            className="font-medium text-primary underline underline-offset-2"
            scroll={false}
            href={`/projects/${projectId}/settings#project-statuses`}
          >
            {t('set.page.reorderSwitchAll')}
          </Link>
        </p>
      )}

      <div className={cn(ms.mgmtStatusGrid, ws.appLabel, 'mb-1.5')} aria-hidden="true">
        <span aria-hidden="true" />
        <span>{t('set.page.statusName')}</span>
        <span>{t('set.page.statusCategory')}</span>
        <span>{t('set.page.statusColor')}</span>
        <span>{t('shl.wk.applicableTypes')}</span>
        <span className="col-span-2">{t('tbl.row.actions')}</span>
      </div>

      <SettingsActionForm action={action('status')} resetOnSuccess className={cn(ms.mgmtStatusGrid, 'mb-3')}>
        <span aria-hidden="true" />
        <label className={ws.appField}>
          <span className="sr-only">{t('set.page.newStatusName')}</span>
          <input className={ws.appInput} name="name" required maxLength={120} placeholder={t('set.page.newStatusPh')} />
        </label>
        <label className={ws.appField}>
          <span className="sr-only">{t('set.page.statusCategory')}</span>
          <select className={ws.appSelect} name="category">
            {statusCategorySchema.options.map((c) => (
              <option key={c} value={c}>
                {t(categoryNameKeys[c])}
              </option>
            ))}
          </select>
        </label>
        <StatusColorPicker ariaLabel={t('set.page.statusColor')} />
        <StatusTypeFields key={selectedType} types={selectedType ? [selectedType] : undefined} iconOnly />
        <PendingSubmitButton
          className={ws.wsBtn({ variant: 'primary' }, 'col-span-2 justify-self-start')}
          pendingLabel={t('set.page.adding')}
        >
          {t('set.page.addStatus')}
        </PendingSubmitButton>
      </SettingsActionForm>

      <SortableList
        as="ol"
        className={ms.mgmtList}
        items={displayEnabledStatuses}
        getId={(s) => s.id}
        getItemLabel={(s) => statusLabel(s.name, t)}
        optimistic={false}
        disabled={projectArchived || Boolean(selectedType) || reordering}
        onReorder={handleStatusReorder}
      >
        {(orderedStatuses) =>
          orderedStatuses.map((s) => (
            <SortableRow
              key={s.id}
              id={s.id}
              customHandle
              handleLabel={t('set.row.dragAria', { name: statusLabel(s.name, t) })}
              handleTitle={selectedType ? t('set.row.reorderTip') : undefined}
              handleTestId={`status-drag-${s.id}`}
              className={ms.mgmtStatusGridRow}
            >
              <SortableHandle />
              {renderStatusRowContent(s)}
            </SortableRow>
          ))
        }
      </SortableList>

      {disabledStatuses.length > 0 && (
        <div className="mt-4 border-t border-border pt-3">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm font-medium text-[var(--ws-text-secondary)] transition-colors hover:bg-[var(--ws-surface-subtle)] hover:text-foreground"
            aria-expanded={showDisabled}
            aria-controls={disabledListId}
            onClick={() => setExpandedFilterKey((prev) => (prev === filterKey ? null : filterKey))}
          >
            <span className="inline-flex items-center gap-1.5">
              <ChevronRight
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className={cn('shrink-0 transition-transform duration-150', showDisabled && 'rotate-90')}
              />
              <span>{t('set.page.disabledSectionToggle', { n: disabledStatuses.length })}</span>
            </span>
            <span className="text-xs font-normal text-muted-foreground">{t('set.page.disabledSectionHint')}</span>
          </button>
          {showDisabled && (
            <ul id={disabledListId} className={cn(ms.mgmtList, 'mt-2')}>
              {disabledStatuses.map((s) => (
                <li key={s.id} className={cn(ms.mgmtStatusGridRow, ms.mgmtRowMuted)}>
                  <span aria-hidden="true" />
                  {renderStatusRowContent(s)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t('set.row.deleteTitle')}
        description={
          deleteTarget && (
            <span className="flex flex-col gap-1.5">
              <span>{t('set.row.deleteSavedName', { name: statusLabel(deleteTarget.name, t) })}</span>
              <span>{t('set.row.deleteApplicableTypes', { types: joinTypes(deleteTarget.applicableTypes) })}</span>
              <span className="text-destructive">{t('set.row.deleteIrreversible')}</span>
              <span>
                {activeTransitionTypes.length > 0
                  ? t('set.row.deleteTransitionActive', { types: joinTypes(activeTransitionTypes) })
                  : t('set.row.deleteTransitionClean')}
              </span>
            </span>
          )
        }
        confirmLabel={t('set.row.confirmDelete')}
        pendingLabel={t('set.row.deleting')}
        confirmVariant="danger"
        pending={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

export function ProjectStatusesSection(props: ProjectStatusesSectionProps) {
  const { t } = useLocale();
  const visibleStatuses = props.selectedType
    ? props.statuses.filter((status) => status.applicableTypes.includes(props.selectedType!))
    : props.statuses;
  const enabledStatuses = visibleStatuses.filter((status) => status.enabled);
  const disabledStatuses = visibleStatuses.filter((status) => !status.enabled);

  return (
    <section id="settings-statuses" className={cn(ws.appCard, 'relative scroll-mt-6')}>
      <div className={ws.appCardHeader}>
        <h2 className={cn(ws.appCardTitle, 'scroll-mt-6')} id="project-statuses">
          {t('set.page.statuses')}
        </h2>
        <span className={ws.appCardMeta}>
          {disabledStatuses.length > 0
            ? t('set.page.statusMetaWithDisabled', {
                enabled: enabledStatuses.length,
                disabled: disabledStatuses.length,
              })
            : t('set.page.statusMeta', { n: visibleStatuses.length })}
          {props.selectedType ? t('set.page.statusMetaFiltered') : ''}
        </span>
      </div>
      <div className={ws.appCardBody}>
        <SettingsSectionProvider>
          <ProjectStatusesSectionBody
            projectId={props.projectId}
            allStatuses={props.statuses}
            enabledStatuses={enabledStatuses}
            disabledStatuses={disabledStatuses}
            workflow={props.workflow}
            selectedType={props.selectedType}
            projectArchived={props.projectArchived}
          />
        </SettingsSectionProvider>
      </div>
    </section>
  );
}
