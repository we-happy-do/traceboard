'use client';

import { GripVertical, Plus, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryStates } from 'nuqs';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove, horizontalListSortingStrategy, SortableContext } from '@dnd-kit/sortable';
import {
  useEffect,
  useId,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type MouseEvent,
} from 'react';
import {
  cancelItemDetailPrefetch,
  invalidateItemDetailCache,
  prefetchItemDetailNow,
  scheduleItemDetailPrefetch,
} from '@/ui/item-detail/detail-prefetch';
import { useOpenItemDrawer } from '@/ui/item-detail/item-detail-drawer';
import type { CreateItemInlineInput, CreateItemInlineResult, ManageProjectStatusInput } from '@/actions/project';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Id } from '@/shared/contracts';
import type { ProjectMember, ProjectRef } from '@/server/projects/access';
import type { ViewConfig } from '@/server/views/queries';
import type { QuickFilterKey } from '@/shared/quick-filters';
import type { ProjectItemTemplatesMap } from '@/shared/item-templates';
import { hasOrderChanged, mergeStatusOrder } from '@/shared/status-order';
import type { CustomFieldDef, Status } from '@/shared/work-item-types';
import { domainLabel } from '@/shared/i18n/domain';
import { statusLabel } from '@/shared/i18n/status';
import { useLocale } from '@/ui/i18n/locale-context';
import { getPriorityLabels, getTypeLabels } from '../table/config';
import { wsAlert, wsBtn } from '@/ui/workspace/styles';
import * as bs from './styles';
import { toggleCustomFieldFilterValue } from '../table/toolbar-filters';
import { allowedStatusOptions, pickQuickCreateType, type ProjectWorkflowConfig } from '@/shared/workflow-helpers';
import { isBlockedStatusTransition } from '@/shared/work-item-links';
import { BlockedBadge } from '../workspace/blocked-badge';
import { CreateItemDialog } from '../workspace/create-item-dialog';
import { CustomFieldTag } from '../workspace/custom-field-tag';
import { SERVER_QUERY_OPTIONS, workspaceConfigPatch, workspaceQueryParsers } from '../workspace/query-parsers';
import {
  buildQuickCreateFallbackPrefill,
  createQuickCreateDialogBinding,
  hasRequiredFields,
  type QuickCreateFallbackState,
} from '../workspace/required-field-helpers';
import { ItemTypeIcon, PriorityIcon } from '@/ui/workspace/item-icons';
import { StatusSelect } from '../workspace/status-select';
import { notifySuccess, notifyWarning } from '../workspace/toast';
import { BoardCardOverlay } from './board-card-overlay';
import { BoardColumnItem, BoardColumnOverlay, ColumnHeaderMenu } from './board-column';
import {
  boardCollisionDetection,
  boardKeyboardCoordinateGetter,
  BoardKeyboardSensor,
  columnSortId,
  createBoardAccessibility,
  type BoardCardDragData,
  type BoardDragData,
  type BoardDropData,
} from './board-dnd';
import { BoardToolbar } from './board-toolbar';
import { CardScheduleBadges } from './card-schedule-badges';
import { ColumnQuickCreate } from './column-quick-create';
import {
  boardFieldsChangeEvent,
  detailHref,
  emptyConfig,
  getCardBadgeInfo,
  getServerBoardFields,
  hasActiveBoardFilters,
  subscribeBoardFields,
} from './board-helpers';
import {
  boardFieldsStorageKey,
  canDrop,
  formatDays,
  optimisticMove,
  optimisticReorderBoardColumns,
  parseCardFieldPrefs,
  type BoardCard,
  type BoardColumn,
  type BoardResult,
  type CardFieldPrefs,
  type Cell,
} from '@/shared/board-model';
import { StatusManagerDialog } from './status-manager-dialog';

type ChangeStatus = (itemId: Id, version: number, statusId: Id) => Promise<{ ok: true } | { ok: false; error: string }>;
type ManageStatus = (raw: ManageProjectStatusInput) => Promise<{ ok: true } | { ok: false; error: string }>;
type CreateItemAction = (raw: CreateItemInlineInput) => Promise<CreateItemInlineResult>;
type ActiveBoardDrag =
  | { kind: 'card'; item: BoardCard; statusCategory: Status['category'] }
  | { kind: 'column'; laneId: string; status: Status; itemCount: number };

