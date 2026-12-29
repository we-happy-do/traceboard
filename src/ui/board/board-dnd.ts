'use client';

import {
  closestCenter,
  defaultKeyboardCoordinateGetter,
  pointerWithin,
  rectIntersection,
  type Announcements,
  type CollisionDetection,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import type { BoardCard, Cell } from '@/shared/board-model';
import type { Id } from '@/shared/contracts';
import type { MessageKey } from '@/shared/i18n';
import { statusLabel } from '@/shared/i18n/status';
import type { Status } from '@/shared/work-item-types';

const COLUMN_BAND_PADDING_X = 24;
const COLUMN_BAND_PADDING_Y = 60;

export type BoardCardDragData = {
  kind: 'card';
  item: BoardCard;
  source: Cell;
  statusCategory: Status['category'];
};

export type BoardColumnDragData = {
  kind: 'column';
  laneId: string;
  statusId: Id;
  status: Status;
  itemCount: number;
};

export type BoardDragData = BoardCardDragData | BoardColumnDragData;

export type BoardDropData =
  | ({ kind: 'card-cell' } & Cell)
  | {
      kind: 'column';
      laneId: string;
      statusId: Id;
    };

export function columnSortId(laneId: string, statusId: Id): string {
  return `col:${laneId}:${statusId}`;
}

export function parseColumnSortId(id: string): { laneId: string; statusId: Id } | null {
  if (!id.startsWith('col:')) return null;
  const rest = id.slice(4);
  const sep = rest.lastIndexOf(':');
  if (sep <= 0 || sep >= rest.length - 1) return null;
  return { laneId: rest.slice(0, sep), statusId: rest.slice(sep + 1) };
}

export const boardCollisionDetection: CollisionDetection = (args) => {
  const activeData = args.active.data.current as BoardDragData | undefined;

  if (activeData?.kind === 'column') {
    const laneColumns = args.droppableContainers.filter((container) => {
      const data = container.data.current as BoardDropData | undefined;
      return data?.kind === 'column' && data.laneId === activeData.laneId;
    });

    if (laneColumns.length === 0) return [];

    if (args.pointerCoordinates) {
      let minLeft = Infinity;
      let maxRight = -Infinity;
      let minTop = Infinity;
      let maxBottom = -Infinity;

      for (const container of laneColumns) {
        const rect = args.droppableRects.get(container.id);
        if (!rect) continue;
        if (rect.left < minLeft) minLeft = rect.left;
        if (rect.right > maxRight) maxRight = rect.right;
        if (rect.top < minTop) minTop = rect.top;
        if (rect.bottom > maxBottom) maxBottom = rect.bottom;
      }

      if (!Number.isFinite(minLeft)) return [];

      const { x, y } = args.pointerCoordinates;
      if (
        x < minLeft - COLUMN_BAND_PADDING_X ||
        x > maxRight + COLUMN_BAND_PADDING_X ||
        y < minTop - COLUMN_BAND_PADDING_Y ||
        y > maxBottom + COLUMN_BAND_PADDING_Y
      ) {
        return [];
      }
    }

    return closestCenter({ ...args, droppableContainers: laneColumns });
  }

  const cardCells = args.droppableContainers.filter((container) => {
    const data = container.data.current as BoardDropData | undefined;
    return data?.kind === 'card-cell';
  });
  const cardArgs = { ...args, droppableContainers: cardCells };
  return args.pointerCoordinates ? pointerWithin(cardArgs) : rectIntersection(cardArgs);
};

export const boardKeyboardCoordinateGetter: KeyboardCoordinateGetter = (event, args) => {
  const { context } = args;
  const activeData = context.active?.data.current as BoardDragData | undefined;

  if (activeData?.kind === 'column') {
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      return undefined;
    }
    if (event.code !== 'ArrowLeft' && event.code !== 'ArrowRight') {
      return undefined;
    }

    event.preventDefault();

    const enabled = context.droppableContainers.getEnabled();
    const sameLane = enabled
      .map((container) => {
        const data = container.data.current as BoardDropData | undefined;
        if (data?.kind !== 'column' || data.laneId !== activeData.laneId) return null;
        const rect = context.droppableRects.get(container.id);
        if (!rect) return null;
        return { id: container.id, rect };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => a.rect.left - b.rect.left || String(a.id).localeCompare(String(b.id)));

    if (sameLane.length === 0) return undefined;

    const overIndex = context.over ? sameLane.findIndex((entry) => entry.id === context.over?.id) : -1;
    const currentIndex = overIndex >= 0 ? overIndex : sameLane.findIndex((entry) => entry.id === args.active);
    if (currentIndex < 0) return undefined;

    const delta = event.code === 'ArrowRight' ? 1 : -1;
    const nextIndex = Math.max(0, Math.min(sameLane.length - 1, currentIndex + delta));
    const targetRect = sameLane[nextIndex]!.rect;
    const activeRect = context.collisionRect ?? context.active?.rect.current.initial ?? targetRect;

    return {
      x: targetRect.left + (targetRect.width - activeRect.width) / 2,
      y: targetRect.top,
    };
  }

  return defaultKeyboardCoordinateGetter(event, args);
};

export function createBoardAccessibility(
  projectCode: string,
  statusById: ReadonlyMap<Id, Status>,
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
): { announcements: Announcements; screenReaderInstructions: { draggable: string } } {
  const itemLabel = (card: BoardCardDragData) => `${projectCode}-${card.item.number} ${card.item.title}`;
  const statusNameOf = (statusId: Id) => {
    const name = statusById.get(statusId)?.name;
    return name ? statusLabel(name, t) : statusId;
  };
  const announcements: Announcements = {
    onDragStart({ active }) {
      const data = active.data.current as BoardDragData | undefined;
      if (data?.kind === 'column') {
        return t('shl.bd.a11y.colPickup', { col: statusLabel(data.status.name, t) });
      }
      return t('shl.bd.a11y.pickup', { item: data ? itemLabel(data) : String(active.id) });
    },
    onDragOver({ active, over }) {
      const data = active.data.current as BoardDragData | undefined;
      const dropData = over?.data.current as BoardDropData | undefined;
      if (data?.kind === 'column') {
        const col = statusLabel(data.status.name, t);
        return dropData?.kind === 'column'
          ? t('shl.bd.a11y.colOver', { col, target: statusNameOf(dropData.statusId) })
          : t('shl.bd.a11y.colOutside', { col });
      }
      const item = data ? itemLabel(data) : String(active.id);
      return dropData?.kind === 'card-cell'
        ? t('shl.bd.a11y.over', { item, col: statusNameOf(dropData.statusId) })
        : t('shl.bd.a11y.outside', { item });
    },
    onDragEnd({ active, over }) {
      const data = active.data.current as BoardDragData | undefined;
      const dropData = over?.data.current as BoardDropData | undefined;
      if (data?.kind === 'column') {
        const col = statusLabel(data.status.name, t);
        return dropData?.kind === 'column' && dropData.statusId !== data.statusId
          ? t('shl.bd.a11y.colDropped', { col, target: statusNameOf(dropData.statusId) })
          : t('shl.bd.a11y.colDroppedNoChange', { col });
      }
      const item = data ? itemLabel(data) : String(active.id);
      return dropData?.kind === 'card-cell'
        ? t('shl.bd.a11y.dropped', { item, col: statusNameOf(dropData.statusId) })
        : t('shl.bd.a11y.droppedNoChange', { item });
    },
    onDragCancel({ active }) {
      const data = active.data.current as BoardDragData | undefined;
      if (data?.kind === 'column') {
        return t('shl.bd.a11y.colCancel', { col: statusLabel(data.status.name, t) });
      }
      return t('shl.bd.a11y.cancel', { item: data ? itemLabel(data) : String(active.id) });
    },
  };
  return {
    announcements,
    screenReaderInstructions: {
      draggable: t('shl.bd.a11y.instructions'),
    },
  };
}
