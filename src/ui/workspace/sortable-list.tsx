'use client';

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
  type KeyboardSensorProps,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils';
import { reorderItemsByIds } from '@/shared/status-order';
import { useLocale } from '@/ui/i18n/locale-context';

const LIST_BOUNDS_PADDING = 24;

export const boundedVerticalClosestCenter: CollisionDetection = (args) => {
  const { pointerCoordinates, droppableContainers, droppableRects } = args;
  if (!pointerCoordinates) {
    return closestCenter(args);
  }

  let minLeft = Infinity;
  let maxRight = -Infinity;
  let minTop = Infinity;
  let maxBottom = -Infinity;

  for (const container of droppableContainers) {
    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    if (rect.left < minLeft) minLeft = rect.left;
    if (rect.right > maxRight) maxRight = rect.right;
    if (rect.top < minTop) minTop = rect.top;
    if (rect.bottom > maxBottom) maxBottom = rect.bottom;
  }

  if (!Number.isFinite(minLeft)) {
    return [];
  }

  const { x, y } = pointerCoordinates;
  if (
    x < minLeft - LIST_BOUNDS_PADDING ||
    x > maxRight + LIST_BOUNDS_PADDING ||
    y < minTop - LIST_BOUNDS_PADDING ||
    y > maxBottom + LIST_BOUNDS_PADDING
  ) {
    return [];
  }

  return closestCenter(args);
};

type SortableListContextValue = {
  disabled: boolean;
  activeId: string | null;
  overId: string | null;
  itemIds: readonly string[];
};

const SortableListContext = createContext<SortableListContextValue>({
  disabled: false,
  activeId: null,
  overId: null,
  itemIds: [],
});

type SortableRowContextValue = {
  handleLabel: string;
  handleTitle?: string;
  handleTestId?: string;
  disabled: boolean;
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  setActivatorNodeRef: (element: HTMLElement | null) => void;
};

const SortableRowContext = createContext<SortableRowContextValue | null>(null);

export type SortableListProps<T> = {
  items: readonly T[];
  getId: (item: T) => string;
  onReorder: (orderedIds: string[], activeId: string) => void;
  optimistic?: boolean;
  getItemLabel?: (item: T) => string;
  disabled?: boolean;
  as?: 'ul' | 'ol' | 'div';
  className?: string;
  'aria-label'?: string;
  children: (orderedItems: T[]) => ReactNode;
};

/**
 * KeyboardSensor adapter for inline sortable lists rendered inside Base UI
 * Dialog/Popover/Sheet portals:
 * 1. Base UI's DialogPopup/Popover intercepts Escape and Arrow keys on
 *    document/window. Registering the sensor's keydown listener in capture
 *    phase on `window` and calling `stopImmediatePropagation()` ensures active
 *    keyboard drags move and cancel cleanly without dismissing the enclosing
 *    portal.
 * 2. Without a fixed DragOverlay, KeyboardSensor's scroll-only branch shifts
 *    the active item and siblings together with zero relative movement
 *    (dnd-kit#881). Passing empty scrollableAncestors ensures ArrowUp/ArrowDown
 *    moves immediately.
 */