type Props = {
  pageKey?: string;
  board: BoardResult;
  project: ProjectRef;
  statuses?: Status[];
  workflow?: ProjectWorkflowConfig;
  members?: ProjectMember[];
  customFields?: CustomFieldDef[];
  admin?: boolean;
  swimlanes: boolean;
  ignoredFilter: boolean;
  config?: ViewConfig;
  viewUnavailable?: boolean;
  search?: string;
  quickFilters?: QuickFilterKey[];
  href?: string;
  today?: string;
  toggleHref: string;
  changeStatus: ChangeStatus;
  manageStatus?: ManageStatus;
  readOnly?: boolean;
  canCreate?: boolean;
  createItem?: CreateItemAction;
  itemTemplates?: ProjectItemTemplatesMap;
  firstHref?: string;
  nextHref?: string;
};

export function Board({
  pageKey,
  board,
  project,
  statuses = [],
  workflow,
  members = [],
  customFields = [],
  admin = false,
  swimlanes,
  ignoredFilter,
  config = emptyConfig,
  viewUnavailable = false,
  search = '',
  quickFilters = [],
  href,
  today,
  toggleHref,
  changeStatus,
  manageStatus,
  readOnly = false,
  canCreate = false,
  createItem,
  itemTemplates,
  firstHref,
  nextHref,
}: Props) {
  const router = useRouter();
  const [, setWorkspaceQuery] = useQueryStates(workspaceQueryParsers, SERVER_QUERY_OPTIONS);
  const { handleLinkClick: handleDrawerLinkClick } = useOpenItemDrawer();
  const id = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(BoardKeyboardSensor, { coordinateGetter: boardKeyboardCoordinateGetter }),
  );
  const [shown, optimistic] = useOptimistic(board, (base, { item, target }: { item: BoardCard; target: Cell }) =>
    optimisticMove(base, item, target),
  );
  const boardOrderKey = useMemo(() => (board.lanes[0]?.columns.map((c) => c.status.id) ?? []).join('|'), [board.lanes]);
  const [optimisticColumnOrder, setOptimisticColumnOrder] = useState<{
    baseKey: string;
    orderedIds: readonly Id[];
  } | null>(null);
  if (optimisticColumnOrder && optimisticColumnOrder.baseKey !== boardOrderKey) {
    setOptimisticColumnOrder(null);
  }
  const [reorderingColumns, setReorderingColumns] = useState(false);
  const reorderingColumnsRef = useRef(false);
  const [overColumnDrop, setOverColumnDrop] = useState<{
    laneId: string;
    statusId: Id;
    position: 'before' | 'after';
  } | null>(null);
  const displayBoard = useMemo(
    () =>
      optimisticColumnOrder && optimisticColumnOrder.baseKey === boardOrderKey
        ? optimisticReorderBoardColumns(shown, optimisticColumnOrder.orderedIds)
        : shown,
    [boardOrderKey, optimisticColumnOrder, shown],
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { t, locale } = useLocale();
  const [activeDrag, setActiveDrag] = useState<ActiveBoardDrag | null>(null);
  const isKeyboardDragRef = useRef(false);
  const boardSectionRef = useRef<HTMLElement>(null);
  const pendingFocusRef = useRef<{ itemId: Id; statusId: Id } | null>(null);
  const pendingColumnFocusRef = useRef<{ laneId: string; statusId: Id } | null>(null);
  const [statusDialog, setStatusDialog] = useState<{ open: boolean; focusAdd: boolean }>({
    open: false,
    focusAdd: false,
  });

  const storageKey = boardFieldsStorageKey(project.id);
  const rawCardFields = useSyncExternalStore(
    subscribeBoardFields,
    () => {
      try {
        return window.localStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
    getServerBoardFields,
  );
  const cardFields = useMemo(() => parseCardFieldPrefs(rawCardFields), [rawCardFields]);

  function updateCardFields(next: CardFieldPrefs) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      window.dispatchEvent(new Event(boardFieldsChangeEvent));
    } catch {
      // Ignore storage quota / private-mode write failures
    }
  }

  const todayIso = useMemo(() => today ?? new Date().toISOString().slice(0, 10), [today]);
  const allStatuses = useMemo(
    () => (statuses.length > 0 ? statuses : (displayBoard.lanes[0]?.columns.map((c) => c.status) ?? [])),
    [statuses, displayBoard.lanes],
  );
  const orderedAllStatusIds = useMemo(
    () => [...allStatuses].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)).map((s) => s.id),
    [allStatuses],
  );
  const canManageColumns = admin && !readOnly && Boolean(manageStatus);
  const defaultStatusIds = useMemo(
    () =>
      new Set(
        workflow ? Object.values(workflow.typeDefaults) : allStatuses.filter((s) => s.isDefault).map((s) => s.id),
      ),
    [workflow, allStatuses],
  );
  const statusById = useMemo(() => new Map(allStatuses.map((s) => [s.id, s])), [allStatuses]);
  const activeMemberIds = useMemo(
    () => new Set(members.filter((m) => m.active && m.assignable).map((m) => m.id)),
    [members],
  );
  const hasAnyRequired = hasRequiredFields(project, customFields);
  const [quickCreateFallback, setQuickCreateFallback] = useState<QuickCreateFallbackState | null>(null);

  useEffect(() => {
    if (pending) return;
    const pendingFocus = pendingFocusRef.current;
    if (!pendingFocus) return;
    const selector = `[data-status-id="${pendingFocus.statusId}"] [data-testid="drag-${pendingFocus.itemId}"]`;
    const handle = boardSectionRef.current?.querySelector<HTMLButtonElement>(selector);
    if (!handle || handle.disabled) return;
    pendingFocusRef.current = null;
    handle.focus();
  }, [pending, displayBoard]);

  useEffect(() => {
    if (reorderingColumns || pending) return;
    const pendingColFocus = pendingColumnFocusRef.current;
    if (!pendingColFocus) return;
    pendingColumnFocusRef.current = null;
    const root = boardSectionRef.current;
    if (!root) return;
    const active = document.activeElement;
    const isColumnHandle =
      active instanceof HTMLElement && active.hasAttribute('data-col-drag-status') && root.contains(active);
    const focusStillUnclaimed =
      active === null || active === document.body || active === document.documentElement || isColumnHandle;
    if (!focusStillUnclaimed) return;
    const selector = `[data-lane-id="${pendingColFocus.laneId}"] [data-col-drag-status="${pendingColFocus.statusId}"]`;
    const handle = root.querySelector<HTMLButtonElement>(selector);
    if (!handle || handle.disabled) return;
    handle.focus({ preventScroll: true });
  }, [reorderingColumns, pending, displayBoard]);

  const accessibility = useMemo(
    () => createBoardAccessibility(project.code, statusById, t),
    [project.code, statusById, t],
  );

  function openStatusManager(focusAdd = false) {
    setStatusDialog({ open: true, focusAdd });
  }

  function toggleTagFilter(fieldId: Id, optionId: Id) {
    const nextFilters = toggleCustomFieldFilterValue(config.filters, fieldId, optionId);
    void setWorkspaceQuery(
      workspaceConfigPatch({ ...config, filters: nextFilters }, viewUnavailable),
      SERVER_QUERY_OPTIONS,
    );
  }

  function move(item: BoardCard, source: Cell, target: Cell) {
    if (pending || !canDrop(source, target)) return;
    const currentCategory = statusById.get(source.statusId)?.category;
    const targetCategory = statusById.get(target.statusId)?.category;
    const blockedWarning =
      currentCategory &&
      targetCategory &&
      isBlockedStatusTransition(currentCategory, targetCategory, item.blockedByCount)
        ? t('shl.bd.statusUpdatedBlocked', { count: item.blockedByCount })
        : null;
    start(async () => {
      optimistic({ item, target });
      try {
        const result = await changeStatus(item.id, item.version, target.statusId);
        if (!result.ok) {
          pendingFocusRef.current = null;
          setError(result.error);
          return;
        }
        setError(null);
        invalidateItemDetailCache(project.id, item.id);
        router.refresh();
        if (blockedWarning) notifyWarning(blockedWarning);
        else notifySuccess(t('shl.bd.statusUpdated'));
      } catch {
        pendingFocusRef.current = null;
        setError(t('shl.bd.moveReverted'));
      }
    });
  }

  function handleDragStart({ active, activatorEvent }: DragStartEvent) {
    isKeyboardDragRef.current =
      activatorEvent instanceof KeyboardEvent ||
      (activatorEvent != null && ('key' in activatorEvent || activatorEvent.type === 'keydown'));
    const data = active.data.current as BoardDragData | undefined;
    if (data?.kind === 'column') {
      setActiveDrag({ kind: 'column', laneId: data.laneId, status: data.status, itemCount: data.itemCount });
      setOverColumnDrop(null);
      return;
    }
    if (data?.kind === 'card') {
      setActiveDrag({ kind: 'card', item: data.item, statusCategory: data.statusCategory });
    }
  }

  function handleDragOver({ active, over }: DragOverEvent) {
    const activeData = active.data.current as BoardDragData | undefined;
    if (activeData?.kind !== 'column') {
      if (overColumnDrop !== null) setOverColumnDrop(null);
      return;
    }
    const overData = over?.data.current as BoardDropData | undefined;
    if (
      overData?.kind !== 'column' ||
      overData.laneId !== activeData.laneId ||
      overData.statusId === activeData.statusId
    ) {
      setOverColumnDrop(null);
      return;
    }
    const lane = displayBoard.lanes.find((l) => l.id === activeData.laneId);
    if (!lane) {
      setOverColumnDrop(null);
      return;
    }
    const activeIndex = lane.columns.findIndex((c) => c.status.id === activeData.statusId);
    const overIndex = lane.columns.findIndex((c) => c.status.id === overData.statusId);
    if (activeIndex < 0 || overIndex < 0 || activeIndex === overIndex) {
      setOverColumnDrop(null);
      return;
    }
    setOverColumnDrop({
      laneId: overData.laneId,
      statusId: overData.statusId,
      position: activeIndex > overIndex ? 'before' : 'after',
    });
    if (isKeyboardDragRef.current) {
      const targetEl = boardSectionRef.current?.querySelector<HTMLElement>(
        `[data-lane-id="${overData.laneId}"] [data-status-id="${overData.statusId}"]`,
      );
      targetEl?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  function handleDragCancel() {
    isKeyboardDragRef.current = false;
    setActiveDrag(null);
    setOverColumnDrop(null);
  }

  function drop({ active, over, activatorEvent }: DragEndEvent) {
    const isKeyboardDrop =
      isKeyboardDragRef.current ||
      activatorEvent instanceof KeyboardEvent ||
      (activatorEvent != null && ('key' in activatorEvent || activatorEvent.type === 'keydown'));
    isKeyboardDragRef.current = false;
    setActiveDrag(null);
    setOverColumnDrop(null);
    const activeData = active.data.current as BoardDragData | undefined;
    const dropData = over?.data.current as BoardDropData | undefined;

    if (activeData?.kind === 'column') {
      if (
        !manageStatus ||
        !canManageColumns ||
        reorderingColumnsRef.current ||
        dropData?.kind !== 'column' ||
        dropData.laneId !== activeData.laneId ||
        dropData.statusId === activeData.statusId
      ) {
        return;
      }
      const lane = displayBoard.lanes.find((l) => l.id === activeData.laneId);
      if (!lane) return;
      const visibleIds = lane.columns.map((c) => c.status.id);
      const oldIndex = visibleIds.indexOf(activeData.statusId);
      const newIndex = visibleIds.indexOf(dropData.statusId);
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;

      const nextVisibleIds = arrayMove(visibleIds, oldIndex, newIndex);
      const mergedIds = mergeStatusOrder(orderedAllStatusIds, nextVisibleIds);
      if (!mergedIds || !hasOrderChanged(orderedAllStatusIds, mergedIds)) return;

      reorderingColumnsRef.current = true;
      setReorderingColumns(true);
      setOptimisticColumnOrder({ baseKey: boardOrderKey, orderedIds: nextVisibleIds });
      if (isKeyboardDrop) {
        pendingColumnFocusRef.current = { laneId: activeData.laneId, statusId: activeData.statusId };
      }

      void (async () => {
        try {
          const res = await manageStatus({ kind: 'reorder-all', orderedIds: mergedIds });
          if (!res.ok) {
            setOptimisticColumnOrder(null);
            setError(res.error || t('shl.bd.colReorderFailed'));
            return;
          }
          setError(null);
          router.refresh();
        } catch {
          setOptimisticColumnOrder(null);
          setError(t('shl.bd.colReorderFailed'));
        } finally {
          reorderingColumnsRef.current = false;
          setReorderingColumns(false);
        }
      })();
      return;
    }

    if (activeData?.kind === 'card' && dropData?.kind === 'card-cell' && canDrop(activeData.source, dropData)) {
      const isKeyboardDrop =
        activatorEvent instanceof KeyboardEvent ||
        (activatorEvent != null && ('key' in activatorEvent || activatorEvent.type === 'keydown'));
      if (isKeyboardDrop) {
        pendingFocusRef.current = { itemId: activeData.item.id, statusId: dropData.statusId };
      }
      move(activeData.item, activeData.source, { laneId: dropData.laneId, statusId: dropData.statusId });
    }
  }

  function handleQuickCreate(status: Status, laneId: string, title: string, onDone: () => void) {
    if (!createItem) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError(t('shl.bd.titleRequired'));
      return;
    }
    const isInactiveLane = swimlanes && laneId !== 'all' && laneId !== 'unassigned' && !activeMemberIds.has(laneId);
    if (isInactiveLane) {
      setError(t('shl.bd.inactiveLaneNoCreateDot'));
      return;
    }
    const assigneeId = swimlanes && laneId !== 'all' ? (laneId === 'unassigned' ? null : laneId) : undefined;
    const quickType = pickQuickCreateType(status, config.filters.types);
    if (hasAnyRequired) {
      setError(null);
      setQuickCreateFallback({
        prefill: buildQuickCreateFallbackPrefill({
          title: trimmed,
          status,
          filterTypes: config.filters.types,
          assigneeId,
        }),
        onDone,
      });
      return;
    }
    start(async () => {
      try {
        const res = await createItem({
          title: trimmed,
          statusId: status.id,
          type: quickType,
          ...(assigneeId !== undefined ? { assigneeId } : {}),
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        onDone();
        setError(null);
        notifySuccess(t('shl.bd.created', { key: `${project.code}-${res.item.number}`, title: res.item.title }), {
          actionLabel: t('shl.bd.viewDetail'),
          href: detailHref(href, project.id, res.item.id),
        });
        router.refresh();
      } catch {
        setError(t('shl.bd.createFailed'));
      }
    });
  }

  function handleColumnManage(input: ManageProjectStatusInput, successText?: string) {
    if (!manageStatus) return;
    start(async () => {
      try {
        const res = await manageStatus(input);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setError(null);
        if (successText) {
          notifySuccess(successText);
        }
        router.refresh();
      } catch {
        setError(t('shl.bd.statusOpFailed'));
      }
    });
  }

  const totalVisibleItems = displayBoard.lanes.reduce(
    (sum, lane) => sum + lane.columns.reduce((colSum, col) => colSum + col.items.length, 0),
    0,
  );
  const isFilteredEmpty = totalVisibleItems === 0 && hasActiveBoardFilters(config.filters, search, quickFilters);

  function resetBoardFilters() {
    if (quickFilters.length > 0 && href) {
      const url = new URL(href, 'http://localhost');
      for (const key of ['q', 'qf', 'cursor']) url.searchParams.delete(key);
      url.searchParams.set('config', JSON.stringify({ ...config, filters: {} }));
      router.push(`${url.pathname}${url.search}`);
      return;
    }
    void setWorkspaceQuery(
      { q: null, ...workspaceConfigPatch({ ...config, filters: {} }, viewUnavailable) },
      SERVER_QUERY_OPTIONS,
    );
  }

  return (
    <section ref={boardSectionRef} aria-label={t('shl.bd.boardAria')}>
      <BoardToolbar
        href={href ?? toggleHref}
        config={config}
        viewUnavailable={viewUnavailable}
        search={search}
        quickFilters={quickFilters}
        members={members}
        customFields={customFields}
        swimlanes={swimlanes}
        ignoredFilter={ignoredFilter}
        toggleHref={toggleHref}
        firstHref={firstHref}
        nextHref={nextHref}
        cardFields={cardFields}
        onChangeCardFields={updateCardFields}
        admin={admin && !!manageStatus}
        onOpenStatusManager={() => openStatusManager(false)}
        project={project}
        statuses={statuses}
        workflow={workflow}
        canCreate={canCreate}
        createItem={createItem}
        itemTemplates={itemTemplates}
      />

      {error && (
        <p role="alert" className={wsAlert}>
          {error}
        </p>
      )}

      {isFilteredEmpty && (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-[var(--ws-surface-subtle)] px-3.5 py-2.5 text-[13px] text-[var(--ws-text-secondary)]"
        >
          <span>{t('shl.bd.filteredEmpty')}</span>
          <button type="button" className={wsBtn(undefined, bs.btnSm)} onClick={resetBoardFilters}>
            {t('shl.bd.resetFilters')}
          </button>
        </div>
      )}

      <DndContext
        key={pageKey ?? ''}
        id={id}
        sensors={sensors}
        collisionDetection={boardCollisionDetection}
        accessibility={accessibility}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={drop}
        onDragCancel={handleDragCancel}
      >
        {displayBoard.lanes.map((lane, laneIndex) => {
          const laneLabel =
            lane.id === 'all' || lane.id === 'unassigned'
              ? domainLabel(lane.label, locale)
              : lane.label.replace(/（已退出）$/, (suffix) => domainLabel(suffix, locale));
          const options = lane.columns.map((column) => column.status);
          const isInactiveLane =
            swimlanes && lane.id !== 'all' && lane.id !== 'unassigned' && !activeMemberIds.has(lane.id);
          const laneColumnIds = lane.columns.map((column) => columnSortId(lane.id, column.status.id));
          return (
            <section key={lane.id} data-lane-id={lane.id} aria-label={laneLabel} className={bs.lane}>
              {swimlanes && <h3 className={bs.laneHeading}>{laneLabel}</h3>}
              <SortableContext items={laneColumnIds} strategy={horizontalListSortingStrategy}>
                <div className={bs.columns}>
                  {lane.columns.map((column) => {
                    const dropPosition =
                      overColumnDrop &&
                      overColumnDrop.laneId === lane.id &&
                      overColumnDrop.statusId === column.status.id
                        ? overColumnDrop.position
                        : null;
                    return (
                      <BoardColumnItem
                        key={column.status.id}
                        laneId={lane.id}
                        column={column}
                        showDragHandle={canManageColumns}
                        dragDisabled={pending || reorderingColumns || activeDrag?.kind === 'card'}
                        dropPosition={dropPosition}
                        adminMenu={
                          canManageColumns ? (
                            <ColumnHeaderMenu
                              statusName={statusLabel(column.status.name, t)}
                              canDisable={!defaultStatusIds.has(column.status.id)}
                              busy={pending || reorderingColumns || Boolean(activeDrag)}
                              onEdit={() => openStatusManager(false)}
                              onDisable={() =>
                                handleColumnManage(
                                  { kind: 'toggle', id: column.status.id, enabled: false },
                                  t('shl.bd.statusDisabledToast', { name: statusLabel(column.status.name, t) }),
                                )
                              }
                            />
                          ) : null
                        }
                        footer={
                          canCreate && createItem ? (
                            <ColumnQuickCreate
                              statusName={statusLabel(column.status.name, t)}
                              busy={pending || reorderingColumns || Boolean(activeDrag)}
                              disabledReason={isInactiveLane ? t('shl.bd.inactiveLaneNoCreate') : undefined}
                              onSubmit={(title, onDone) => handleQuickCreate(column.status, lane.id, title, onDone)}
                            />
                          ) : null
                        }
                      >
                        {column.items.map((item) => (
                          <Card
                            key={item.id}
                            item={item}
                            project={project}
                            itemHref={detailHref(href, project.id, item.id)}
                            onOpenDetail={handleDrawerLinkClick}
                            statusCategory={column.status.category}
                            todayIso={todayIso}
                            cardFields={cardFields}
                            customFields={customFields}
                            activeCustomFilters={config.filters.customFields}
                            onToggleTag={toggleTagFilter}
                            source={{ statusId: column.status.id, laneId: lane.id }}
                            options={allowedStatusOptions(options, workflow, item.type, item.statusId)}
                            busy={pending || reorderingColumns || readOnly}
                            readOnly={readOnly}
                            move={move}
                          />
                        ))}
                      </BoardColumnItem>
                    );
                  })}
                  {canManageColumns && laneIndex === 0 && (
                    <div className="flex flex-[0_0_7.5rem] self-start">
                      <button
                        type="button"
                        className={bs.columnGhostBtn}
                        aria-label={t('shl.bd.addColumnAria')}
                        onClick={() => openStatusManager(true)}
                      >
                        <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
                        {t('shl.bd.addColumn')}
                      </button>
                    </div>
                  )}
                </div>
              </SortableContext>
            </section>
          );
        })}
        <DragOverlay dropAnimation={{ duration: 160, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
          {activeDrag?.kind === 'card' ? (
            <BoardCardOverlay
              item={activeDrag.item}
              project={project}
              statusCategory={activeDrag.statusCategory}
              todayIso={todayIso}
              cardFields={cardFields}
              customFields={customFields}
            />
          ) : activeDrag?.kind === 'column' ? (
            <BoardColumnOverlay status={activeDrag.status} itemCount={activeDrag.itemCount} />
          ) : null}
        </DragOverlay>
      </DndContext>

      {admin && manageStatus && statusDialog.open && (
        <StatusManagerDialog
          open={statusDialog.open}
          focusAdd={statusDialog.focusAdd}
          projectId={project.id}
          statuses={allStatuses}
          workflow={workflow}
          manageStatus={manageStatus}
          onClose={() => setStatusDialog({ open: false, focusAdd: false })}
        />
      )}
      {canCreate && createItem && (
        <CreateItemDialog
          hideTrigger
          project={project}
          statuses={allStatuses}
          workflow={workflow}
          members={members}
          customFields={customFields}
          itemTemplates={itemTemplates}
          createAction={createItem}
          {...createQuickCreateDialogBinding(quickCreateFallback, setQuickCreateFallback)}
        />
      )}
    </section>
  );
}

function Card({
  item,
  project,
  itemHref,
  onOpenDetail,
  statusCategory,
  todayIso,
  cardFields,
  customFields,
  activeCustomFilters,
  onToggleTag,
  source,
  options,
  busy,
  readOnly = false,
  move,
}: {
  item: BoardCard;
  project: ProjectRef;
  itemHref: string;
  onOpenDetail: (event: MouseEvent<HTMLAnchorElement>, itemId: Id) => void;
  statusCategory: Status['category'];
  todayIso: string;
  cardFields: CardFieldPrefs;
  customFields: CustomFieldDef[];
  activeCustomFilters?: ViewConfig['filters']['customFields'];
  onToggleTag: (fieldId: Id, optionId: Id) => void;
  source: Cell;
  options: BoardColumn['status'][];
  busy: boolean;
  readOnly?: boolean;
  move: (item: BoardCard, source: Cell, target: Cell) => void;
}) {
  const { t, locale } = useLocale();
  const localizedPriorities = getPriorityLabels(locale);
  const localizedTypes = getTypeLabels(locale);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: item.id,
    data: { kind: 'card', item, source, statusCategory } satisfies BoardCardDragData,
    disabled: busy,
  });
  const short = `${project.code}-${item.number}`;
  const { overdue, selectChips, numberChips } = getCardBadgeInfo(
    item,
    statusCategory,
    todayIso,
    cardFields,
    customFields,
  );
  const showMeta = cardFields.number || cardFields.priority || !readOnly;
  const showOptionalBadges =
    cardFields.type ||
    (cardFields.estimateDays && item.estimateDays !== null) ||
    (cardFields.startDate && Boolean(item.startDate)) ||
    (cardFields.dueDate && Boolean(item.dueDate)) ||
    (cardFields.childProgress && Boolean(item.childProgress)) ||
    item.blockedByCount > 0 ||
    selectChips.length > 0 ||
    numberChips.length > 0;

  return (
    <article className={bs.boardCardClass(isDragging)} data-dragging={isDragging ? 'true' : undefined} ref={setNodeRef}>
      {showMeta && (
        <div className={bs.cardMeta}>
          {cardFields.number ? <span className={bs.cardNumber}>{short}</span> : <span aria-hidden="true" />}
          <div className={bs.cardMetaRight}>
            {cardFields.priority && (
              <span className={bs.chipPriority} data-priority={item.priority}>
                <PriorityIcon priority={item.priority} />
                {localizedPriorities[item.priority]}
              </span>
            )}
            {!readOnly && (
              <button
                type="button"
                className={bs.drag}
                data-testid={`drag-${item.id}`}
                {...attributes}
                {...listeners}
                aria-label={t('shl.bd.dragAria', { key: short })}
                disabled={busy}
              >
                <GripVertical size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      <Link
        href={itemHref}
        scroll={false}
        data-detail-guarded="true"
        data-detail-scroll="false"
        className={bs.cardLink}
        aria-label={cardFields.number ? `${short} · ${item.title}` : undefined}
        onMouseEnter={() => scheduleItemDetailPrefetch(project.id, item.id)}
        onMouseLeave={() => cancelItemDetailPrefetch(project.id, item.id)}
        onPointerDown={() => prefetchItemDetailNow(project.id, item.id)}
        onClick={(event) => onOpenDetail(event, item.id)}
      >
        {item.title}
      </Link>

      {showOptionalBadges && (
        <div className={bs.cardBadges}>
          {cardFields.type && (
            <span className={bs.chipType} data-item-type={item.type}>
              <ItemTypeIcon type={item.type} />
              {localizedTypes[item.type]}
            </span>
          )}
          {item.blockedByCount > 0 && <BlockedBadge count={item.blockedByCount} compact />}
          {cardFields.estimateDays && item.estimateDays !== null && (
            <Tooltip>
              <TooltipTrigger render={<span className={bs.chipEstimate} />}>
                {formatDays(item.estimateDays)}
                {t('shl.bd.daysUnit')}
              </TooltipTrigger>
              <TooltipContent>
                {t(item.estimateRolledUp ? 'shl.bd.estimateRolledUp' : 'shl.bd.estimateTip', {
                  days: item.estimateDays,
                })}
              </TooltipContent>
            </Tooltip>
          )}
          <CardScheduleBadges item={item} cardFields={cardFields} overdue={overdue} withTooltip />
          {cardFields.childProgress && item.childProgress && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span
                    className={bs.chipProgress}
                    aria-label={t('shl.bd.childProgressAria', {
                      progress: `${item.childProgress.completed}/${item.childProgress.total}`,
                    })}
                  />
                }
              >
                {item.childProgress.completed}/{item.childProgress.total}
              </TooltipTrigger>
              <TooltipContent>
                {t('shl.bd.childDone', { progress: `${item.childProgress.completed}/${item.childProgress.total}` })}
              </TooltipContent>
            </Tooltip>
          )}
          {selectChips.map((chip) => {
            const isFiltered = Boolean(activeCustomFilters?.[chip.fieldId]?.includes(chip.optionId));
            return (
              <CustomFieldTag
                key={`${chip.fieldId}:${chip.optionId}`}
                label={chip.label}
                color={chip.color}
                active={isFiltered}
                title={t('shl.bd.filterByChip', { label: chip.label })}
                onClick={() => onToggleTag(chip.fieldId, chip.optionId)}
              />
            );
          })}
          {numberChips.map((chip) => (
            <Tooltip key={chip.fieldId}>
              <TooltipTrigger render={<span className={bs.chipCustom} />}>
                {chip.fieldName}: {chip.display}
              </TooltipTrigger>
              <TooltipContent>
                {chip.fieldName}: {chip.display}
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
      )}

      {(cardFields.assignee || !readOnly) && (
        <div className={bs.cardStatus}>
          {cardFields.assignee ? (
            <p className={bs.cardAssignee}>
              <UserRound size={14} className="shrink-0" aria-hidden="true" />
              <span>
                {item.assigneeName ?? t('shl.bd.unassigned')}
                {item.assigneeActive === false ? t('shl.bd.inactiveSuffix') : ''}
              </span>
            </p>
          ) : (
            <span>{t('shl.bd.transition')}</span>
          )}
          {!readOnly && (
            <StatusSelect
              compact
              lazy
              statuses={options}
              value={source.statusId}
              ariaLabel={t('shl.bd.transitionAria', { key: short })}
              disabled={busy}
              className="max-w-[9.5rem] min-w-0 border-transparent bg-transparent px-1 shadow-none hover:border-border"
              onValueChange={(statusId) => move(item, source, { ...source, statusId })}
            />
          )}
        </div>
      )}
    </article>
  );
}
