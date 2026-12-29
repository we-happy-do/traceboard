'use client';

import { useDroppable } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Ban, GripVertical, MoreHorizontal, Pencil } from 'lucide-react';
import { useCallback, useId, useState, type ReactNode } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { canDrop, type BoardColumn } from '@/shared/board-model';
import { statusLabel } from '@/shared/i18n/status';
import type { Status } from '@/shared/work-item-types';
import { useLocale } from '@/ui/i18n/locale-context';
import { resolveStatusColor } from '../workspace/status-colors';
import { wsStatusDot } from '@/ui/workspace/styles';
import { columnSortId, type BoardColumnDragData, type BoardDragData, type BoardDropData } from './board-dnd';
import * as bs from './styles';

export type BoardColumnItemProps = {
  laneId: string;
  column: BoardColumn;
  showDragHandle: boolean;
  dragDisabled: boolean;
  dropPosition: 'before' | 'after' | null;
  adminMenu?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
};

export function BoardColumnItem({
  laneId,
  column,
  showDragHandle,
  dragDisabled,
  dropPosition,
  adminMenu,
  children,
  footer,
}: BoardColumnItemProps) {
  const { t } = useLocale();
  const headingId = useId();
  const statusName = statusLabel(column.status.name, t);
  const statusColor = resolveStatusColor(column.status.color, column.status.category);
  const canDragColumn = showDragHandle && !dragDisabled;

  const {
    attributes,
    listeners,
    setNodeRef: setSortableNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: columnSortId(laneId, column.status.id),
    data: {
      kind: 'column',
      laneId,
      statusId: column.status.id,
      status: column.status,
      itemCount: column.items.length,
    } satisfies BoardColumnDragData,
    disabled: !canDragColumn,
  });

  const {
    setNodeRef: setDroppableNodeRef,
    isOver: isCardOver,
    active,
  } = useDroppable({
    id: `${laneId}:${column.status.id}`,
    data: {
      kind: 'card-cell',
      laneId,
      statusId: column.status.id,
    } satisfies BoardDropData,
  });

  const setSectionRef = useCallback(
    (node: HTMLElement | null) => {
      setSortableNodeRef(node);
      setDroppableNodeRef(node);
    },
    [setDroppableNodeRef, setSortableNodeRef],
  );

  const activeData = active?.data.current as BoardDragData | undefined;
  const isValidCardOver =
    isCardOver && activeData?.kind === 'card' && canDrop(activeData.source, { laneId, statusId: column.status.id });

  return (
    <section
      aria-label={statusName}
      aria-labelledby={headingId}
      className={cn(bs.column, 'relative', isDragging && bs.columnDragging)}
      data-status-id={column.status.id}
      data-over={isValidCardOver}
      data-column-dragging={isDragging ? 'true' : undefined}
      data-drop-position={dropPosition ?? undefined}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
      }}
      ref={setSectionRef}
    >
      {dropPosition && (
        <span
          aria-hidden="true"
          className={cn(bs.columnDropIndicator, dropPosition === 'before' ? 'left-0' : 'right-0')}
        />
      )}
      <div className={bs.columnHeader}>
        <div className="flex min-w-0 items-center gap-1">
          {showDragHandle && (
            <button
              ref={setActivatorNodeRef}
              type="button"
              className={bs.colDragHandle}
              data-col-drag-status={column.status.id}
              aria-label={t('shl.bd.colDragAria', { name: statusName })}
              disabled={dragDisabled}
              {...attributes}
              {...(dragDisabled ? {} : listeners)}
              tabIndex={dragDisabled ? -1 : attributes.tabIndex}
            >
              <GripVertical size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          <h4 className={bs.columnTitle} data-status-color={statusColor}>
            <span className={wsStatusDot} data-status-color={statusColor} aria-hidden="true" />
            <span id={headingId} className={bs.columnName}>
              {statusName}
            </span>
            <span className={bs.columnCount}>{column.items.length}</span>
          </h4>
        </div>
        {adminMenu}
      </div>
      <div className="flex flex-1 flex-col gap-2">{children}</div>
      {footer}
    </section>
  );
}

export function ColumnHeaderMenu({
  statusName,
  canDisable,
  busy,
  onEdit,
  onDisable,
}: {
  statusName: string;
  canDisable: boolean;
  busy: boolean;
  onEdit: () => void;
  onDisable: () => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative shrink-0">
      <DropdownMenu
        open={open && !busy}
        onOpenChange={(nextOpen) => {
          setOpen(busy ? false : nextOpen);
        }}
      >
        <DropdownMenuTrigger
          type="button"
          className={bs.colMenuTrigger}
          aria-label={t('shl.bd.colMenuTrigger', { name: statusName })}
          disabled={busy}
        >
          <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent aria-label={t('shl.bd.colMenuAria', { name: statusName })}>
          <DropdownMenuItem onClick={onEdit}>
            <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
            {t('shl.bd.editStatus')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" disabled={!canDisable || busy} onClick={onDisable}>
            <Ban size={14} strokeWidth={1.75} aria-hidden="true" />
            {t('shl.bd.disable')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function BoardColumnOverlay({ status, itemCount }: { status: Status; itemCount: number }) {
  const { t } = useLocale();
  const statusName = statusLabel(status.name, t);
  const statusColor = resolveStatusColor(status.color, status.category);

  return (
    <div className={bs.columnOverlay} data-testid="board-column-drag-overlay">
      <div className="flex min-w-0 items-center gap-1.5">
        <GripVertical size={14} strokeWidth={1.75} className="shrink-0 text-primary" aria-hidden="true" />
        <span className={wsStatusDot} data-status-color={statusColor} aria-hidden="true" />
        <span className="truncate text-[13px] font-semibold text-foreground">{statusName}</span>
      </div>
      <span className={bs.columnCount}>{itemCount}</span>
    </div>
  );
}
