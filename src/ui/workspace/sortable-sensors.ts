'use client';

import {
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  type CollisionDetection,
  type KeyboardSensorProps,
  type PointerSensorProps,
} from '@dnd-kit/core';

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

type SensorCleanupEntry = { getNode: () => HTMLElement | null; cleanup: () => void };

const activeKeyboardSensors = new Set<SensorCleanupEntry>();
const activePointerSensors = new Set<SensorCleanupEntry>();
const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const HANDLED_DRAG_KEYS = new Set(['Space', 'Enter', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export function cleanupDisconnectedSortableSensors(): void {
  for (const entry of [...activeKeyboardSensors]) {
    const el = entry.getNode();
    if (!el || !el.isConnected) {
      entry.cleanup();
    }
  }
  for (const entry of [...activePointerSensors]) {
    const el = entry.getNode();
    if (!el || !el.isConnected) {
      entry.cleanup();
    }
  }
}

/**
 * PointerSensor adapter that intercepts Escape in capture phase on `window`
 * ONLY while a pointer drag is activated, so pressing Escape cancels the drag
 * without dismissing an enclosing Base UI Popover/Dialog and discarding draft.
 */
export class InlinePointerSensor extends PointerSensor {
  constructor(props: PointerSensorProps) {
    const targetDoc = props.event.target instanceof Node ? (props.event.target.ownerDocument ?? document) : document;
    const targetWin = targetDoc.defaultView ?? window;
    let captureHandler: ((event: KeyboardEvent) => void) | null = null;
    let ended = false;
    let cancelRef: (() => void) | null = null;

    const cleanup = () => {
      if (ended) return;
      ended = true;
      activePointerSensors.delete(entry);
      if (captureHandler) {
        targetWin.removeEventListener('keydown', captureHandler, true);
        captureHandler = null;
      }
    };
    const entry: SensorCleanupEntry = { getNode: () => props.activeNode.node.current, cleanup };

    super({
      ...props,
      onStart(coordinates) {
        if (!ended && !captureHandler) {
          activePointerSensors.add(entry);
          captureHandler = (event: KeyboardEvent) => {
            if (event.code !== 'Escape' && event.key !== 'Escape') {
              return;
            }
            const activeEl = props.activeNode.node.current;
            if (!activeEl || !activeEl.isConnected) {
              cleanup();
              cancelRef?.();
              return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            cleanup();
            cancelRef?.();
          };
          targetWin.addEventListener('keydown', captureHandler, true);
        }
        props.onStart(coordinates);
      },
      onEnd() {
        cleanup();
        props.onEnd();
      },
      onCancel() {
        cleanup();
        props.onCancel();
      },
      onAbort(id) {
        cleanup();
        props.onAbort(id);
      },
    });

    cancelRef = () => {
      (this as unknown as { handleCancel?: () => void }).handleCancel?.();
    };
  }
}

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
export class InlineKeyboardSensor extends KeyboardSensor {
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
    const entry: SensorCleanupEntry = { getNode: () => props.activeNode.node.current, cleanup };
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
