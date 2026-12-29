// @vitest-environment happy-dom
import type { CollisionDetection } from '@dnd-kit/core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boundedVerticalClosestCenter, SortableHandle, SortableList, SortableRow } from '@/ui/workspace/sortable-list';

type DemoItem = { id: string; label: string };

const DEMO_ITEMS: DemoItem[] = [
  { id: 'a', label: 'Alpha' },
  { id: 'b', label: 'Beta' },
  { id: 'c', label: 'Gamma' },
];

function stubRowRects(container: HTMLElement) {
  const rows = Array.from(container.querySelectorAll('li'));
  rows.forEach((row, index) => {
    const top = index * 40;
    const rect = {
      top,
      bottom: top + 40,
      left: 0,
      right: 200,
      width: 200,
      height: 40,
      x: 0,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
    row.getBoundingClientRect = () => rect;
    const btn = row.querySelector('button');
    if (btn) {
      btn.getBoundingClientRect = () => rect;
    }
  });
}

async function flushTick() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SortableList', () => {
  it('boundedVerticalClosestCenter returns empty when pointer is outside padded list bounds and delegates inside or for keyboard', () => {
    type Args = Parameters<CollisionDetection>[0];
    const rectA = { top: 100, bottom: 140, left: 50, right: 250, width: 200, height: 40 };
    const rectB = { top: 140, bottom: 180, left: 50, right: 250, width: 200, height: 40 };
    const droppableRects = new Map([
      ['a', rectA],
      ['b', rectB],
    ]);
    const droppableContainers = [
      { id: 'a', disabled: false, data: { current: undefined }, node: { current: null }, rect: { current: rectA } },
      { id: 'b', disabled: false, data: { current: undefined }, node: { current: null }, rect: { current: rectB } },
    ] as unknown as Args['droppableContainers'];

    const baseArgs = {
      active: { id: 'a', data: { current: undefined }, rect: { current: { initial: rectA, translated: rectA } } },
      collisionRect: rectB,
      droppableRects,
      droppableContainers,
    } as unknown as Args;

    // Outside padded bounds (> 24px away from [50..250, 100..180])
    expect(boundedVerticalClosestCenter({ ...baseArgs, pointerCoordinates: { x: 25, y: 120 } })).toEqual([]);
    expect(boundedVerticalClosestCenter({ ...baseArgs, pointerCoordinates: { x: 275, y: 120 } })).toEqual([]);
    expect(boundedVerticalClosestCenter({ ...baseArgs, pointerCoordinates: { x: 150, y: 75 } })).toEqual([]);
    expect(boundedVerticalClosestCenter({ ...baseArgs, pointerCoordinates: { x: 150, y: 205 } })).toEqual([]);

    // Inside padded bounds (within 24px margin)
    const inside = boundedVerticalClosestCenter({ ...baseArgs, pointerCoordinates: { x: 30, y: 160 } });
    expect(inside.length).toBeGreaterThan(0);
    expect(inside[0]?.id).toBe('b');

    // Keyboard drag (pointerCoordinates === null) delegates to closestCenter
    const keyboard = boundedVerticalClosestCenter({ ...baseArgs, pointerCoordinates: null });
    expect(keyboard.length).toBeGreaterThan(0);
    expect(keyboard[0]?.id).toBe('b');
  });

  it('keyboard Escape cancels active drag without propagating to outer Popover/window listeners and does not call onReorder', async () => {
    const onReorder = vi.fn();
    const outerWindowEscapeSpy = vi.fn();
    const outerDocCaptureEscapeSpy = vi.fn();
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') outerWindowEscapeSpy();
    };
    const onDocCaptureKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') outerDocCaptureEscapeSpy();
    };
    window.addEventListener('keydown', onWindowKeyDown);
    document.addEventListener('keydown', onDocCaptureKeyDown, true);

    try {
      const { container } = render(
        <SortableList items={DEMO_ITEMS} getId={(item) => item.id} onReorder={onReorder} getItemLabel={(i) => i.label}>
          {(ordered) =>
            ordered.map((item) => (
              <SortableRow key={item.id} id={item.id} handleLabel={`Drag ${item.label}`}>
                <span>{item.label}</span>
              </SortableRow>
            ))
          }
        </SortableList>,
      );
      stubRowRects(container);

      const handleA = screen.getByRole('button', { name: 'Drag Alpha' });
      handleA.focus();

      fireEvent.keyDown(handleA, { key: ' ', code: 'Space' });
      await flushTick();

      fireEvent.keyDown(handleA, { key: 'ArrowDown', code: 'ArrowDown' });
      await flushTick();

      // First Escape cancels only the active drag; must NOT reach outer window/document capture listeners
      fireEvent.keyDown(handleA, { key: 'Escape', code: 'Escape' });
      await flushTick();

      expect(outerWindowEscapeSpy).not.toHaveBeenCalled();
      expect(outerDocCaptureEscapeSpy).not.toHaveBeenCalled();
      expect(onReorder).not.toHaveBeenCalled();

      // Second Escape after drag ended DOES reach outer listeners (e.g. closes Popover)
      fireEvent.keyDown(handleA, { key: 'Escape', code: 'Escape' });
      expect(outerWindowEscapeSpy).toHaveBeenCalledTimes(1);
      expect(outerDocCaptureEscapeSpy).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', onWindowKeyDown);
      document.removeEventListener('keydown', onDocCaptureKeyDown, true);
    }
  });

  it('keyboard Space + ArrowDown + Space reorders across multiple items and passes orderedIds and activeId', async () => {
    const onReorder = vi.fn();
    const { container } = render(
      <SortableList items={DEMO_ITEMS} getId={(item) => item.id} onReorder={onReorder} getItemLabel={(i) => i.label}>
        {(ordered) =>
          ordered.map((item) => (
            <SortableRow key={item.id} id={item.id} handleLabel={`Drag ${item.label}`}>
              <span>{item.label}</span>
            </SortableRow>
          ))
        }
      </SortableList>,
    );
    stubRowRects(container);

    const handleA = screen.getByRole('button', { name: 'Drag Alpha' });
    handleA.focus();

    fireEvent.keyDown(handleA, { key: ' ', code: 'Space' });
    await flushTick();

    fireEvent.keyDown(document, { key: 'ArrowDown', code: 'ArrowDown' });
    await flushTick();

    fireEvent.keyDown(document, { key: 'ArrowDown', code: 'ArrowDown' });
    await flushTick();

    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith(['b', 'c', 'a'], 'a');
  });

  it('prevents default and handles ArrowDown immediately after Space before any timer tick', async () => {
    const onReorder = vi.fn();
    const { container } = render(
      <SortableList items={DEMO_ITEMS} getId={(item) => item.id} onReorder={onReorder} getItemLabel={(i) => i.label}>
        {(ordered) =>
          ordered.map((item) => (
            <SortableRow key={item.id} id={item.id} handleLabel={`Drag ${item.label}`}>
              <span>{item.label}</span>
            </SortableRow>
          ))
        }
      </SortableList>,
    );
    stubRowRects(container);

    const handleA = screen.getByRole('button', { name: 'Drag Alpha' });
    handleA.focus();

    // Start keyboard drag and immediately send ArrowDown before setTimeout(0) can flush
    fireEvent.keyDown(handleA, { key: ' ', code: 'Space' });
    const arrowDown = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      code: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      handleA.dispatchEvent(arrowDown);
    });

    expect(arrowDown.defaultPrevented).toBe(true);

    const dropSpace = new KeyboardEvent('keydown', {
      key: ' ',
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      handleA.dispatchEvent(dropSpace);
    });
    await flushTick();

    expect(dropSpace.defaultPrevented).toBe(true);
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith(['b', 'a', 'c'], 'a');
  });

  it('optimistic=false delegates order rendering directly to parent items prop without stale internal cache', async () => {
    const onReorder = vi.fn();
    const { container, rerender } = render(
      <SortableList
        items={DEMO_ITEMS}
        getId={(item) => item.id}
        onReorder={onReorder}
        optimistic={false}
        getItemLabel={(i) => i.label}
      >
        {(ordered) =>
          ordered.map((item) => (
            <SortableRow key={item.id} id={item.id} handleLabel={`Drag ${item.label}`}>
              <span>{item.label}</span>
            </SortableRow>
          ))
        }
      </SortableList>,
    );
    stubRowRects(container);

    const handleA = screen.getByRole('button', { name: 'Drag Alpha' });
    handleA.focus();

    fireEvent.keyDown(handleA, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowDown', code: 'ArrowDown' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    expect(onReorder).toHaveBeenCalledWith(['b', 'a', 'c'], 'a');
    // Parent did not update items prop yet, so rendered order stays matching parent prop
    expect(Array.from(container.querySelectorAll('li span')).map((el) => el.textContent)).toEqual([
      'Alpha',
      'Beta',
      'Gamma',
    ]);

    // When parent updates items prop, rendered order reflects parent prop directly
    const updated = [DEMO_ITEMS[1]!, DEMO_ITEMS[0]!, DEMO_ITEMS[2]!];
    rerender(
      <SortableList
        items={updated}
        getId={(item) => item.id}
        onReorder={onReorder}
        optimistic={false}
        getItemLabel={(i) => i.label}
      >
        {(ordered) =>
          ordered.map((item) => (
            <SortableRow key={item.id} id={item.id} handleLabel={`Drag ${item.label}`}>
              <span>{item.label}</span>
            </SortableRow>
          ))
        }
      </SortableList>,
    );
    expect(Array.from(container.querySelectorAll('li span')).map((el) => el.textContent)).toEqual([
      'Beta',
      'Alpha',
      'Gamma',
    ]);
  });

  it('passes handleTitle and handleTestId to SortableHandle and keeps handle disabled when row or list is disabled', () => {
    const onReorder = vi.fn();
    const { rerender } = render(
      <SortableList items={DEMO_ITEMS.slice(0, 2)} getId={(item) => item.id} onReorder={onReorder}>
        {(ordered) => (
          <>
            <SortableRow
              key={ordered[0]!.id}
              id={ordered[0]!.id}
              handleLabel="Drag Alpha"
              handleTitle="Reorder Alpha"
              handleTestId="handle-alpha"
            >
              <span>Alpha</span>
            </SortableRow>
            <SortableRow
              key={ordered[1]!.id}
              id={ordered[1]!.id}
              handleLabel="Drag Beta"
              disabled
              customHandle
              handleTitle="Reorder Beta"
              handleTestId="handle-beta"
            >
              <SortableHandle />
              <span>Beta</span>
            </SortableRow>
          </>
        )}
      </SortableList>,
    );

    const alphaHandle = screen.getByTestId('handle-alpha');
    expect(alphaHandle.getAttribute('title')).toBe('Reorder Alpha');
    expect(alphaHandle).not.toBeDisabled();

    const betaHandle = screen.getByTestId('handle-beta');
    expect(betaHandle.getAttribute('title')).toBe('Reorder Beta');
    expect(betaHandle).toBeDisabled();

    rerender(
      <SortableList items={DEMO_ITEMS.slice(0, 2)} getId={(item) => item.id} onReorder={onReorder} disabled>
        {(ordered) => (
          <>
            <SortableRow
              key={ordered[0]!.id}
              id={ordered[0]!.id}
              handleLabel="Drag Alpha"
              handleTitle="Reorder Alpha"
              handleTestId="handle-alpha"
            >
              <span>Alpha</span>
            </SortableRow>
            <SortableRow
              key={ordered[1]!.id}
              id={ordered[1]!.id}
              handleLabel="Drag Beta"
              customHandle
              handleTitle="Reorder Beta"
              handleTestId="handle-beta"
            >
              <SortableHandle title="Custom Beta" data-testid="custom-beta" />
              <span>Beta</span>
            </SortableRow>
          </>
        )}
      </SortableList>,
    );

    expect(screen.getByTestId('handle-alpha')).toBeDisabled();
    const customBeta = screen.getByTestId('custom-beta');
    expect(customBeta.getAttribute('title')).toBe('Custom Beta');
    expect(customBeta).toBeDisabled();
  });

  it('pointer Escape during active drag cancels drag without propagating to outer listeners, while second Escape propagates', async () => {
    const onReorder = vi.fn();
    const outerWindowEscapeSpy = vi.fn();
    const outerDocCaptureEscapeSpy = vi.fn();
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') outerWindowEscapeSpy();
    };
    const onDocCaptureKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') outerDocCaptureEscapeSpy();
    };
    window.addEventListener('keydown', onWindowKeyDown);
    document.addEventListener('keydown', onDocCaptureKeyDown, true);

    try {
      const { container } = render(
        <SortableList items={DEMO_ITEMS} getId={(item) => item.id} onReorder={onReorder} getItemLabel={(i) => i.label}>
          {(ordered) =>
            ordered.map((item) => (
              <SortableRow key={item.id} id={item.id} handleLabel={`Drag ${item.label}`}>
                <span>{item.label}</span>
              </SortableRow>
            ))
          }
        </SortableList>,
      );
      stubRowRects(container);

      const handleA = screen.getByRole('button', { name: 'Drag Alpha' });
      fireEvent.pointerDown(handleA, { isPrimary: true, button: 0, clientX: 20, clientY: 20 });
      // Move past 5px activation distance
      fireEvent.pointerMove(document, { isPrimary: true, clientX: 20, clientY: 40 });
      await flushTick();
      expect(container.querySelector('[data-dragging="true"]')).not.toBeNull();

      // First Escape cancels active pointer drag only
      fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
      await flushTick();
      expect(container.querySelector('[data-dragging="true"]')).toBeNull();
      expect(outerWindowEscapeSpy).not.toHaveBeenCalled();
      expect(outerDocCaptureEscapeSpy).not.toHaveBeenCalled();
      expect(onReorder).not.toHaveBeenCalled();

      // Second Escape after drag cancelled propagates normally
      fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
      expect(outerWindowEscapeSpy).toHaveBeenCalledTimes(1);
      expect(outerDocCaptureEscapeSpy).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', onWindowKeyDown);
      document.removeEventListener('keydown', onDocCaptureKeyDown, true);
    }
  });
});