const activeKeyboardSensors = new Set<{ getNode: () => HTMLElement | null; cleanup: () => void }>();
const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const HANDLED_DRAG_KEYS = new Set(['Space', 'Enter', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

class InlineKeyboardSensor extends KeyboardSensor {
  constructor(props: KeyboardSensorProps) {
    const targetDoc = props.event.target instanceof Node ? (props.event.target.ownerDocument ?? document) : document;
    const targetWin = targetDoc.defaultView ?? window;
    let captureHandler: ((event: KeyboardEvent) => void) | null = null;
    let ended = false;

    const cleanup = () => {
      if (ended) return;
      ended = true;
      activeKeyboardSensors.delete(entry);
      if (captureHandler) {
        targetWin.removeEventListener('keydown', captureHandler, true);
        captureHandler = null;
      }
      // If the drag ends before KeyboardSensor's deferred setTimeout attaches its
      // bubble listener, detach again after that macrotask so no stale listener remains.
      setTimeout(() => {
        (this as unknown as { detach?: () => void }).detach?.();
      }, 0);
    };
    const entry = { getNode: () => props.activeNode.node.current, cleanup };
    activeKeyboardSensors.add(entry);

    super({
      ...props,
      context: {
        get current() {
          return { ...props.context.current, scrollableAncestors: [] };
        },
      },
      onEnd() {
        cleanup();
        props.onEnd();
      },
      onCancel() {
        cleanup();
        props.onCancel();
      },
    });

    const activatingEvent = props.event;
    const baseKeyDown = (this as unknown as { handleKeyDown: (event: KeyboardEvent) => void }).handleKeyDown;
    captureHandler = (event: KeyboardEvent) => {
      if (event === activatingEvent) {
        return;
      }
      // If the dragged node was unmounted (e.g. popover closed by clicking outside),
      // clean up without swallowing the user's next keydown event.
      const activeEl = props.activeNode.node.current;
      if (!activeEl || !activeEl.isConnected) {
        cleanup();
        return;
      }
      if (HANDLED_DRAG_KEYS.has(event.code) || event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      // Stop the event from also reaching KeyboardSensor's own bubble listener
      event.stopPropagation();
      baseKeyDown(event);
      if (ARROW_KEYS.has(event.code)) {
        requestAnimationFrame(() => {
          props.activeNode.node.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        });
      }
    };
    // Attach synchronously in capture phase (guarded against activatingEvent) so
    // immediate Arrow/Escape/Space keys never slip through before a setTimeout(0)
    // tick and trigger browser default scrolling or outer portal dismissal.
    targetWin.addEventListener('keydown', captureHandler, true);
  }
}

export function SortableList<T>({
  items,
  getId,
  onReorder,
  optimistic = true,
  getItemLabel,
  disabled = false,
  as: Container = 'ul',
  className,
  'aria-label': ariaLabel,
  children,
}: SortableListProps<T>) {
  const { t } = useLocale();
  const dndId = useId();
  const baseKey = items.map(getId).join('|');
  const [optimisticState, setOptimisticState] = useState<{ baseKey: string; orderedIds: string[] } | null>(null);
  const [prevDisabled, setPrevDisabled] = useState(disabled);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  if (prevDisabled !== disabled) {
    setPrevDisabled(disabled);
    if (prevDisabled && !disabled && optimisticState !== null) {
      setOptimisticState(null);
    }
  }

  const displayItems = useMemo(() => {
    if (!optimistic || !optimisticState || optimisticState.baseKey !== baseKey) {
      return [...items];
    }
    return reorderItemsByIds(items, optimisticState.orderedIds, getId);
  }, [baseKey, getId, items, optimistic, optimisticState]);

  const itemIds = useMemo(() => displayItems.map(getId), [displayItems, getId]);

  const labelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of displayItems) {
      const id = getId(item);
      map.set(id, getItemLabel ? getItemLabel(item) : id);
    }
    return map;
  }, [displayItems, getId, getItemLabel]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(InlineKeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const accessibility = useMemo(() => {
    const labelOf = (id: string | number) => labelById.get(String(id)) ?? String(id);
    const announcements: Announcements = {
      onDragStart({ active }) {
        return t('shl.wk.sort.pickup', { item: labelOf(active.id) });
      },
      onDragOver({ active, over }) {
        return over
          ? t('shl.wk.sort.over', { item: labelOf(active.id), target: labelOf(over.id) })
          : t('shl.wk.sort.outside', { item: labelOf(active.id) });
      },
      onDragEnd({ active, over }) {
        return over && active.id !== over.id
          ? t('shl.wk.sort.dropped', { item: labelOf(active.id), target: labelOf(over.id) })
          : t('shl.wk.sort.droppedNoChange', { item: labelOf(active.id) });
      },
      onDragCancel({ active }) {
        return t('shl.wk.sort.cancel', { item: labelOf(active.id) });
      },
    };
    return {
      announcements,
      screenReaderInstructions: {
        draggable: t('shl.wk.sort.instructions'),
      },
    };
  }, [labelById, t]);

  function handleDragStart(event: DragStartEvent) {
    if (disabled) return;
    const id = String(event.active.id);
    setActiveId(id);
    setOverId(id);
  }

  function handleDragOver(event: DragOverEvent) {
    if (disabled) return;
    setOverId(event.over ? String(event.over.id) : null);
  }

  function handleDragCancel() {
    setActiveId(null);
    setOverId(null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    setOverId(null);
    if (disabled) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = itemIds.indexOf(String(active.id));
    const newIndex = itemIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
    const nextIds = arrayMove(itemIds, oldIndex, newIndex);
    if (optimistic) {
      setOptimisticState({ baseKey, orderedIds: nextIds });
    }
    onReorder(nextIds, String(active.id));
  }

  const listContext = useMemo(() => ({ disabled, activeId, overId, itemIds }), [activeId, disabled, itemIds, overId]);

  useEffect(
    () => () => {
      for (const entry of [...activeKeyboardSensors]) {
        const el = entry.getNode();
        if (!el || !el.isConnected) {
          entry.cleanup();
        }
      }
    },
    [],
  );

  return (
    <SortableListContext.Provider value={listContext}>
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={boundedVerticalClosestCenter}
        autoScroll
        accessibility={accessibility}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
          <Container className={className} aria-label={ariaLabel}>
            {children(displayItems)}
          </Container>
        </SortableContext>
      </DndContext>
    </SortableListContext.Provider>
  );
}

export type SortableHandleProps = {
  className?: string;
  title?: string;
  'data-testid'?: string;
};

export function SortableHandle({ className, title, 'data-testid': testId }: SortableHandleProps) {
  const ctx = useContext(SortableRowContext);
  if (!ctx) return null;
  const { handleLabel, handleTitle, handleTestId, disabled, attributes, listeners, setActivatorNodeRef } = ctx;

  return (
    <button
      ref={setActivatorNodeRef}
      type="button"
      className={cn(
        'inline-flex h-6 w-6 shrink-0 touch-none items-center justify-center rounded-sm border border-transparent bg-transparent p-0 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-tint disabled:cursor-not-allowed disabled:opacity-40',
        !disabled && 'cursor-grab active:cursor-grabbing',
        className,
      )}
      disabled={disabled}
      title={title ?? handleTitle}
      data-testid={testId ?? handleTestId}
      {...attributes}
      {...(disabled ? {} : listeners)}
      aria-label={handleLabel}
      tabIndex={disabled ? -1 : attributes.tabIndex}
    >
      <GripVertical size={14} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

export type SortableRowProps = Omit<HTMLAttributes<HTMLElement>, 'id'> & {
  id: string;
  handleLabel: string;
  handleTitle?: string;
  handleTestId?: string;
  disabled?: boolean;
  as?: 'li' | 'div';
  customHandle?: boolean;
  handleClassName?: string;
  children: ReactNode;
};

export function SortableRow({
  id,
  handleLabel,
  handleTitle,
  handleTestId,
  disabled: rowDisabled,
  as: Element = 'li',
  customHandle = false,
  handleClassName,
  className,
  style,
  children,
  ...rest
}: SortableRowProps) {
  const { disabled: listDisabled, activeId, overId, itemIds } = useContext(SortableListContext);
  const disabled = Boolean(listDisabled || rowDisabled);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });

  const dropPosition = useMemo<'before' | 'after' | null>(() => {
    if (!activeId || !overId || activeId === overId || id !== overId) return null;
    const activeIndex = itemIds.indexOf(activeId);
    const overIndex = itemIds.indexOf(overId);
    if (activeIndex < 0 || overIndex < 0 || activeIndex === overIndex) return null;
    return activeIndex > overIndex ? 'before' : 'after';
  }, [activeId, id, itemIds, overId]);

  const mergedStyle: CSSProperties = {
    ...style,
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const rowContext = useMemo(
    () => ({ handleLabel, handleTitle, handleTestId, disabled, attributes, listeners, setActivatorNodeRef }),
    [attributes, disabled, handleLabel, handleTestId, handleTitle, listeners, setActivatorNodeRef],
  );

  return (
    <SortableRowContext.Provider value={rowContext}>
      <Element
        ref={setNodeRef}
        style={mergedStyle}
        data-dragging={isDragging ? 'true' : undefined}
        data-drop-position={dropPosition ?? undefined}
        className={cn(dropPosition && 'relative', isDragging && 'relative z-10 opacity-90 shadow-sm', className)}
        {...rest}
      >
        {dropPosition && (
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-x-0 z-20 h-0.5 rounded-full bg-primary',
              dropPosition === 'before' ? 'top-0' : 'bottom-0',
            )}
          />
        )}
        {!customHandle && <SortableHandle className={handleClassName} />}
        {children}
      </Element>
    </SortableRowContext.Provider>
  );
}
