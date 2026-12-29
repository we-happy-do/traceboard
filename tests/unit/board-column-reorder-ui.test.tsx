// @vitest-environment happy-dom
import type { CollisionDetection, KeyboardCoordinateGetter } from '@dnd-kit/core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildBoard } from '@/shared/board-model';
import type { Status } from '@/shared/work-item-types';
import { Board } from '@/ui/board/board';
import { boardCollisionDetection, boardKeyboardCoordinateGetter, columnSortId } from '@/ui/board/board-dnd';
import { makeBoardCard, makeMember, makeProject, makeStatus, makeWorkflow } from '../support/ui-fixtures';

const routerRefreshMock = vi.fn();
const routerPushMock = vi.fn();
const setWorkspaceQueryMock = vi.fn();
const notifySuccessMock = vi.fn();
const notifyWarningMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefreshMock, push: routerPushMock }),
}));
vi.mock('next/link', async () => ({ default: (await import('../support/ui-fixtures')).MockNextLink }));
vi.mock('nuqs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('nuqs')>();
  return {
    ...actual,
    useQueryStates: () => [{ q: '', config: null, cursor: null }, setWorkspaceQueryMock],
  };
});
vi.mock('@/ui/item-detail/item-detail-drawer', () => ({
  useOpenItemDrawer: () => ({ handleLinkClick: vi.fn() }),
}));
vi.mock('@/ui/workspace/toast', () => ({
  notifySuccess: (...args: unknown[]) => notifySuccessMock(...args),
  notifyWarning: (...args: unknown[]) => notifyWarningMock(...args),
}));

const STATUS_IDS = {
  todo: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  hiddenType: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  disabledMid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  doing: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  done: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
} as const;

const USER_IDS = {
  alice: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  bob: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
} as const;

const ITEM_IDS = {
  a1: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  a2: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
  b1: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
} as const;

function makeRect(left: number, top: number, width = 200, height = 300) {
  return {
    left,
    right: left + width,
    top,
    bottom: top + height,
    width,
    height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function stubBoardColumnRects(container: HTMLElement) {
  const originalGetRect = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const fixedEl =
      this.style.position === 'fixed'
        ? this
        : this.parentElement?.style.position === 'fixed'
          ? this.parentElement
          : null;
    if (fixedEl && fixedEl.style.left && fixedEl.style.top) {
      const left = Number.parseFloat(fixedEl.style.left) || 0;
      const top = Number.parseFloat(fixedEl.style.top) || 0;
      const width = Number.parseFloat(fixedEl.style.width) || 200;
      const height = Number.parseFloat(fixedEl.style.height) || 300;
      return makeRect(left, top, width, height);
    }
    return originalGetRect.call(this);
  });

  const lanes = Array.from(container.querySelectorAll<HTMLElement>('section[data-lane-id]'));
  lanes.forEach((laneEl, laneIndex) => {
    const top = laneIndex * 360;
    const cols = Array.from(laneEl.querySelectorAll<HTMLElement>('section[data-status-id]'));
    cols.forEach((colEl, colIndex) => {
      const rect = makeRect(colIndex * 220, top, 200, 300);
      colEl.getBoundingClientRect = () => rect;
      const handle = colEl.querySelector<HTMLElement>('[data-col-drag-status]');
      if (handle) {
        handle.getBoundingClientRect = () => makeRect(colIndex * 220 + 8, top + 8, 24, 24);
      }
    });
  });
}

async function flushTick() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function getLaneColumnOrder(container: HTMLElement, laneId: string): string[] {
  const lane = container.querySelector<HTMLElement>(`section[data-lane-id="${laneId}"]`);
  if (!lane) return [];
  return Array.from(lane.querySelectorAll<HTMLElement>('section[data-status-id]')).map(
    (col) => col.getAttribute('data-status-id') ?? '',
  );
}

describe('Board column reorder DnD & UI', () => {
  beforeEach(() => {
    routerRefreshMock.mockReset();
    routerPushMock.mockReset();
    setWorkspaceQueryMock.mockReset();
    notifySuccessMock.mockReset();
    notifyWarningMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('boardCollisionDetection isolates column drags to same-lane columns within lane band and isolates card drags to card-cells', () => {
    type Args = Parameters<CollisionDetection>[0];

    const lane1ColA = makeRect(0, 100, 200, 300);
    const lane1ColB = makeRect(220, 100, 200, 300);
    const lane2ColA = makeRect(0, 500, 200, 300);

    const droppableRects = new Map([
      [columnSortId('lane-1', 's1'), lane1ColA],
      [columnSortId('lane-1', 's2'), lane1ColB],
      [columnSortId('lane-2', 's1'), lane2ColA],
      ['lane-1:s1', lane1ColA],
      ['lane-1:s2', lane1ColB],
    ]);

    const droppableContainers = [
      {
        id: columnSortId('lane-1', 's1'),
        disabled: false,
        data: { current: { kind: 'column', laneId: 'lane-1', statusId: 's1' } },
        node: { current: null },
        rect: { current: lane1ColA },
      },
      {
        id: columnSortId('lane-1', 's2'),
        disabled: false,
        data: { current: { kind: 'column', laneId: 'lane-1', statusId: 's2' } },
        node: { current: null },
        rect: { current: lane1ColB },
      },
      {
        id: columnSortId('lane-2', 's1'),
        disabled: false,
        data: { current: { kind: 'column', laneId: 'lane-2', statusId: 's1' } },
        node: { current: null },
        rect: { current: lane2ColA },
      },
      {
        id: 'lane-1:s1',
        disabled: false,
        data: { current: { kind: 'card-cell', laneId: 'lane-1', statusId: 's1' } },
        node: { current: null },
        rect: { current: lane1ColA },
      },
      {
        id: 'lane-1:s2',
        disabled: false,
        data: { current: { kind: 'card-cell', laneId: 'lane-1', statusId: 's2' } },
        node: { current: null },
        rect: { current: lane1ColB },
      },
    ] as unknown as Args['droppableContainers'];

    const colActive = {
      id: columnSortId('lane-1', 's1'),
      data: {
        current: {
          kind: 'column',
          laneId: 'lane-1',
          statusId: 's1',
          status: makeStatus({ id: 's1' }),
          itemCount: 0,
        },
      },
      rect: { current: { initial: lane1ColA, translated: lane1ColB } },
    };

    // Column drag inside lane-1 band resolves nearest lane-1 column and ignores card-cells & lane-2
    const insideColHits = boardCollisionDetection({
      active: colActive,
      collisionRect: lane1ColB,
      droppableRects,
      droppableContainers,
      pointerCoordinates: { x: 300, y: 200 },
    } as unknown as Args);
    expect(insideColHits.length).toBeGreaterThan(0);
    expect(insideColHits[0]?.id).toBe(columnSortId('lane-1', 's2'));
    expect(insideColHits.every((hit) => String(hit.id).startsWith('col:lane-1:'))).toBe(true);

    // Column drag far outside lane-1 vertical/horizontal band returns empty
    const outsideColHits = boardCollisionDetection({
      active: colActive,
      collisionRect: lane2ColA,
      droppableRects,
      droppableContainers,
      pointerCoordinates: { x: 100, y: 550 },
    } as unknown as Args);
    expect(outsideColHits).toEqual([]);

    // Column keyboard drag (pointerCoordinates === null) still resolves same-lane column
    const keyboardColHits = boardCollisionDetection({
      active: colActive,
      collisionRect: lane1ColB,
      droppableRects,
      droppableContainers,
      pointerCoordinates: null,
    } as unknown as Args);
    expect(keyboardColHits[0]?.id).toBe(columnSortId('lane-1', 's2'));

    // Card drag ignores column droppables and only hits card-cells
    const cardActive = {
      id: 'item-1',
      data: {
        current: {
          kind: 'card',
          item: makeBoardCard({ id: 'item-1', statusId: 's1' }),
          source: { laneId: 'lane-1', statusId: 's1' },
          statusCategory: 'unstarted',
        },
      },
      rect: { current: { initial: lane1ColA, translated: lane1ColB } },
    };

    const cardPointerHits = boardCollisionDetection({
      active: cardActive,
      collisionRect: lane1ColB,
      droppableRects,
      droppableContainers,
      pointerCoordinates: { x: 300, y: 200 },
    } as unknown as Args);
    expect(cardPointerHits.map((h) => h.id)).toEqual(['lane-1:s2']);

    const cardKeyboardHits = boardCollisionDetection({
      active: cardActive,
      collisionRect: lane1ColB,
      droppableRects,
      droppableContainers,
      pointerCoordinates: null,
    } as unknown as Args);
    expect(cardKeyboardHits.map((h) => h.id)).toEqual(['lane-1:s2']);
  });

  test('boardKeyboardCoordinateGetter steps one column horizontally for column drags, ignores ArrowUp/ArrowDown, and delegates cards to defaultKeyboardCoordinateGetter', () => {
    type GetterArgs = Parameters<KeyboardCoordinateGetter>[1];

    const col0 = makeRect(0, 100, 200, 300);
    const col1 = makeRect(220, 100, 200, 300);
    const col2 = makeRect(440, 100, 200, 300);
    const otherLaneCol = makeRect(0, 500, 200, 300);

    const droppableRects = new Map([
      [columnSortId('lane-1', 's1'), col0],
      [columnSortId('lane-1', 's2'), col1],
      [columnSortId('lane-1', 's3'), col2],
      [columnSortId('lane-2', 's1'), otherLaneCol],
    ]);

    const enabledContainers = [
      {
        id: columnSortId('lane-1', 's3'),
        disabled: false,
        data: { current: { kind: 'column', laneId: 'lane-1', statusId: 's3' } },
      },
      {
        id: columnSortId('lane-1', 's1'),
        disabled: false,
        data: { current: { kind: 'column', laneId: 'lane-1', statusId: 's1' } },
      },
      {
        id: columnSortId('lane-1', 's2'),
        disabled: false,
        data: { current: { kind: 'column', laneId: 'lane-1', statusId: 's2' } },
      },
      {
        id: columnSortId('lane-2', 's1'),
        disabled: false,
        data: { current: { kind: 'column', laneId: 'lane-2', statusId: 's1' } },
      },
    ];

    const colContext = {
      active: {
        id: columnSortId('lane-1', 's1'),
        data: { current: { kind: 'column', laneId: 'lane-1', statusId: 's1' } },
        rect: { current: { initial: col0, translated: col0 } },
      },
      over: { id: columnSortId('lane-1', 's1') },
      collisionRect: col0,
      droppableRects,
      droppableContainers: {
        getEnabled: () => enabledContainers,
      },
    };

    const rightEvent = new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight' });
    const rightCoords = boardKeyboardCoordinateGetter(rightEvent, {
      active: columnSortId('lane-1', 's1'),
      currentCoordinates: { x: 0, y: 100 },
      context: colContext,
    } as unknown as GetterArgs);
    expect(rightCoords).toEqual({ x: 220, y: 100 });

    // Clamps at leftmost column on ArrowLeft
    const leftAtStart = boardKeyboardCoordinateGetter(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', code: 'ArrowLeft' }),
      {
        active: columnSortId('lane-1', 's1'),
        currentCoordinates: { x: 0, y: 100 },
        context: colContext,
      } as unknown as GetterArgs,
    );
    expect(leftAtStart).toEqual({ x: 0, y: 100 });

    // Ignores ArrowUp / ArrowDown for column drags
    expect(
      boardKeyboardCoordinateGetter(new KeyboardEvent('keydown', { key: 'ArrowUp', code: 'ArrowUp' }), {
        active: columnSortId('lane-1', 's1'),
        currentCoordinates: { x: 0, y: 100 },
        context: colContext,
      } as unknown as GetterArgs),
    ).toBeUndefined();
    expect(
      boardKeyboardCoordinateGetter(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown' }), {
        active: columnSortId('lane-1', 's1'),
        currentCoordinates: { x: 0, y: 100 },
        context: colContext,
      } as unknown as GetterArgs),
    ).toBeUndefined();

    // Card drags delegate to defaultKeyboardCoordinateGetter (ArrowDown moves +25px)
    const cardCoords = boardKeyboardCoordinateGetter(
      new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown' }),
      {
        active: 'item-1',
        currentCoordinates: { x: 10, y: 20 },
        context: {
          active: {
            id: 'item-1',
            data: { current: { kind: 'card' } },
          },
        },
      } as unknown as GetterArgs,
    );
    expect(cardCoords).toEqual({ x: 10, y: 45 });
  });

  test('renders column drag handle only for active project admins and removes moveLeft/moveRight from ColumnHeaderMenu', async () => {
    const user = userEvent.setup();

    const statuses: Status[] = [
      makeStatus({ id: STATUS_IDS.todo, name: '待办', position: 1, isDefault: true }),
      makeStatus({ id: STATUS_IDS.doing, name: '进行中', position: 2, isDefault: false, category: 'started' }),
    ];
    const board = buildBoard(statuses, [], false);
    const project = makeProject();
    const changeStatus = vi.fn().mockResolvedValue({ ok: true });
    const manageStatus = vi.fn().mockResolvedValue({ ok: true });

    const { rerender } = render(
      <Board
        board={board}
        project={project}
        statuses={statuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        admin
        swimlanes={false}
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={changeStatus}
        manageStatus={manageStatus}
        readOnly={false}
      />,
    );

    expect(screen.getByRole('button', { name: '拖动排序 待办列' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '拖动排序 进行中列' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: '列操作 进行中' }));
    const menu = await screen.findByRole('menu', { name: '进行中 列操作' });
    expect(within(menu).getByRole('menuitem', { name: '编辑状态' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: '停用' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: '左移' })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: '右移' })).not.toBeInTheDocument();

    // Non-admin sees zero column drag handles and zero column menus
    rerender(
      <Board
        board={board}
        project={project}
        statuses={statuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        admin={false}
        swimlanes={false}
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={changeStatus}
        manageStatus={manageStatus}
        readOnly={false}
      />,
    );
    expect(screen.queryByRole('button', { name: /拖动排序/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /列操作/ })).not.toBeInTheDocument();

    // Archived / read-only project sees zero column drag handles and zero column menus
    rerender(
      <Board
        board={board}
        project={makeProject({ archivedAt: '2026-12-20T00:00:00.000Z' })}
        statuses={statuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        admin
        swimlanes={false}
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={changeStatus}
        manageStatus={undefined}
        readOnly
      />,
    );
    expect(screen.queryByRole('button', { name: /拖动排序/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /列操作/ })).not.toBeInTheDocument();
  });

  test('reorders columns across multiple swimlanes including empty columns, preserves hidden/disabled slots, and does not mutate cards', async () => {
    const statuses: Status[] = [
      makeStatus({
        id: STATUS_IDS.todo,
        name: '待办',
        position: 1,
        enabled: true,
        isDefault: true,
        applicableTypes: ['task', 'requirement', 'defect'],
      }),
      makeStatus({
        id: STATUS_IDS.hiddenType,
        name: '仅需求状态',
        position: 2,
        enabled: true,
        isDefault: false,
        category: 'started',
        applicableTypes: ['requirement'],
      }),
      makeStatus({
        id: STATUS_IDS.disabledMid,
        name: '历史停用',
        position: 3,
        enabled: false,
        isDefault: false,
        category: 'started',
        applicableTypes: ['task', 'requirement', 'defect'],
      }),
      makeStatus({
        id: STATUS_IDS.doing,
        name: '进行中',
        position: 4,
        enabled: true,
        isDefault: false,
        category: 'started',
        applicableTypes: ['task', 'requirement', 'defect'],
      }),
      makeStatus({
        id: STATUS_IDS.done,
        name: '已完成',
        position: 5,
        enabled: true,
        isDefault: false,
        category: 'completed',
        applicableTypes: ['task', 'requirement', 'defect'],
      }),
    ];

    const cards = [
      makeBoardCard({
        id: ITEM_IDS.a1,
        number: 1,
        title: 'Alice 待办卡',
        statusId: STATUS_IDS.todo,
        assigneeId: USER_IDS.alice,
        assigneeName: 'Alice',
        assigneeActive: true,
      }),
      makeBoardCard({
        id: ITEM_IDS.a2,
        number: 2,
        title: 'Alice 完成卡',
        statusId: STATUS_IDS.done,
        assigneeId: USER_IDS.alice,
        assigneeName: 'Alice',
        assigneeActive: true,
      }),
      makeBoardCard({
        id: ITEM_IDS.b1,
        number: 3,
        title: 'Bob 进行中卡',
        statusId: STATUS_IDS.doing,
        assigneeId: USER_IDS.bob,
        assigneeName: 'Bob',
        assigneeActive: true,
      }),
    ];

    // Single-type filter ['task'] hides STATUS_IDS.hiddenType while STATUS_IDS.disabledMid is disabled.
    // Bob lane has empty 'todo' and 'done' columns.
    const board = buildBoard(statuses, cards, true, ['task']);
    const changeStatus = vi.fn().mockResolvedValue({ ok: true });
    const manageStatus = vi.fn().mockResolvedValue({ ok: true });

    const { container } = render(
      <Board
        board={board}
        project={makeProject()}
        statuses={statuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        members={[
          makeMember({ id: USER_IDS.alice, displayName: 'Alice' }),
          makeMember({ id: USER_IDS.bob, displayName: 'Bob' }),
        ]}
        admin
        swimlanes
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={changeStatus}
        manageStatus={manageStatus}
      />,
    );

    expect(getLaneColumnOrder(container, USER_IDS.alice)).toEqual([STATUS_IDS.todo, STATUS_IDS.doing, STATUS_IDS.done]);
    expect(getLaneColumnOrder(container, USER_IDS.bob)).toEqual([STATUS_IDS.todo, STATUS_IDS.doing, STATUS_IDS.done]);

    stubBoardColumnRects(container);

    // Drag '已完成' before '待办' from lane 2 (Bob, where '已完成' is empty)
    const bobLane = container.querySelector<HTMLElement>(`section[data-lane-id="${USER_IDS.bob}"]`)!;
    const bobDoneHandle = within(bobLane).getByRole('button', { name: '拖动排序 已完成列' });
    bobDoneHandle.focus();

    fireEvent.keyDown(bobDoneHandle, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowLeft', code: 'ArrowLeft' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowLeft', code: 'ArrowLeft' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    await waitFor(() => {
      expect(manageStatus).toHaveBeenCalledTimes(1);
    });
    expect(manageStatus).toHaveBeenCalledWith({
      kind: 'reorder-all',
      orderedIds: [STATUS_IDS.done, STATUS_IDS.hiddenType, STATUS_IDS.disabledMid, STATUS_IDS.todo, STATUS_IDS.doing],
    });
    expect(changeStatus).not.toHaveBeenCalled();

    // Both swimlanes reflect the new column order immediately
    expect(getLaneColumnOrder(container, USER_IDS.alice)).toEqual([STATUS_IDS.done, STATUS_IDS.todo, STATUS_IDS.doing]);
    expect(getLaneColumnOrder(container, USER_IDS.bob)).toEqual([STATUS_IDS.done, STATUS_IDS.todo, STATUS_IDS.doing]);

    // Every card remains in its original status column and assignee lane
    const aliceLane = container.querySelector<HTMLElement>(`section[data-lane-id="${USER_IDS.alice}"]`)!;
    expect(
      within(aliceLane.querySelector<HTMLElement>(`section[data-status-id="${STATUS_IDS.done}"]`)!).getByText(
        'Alice 完成卡',
      ),
    ).toBeInTheDocument();
    expect(
      within(aliceLane.querySelector<HTMLElement>(`section[data-status-id="${STATUS_IDS.todo}"]`)!).getByText(
        'Alice 待办卡',
      ),
    ).toBeInTheDocument();
    expect(
      within(bobLane.querySelector<HTMLElement>(`section[data-status-id="${STATUS_IDS.doing}"]`)!).getByText(
        'Bob 进行中卡',
      ),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(routerRefreshMock).toHaveBeenCalledTimes(1);
    });
  });

  test('blocks concurrent writes during save, rolls back all swimlanes with role=alert on failure, and ignores cancel/no-op', async () => {
    const statuses: Status[] = [
      makeStatus({ id: STATUS_IDS.todo, name: '待办', position: 1, enabled: true, isDefault: true }),
      makeStatus({
        id: STATUS_IDS.doing,
        name: '进行中',
        position: 2,
        enabled: true,
        isDefault: false,
        category: 'started',
      }),
      makeStatus({
        id: STATUS_IDS.done,
        name: '已完成',
        position: 3,
        enabled: true,
        isDefault: false,
        category: 'completed',
      }),
    ];

    const cards = [
      makeBoardCard({
        id: ITEM_IDS.a1,
        number: 1,
        title: 'Alice 卡',
        statusId: STATUS_IDS.todo,
        assigneeId: USER_IDS.alice,
        assigneeName: 'Alice',
        assigneeActive: true,
      }),
      makeBoardCard({
        id: ITEM_IDS.b1,
        number: 2,
        title: 'Bob 卡',
        statusId: STATUS_IDS.doing,
        assigneeId: USER_IDS.bob,
        assigneeName: 'Bob',
        assigneeActive: true,
      }),
    ];

    const board = buildBoard(statuses, cards, true);
    const changeStatus = vi.fn().mockResolvedValue({ ok: true });
    let resolveSave!: (value: { ok: true } | { ok: false; error: string }) => void;
    const manageStatus = vi.fn().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );

    const { container } = render(
      <Board
        board={board}
        project={makeProject()}
        statuses={statuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        members={[
          makeMember({ id: USER_IDS.alice, displayName: 'Alice' }),
          makeMember({ id: USER_IDS.bob, displayName: 'Bob' }),
        ]}
        admin
        swimlanes
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={changeStatus}
        manageStatus={manageStatus}
      />,
    );

    stubBoardColumnRects(container);

    // 1. Keyboard cancel (Space -> ArrowLeft -> Escape) is a strict no-op
    const aliceLane = container.querySelector<HTMLElement>(`section[data-lane-id="${USER_IDS.alice}"]`)!;
    const aliceDoneHandle = within(aliceLane).getByRole('button', { name: '拖动排序 已完成列' });
    aliceDoneHandle.focus();

    fireEvent.keyDown(aliceDoneHandle, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowLeft', code: 'ArrowLeft' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await flushTick();

    expect(manageStatus).not.toHaveBeenCalled();
    expect(getLaneColumnOrder(container, USER_IDS.alice)).toEqual([STATUS_IDS.todo, STATUS_IDS.doing, STATUS_IDS.done]);

    // 2. Same-slot drop (Space -> Space) is a strict no-op
    fireEvent.keyDown(aliceDoneHandle, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();
    expect(manageStatus).not.toHaveBeenCalled();

    // 3. Valid reorder triggers deferred save, disables all handles, blocks concurrent drag
    fireEvent.keyDown(aliceDoneHandle, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowLeft', code: 'ArrowLeft' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    expect(manageStatus).toHaveBeenCalledTimes(1);
    expect(getLaneColumnOrder(container, USER_IDS.alice)).toEqual([STATUS_IDS.todo, STATUS_IDS.done, STATUS_IDS.doing]);
    expect(getLaneColumnOrder(container, USER_IDS.bob)).toEqual([STATUS_IDS.todo, STATUS_IDS.done, STATUS_IDS.doing]);

    for (const handle of container.querySelectorAll<HTMLButtonElement>('[data-col-drag-status]')) {
      expect(handle).toBeDisabled();
    }

    // Attempt second drag while pending -> blocked
    const aliceTodoHandle = within(aliceLane).getByRole('button', { name: '拖动排序 待办列' });
    fireEvent.keyDown(aliceTodoHandle, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowRight', code: 'ArrowRight' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();
    expect(manageStatus).toHaveBeenCalledTimes(1);

    // 4. Failure rolls back all swimlanes, shows role="alert", and restores focus to dragged handle
    await act(async () => {
      resolveSave({ ok: false, error: '无法修改状态。' });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(getLaneColumnOrder(container, USER_IDS.alice)).toEqual([
        STATUS_IDS.todo,
        STATUS_IDS.doing,
        STATUS_IDS.done,
      ]);
      expect(getLaneColumnOrder(container, USER_IDS.bob)).toEqual([STATUS_IDS.todo, STATUS_IDS.doing, STATUS_IDS.done]);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('无法修改状态。');
    expect(routerRefreshMock).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(document.activeElement).toBe(
        aliceLane.querySelector<HTMLButtonElement>(`[data-col-drag-status="${STATUS_IDS.done}"]`),
      );
    });
  });

  test('handles ArrowLeft immediately after Space before any timer tick during column keyboard drag', async () => {
    const statuses = [
      makeStatus({ id: STATUS_IDS.todo, name: '待办', position: 1, enabled: true, isDefault: true }),
      makeStatus({
        id: STATUS_IDS.doing,
        name: '进行中',
        position: 2,
        enabled: true,
        isDefault: false,
        category: 'started',
      }),
      makeStatus({
        id: STATUS_IDS.done,
        name: '已完成',
        position: 3,
        enabled: true,
        isDefault: false,
        category: 'completed',
      }),
    ];
    const cards = [
      makeBoardCard({
        id: ITEM_IDS.a1,
        number: 1,
        title: 'Alice 卡',
        statusId: STATUS_IDS.todo,
        assigneeId: USER_IDS.alice,
        assigneeName: 'Alice',
        assigneeActive: true,
      }),
    ];
    const board = buildBoard(statuses, cards, true);
    const manageStatus = vi.fn().mockResolvedValue({ ok: true });
    const { container } = render(
      <Board
        board={board}
        project={makeProject()}
        statuses={statuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        members={[makeMember({ id: USER_IDS.alice, displayName: 'Alice' })]}
        admin
        swimlanes
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={vi.fn().mockResolvedValue({ ok: true })}
        manageStatus={manageStatus}
      />,
    );

    stubBoardColumnRects(container);

    const aliceLane = container.querySelector<HTMLElement>(`section[data-lane-id="${USER_IDS.alice}"]`)!;
    const aliceDoneHandle = within(aliceLane).getByRole('button', { name: '拖动排序 已完成列' });
    aliceDoneHandle.focus();

    // Start keyboard drag and immediately dispatch ArrowLeft + Space before setTimeout(0) can run
    fireEvent.keyDown(aliceDoneHandle, { key: ' ', code: 'Space' });
    const arrowLeft = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      code: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      aliceDoneHandle.dispatchEvent(arrowLeft);
    });

    expect(arrowLeft.defaultPrevented).toBe(true);

    const dropSpace = new KeyboardEvent('keydown', {
      key: ' ',
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      aliceDoneHandle.dispatchEvent(dropSpace);
    });
    await flushTick();

    expect(manageStatus).toHaveBeenCalledTimes(1);
    expect(manageStatus).toHaveBeenCalledWith({
      kind: 'reorder-all',
      orderedIds: [STATUS_IDS.todo, STATUS_IDS.done, STATUS_IDS.doing],
    });
  });

  test('cancels active keyboard drag and clears overlay when drag source node disconnects without swallowing next key', async () => {
    const statuses: Status[] = [
      makeStatus({ id: STATUS_IDS.todo, name: '待办', position: 1, enabled: true, isDefault: true }),
      makeStatus({
        id: STATUS_IDS.doing,
        name: '进行中',
        position: 2,
        enabled: true,
        isDefault: false,
        category: 'started',
      }),
      makeStatus({
        id: STATUS_IDS.done,
        name: '已完成',
        position: 3,
        enabled: true,
        isDefault: false,
        category: 'completed',
      }),
    ];
    const board = buildBoard(statuses, [], false);
    const manageStatus = vi.fn().mockResolvedValue({ ok: true });
    const { container } = render(
      <Board
        board={board}
        project={makeProject()}
        statuses={statuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        admin
        swimlanes={false}
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={vi.fn().mockResolvedValue({ ok: true })}
        manageStatus={manageStatus}
      />,
    );

    stubBoardColumnRects(container);
    const doneHandle = screen.getByRole('button', { name: '拖动排序 已完成列' });
    doneHandle.focus();

    fireEvent.keyDown(doneHandle, { key: ' ', code: 'Space' });
    await flushTick();
    expect(screen.getByTestId('board-column-drag-overlay')).toBeInTheDocument();

    // Disconnect the dragged column section from DOM while keyboard drag is active
    const doneSection = container.querySelector<HTMLElement>(`section[data-status-id="${STATUS_IDS.done}"]`)!;
    doneSection.remove();

    const nextKey = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      code: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      document.dispatchEvent(nextKey);
    });
    await flushTick();

    // Must not swallow user's next keydown and must cancel active drag (overlay cleared, remaining handles enabled)
    expect(nextKey.defaultPrevented).toBe(false);
    expect(screen.queryByTestId('board-column-drag-overlay')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '拖动排序 待办列' })).toBeEnabled();
    expect(manageStatus).not.toHaveBeenCalled();
  });

  test('clears optimistic column order once server order diverges so ABC -> BAC -> ABC refresh is not overwritten', async () => {
    const todo = makeStatus({ id: STATUS_IDS.todo, name: '待办', position: 1, enabled: true, isDefault: true });
    const doing = makeStatus({
      id: STATUS_IDS.doing,
      name: '进行中',
      position: 2,
      enabled: true,
      isDefault: false,
      category: 'started',
    });
    const done = makeStatus({
      id: STATUS_IDS.done,
      name: '已完成',
      position: 3,
      enabled: true,
      isDefault: false,
      category: 'completed',
    });

    const abcStatuses = [todo, doing, done];
    const bacStatuses = [
      { ...doing, position: 1 },
      { ...todo, position: 2 },
      { ...done, position: 3 },
    ];
    const manageStatus = vi.fn().mockResolvedValue({ ok: true });
    const changeStatus = vi.fn().mockResolvedValue({ ok: true });

    const { container, rerender } = render(
      <Board
        board={buildBoard(abcStatuses, [], false)}
        project={makeProject()}
        statuses={abcStatuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        admin
        swimlanes={false}
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={changeStatus}
        manageStatus={manageStatus}
      />,
    );

    stubBoardColumnRects(container);
    const doingHandle = screen.getByRole('button', { name: '拖动排序 进行中列' });
    doingHandle.focus();

    fireEvent.keyDown(doingHandle, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowLeft', code: 'ArrowLeft' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    await waitFor(() => {
      expect(manageStatus).toHaveBeenCalledTimes(1);
    });
    expect(getLaneColumnOrder(container, 'all')).toEqual([STATUS_IDS.doing, STATUS_IDS.todo, STATUS_IDS.done]);

    // Server refresh delivers BAC
    rerender(
      <Board
        board={buildBoard(bacStatuses, [], false)}
        project={makeProject()}
        statuses={bacStatuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        admin
        swimlanes={false}
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={changeStatus}
        manageStatus={manageStatus}
      />,
    );
    expect(getLaneColumnOrder(container, 'all')).toEqual([STATUS_IDS.doing, STATUS_IDS.todo, STATUS_IDS.done]);

    // Later server refresh restores ABC — stale optimistic BAC must NOT override fresh ABC
    rerender(
      <Board
        board={buildBoard(abcStatuses, [], false)}
        project={makeProject()}
        statuses={abcStatuses}
        workflow={makeWorkflow(STATUS_IDS.todo)}
        admin
        swimlanes={false}
        ignoredFilter={false}
        toggleHref="/projects/1/board"
        changeStatus={changeStatus}
        manageStatus={manageStatus}
      />,
    );
    expect(getLaneColumnOrder(container, 'all')).toEqual([STATUS_IDS.todo, STATUS_IDS.doing, STATUS_IDS.done]);
  });

  test('does not steal focus from another control after pointer drag or when user moves focus during in-flight keyboard reorder', async () => {
    const statuses: Status[] = [
      makeStatus({ id: STATUS_IDS.todo, name: '待办', position: 1, enabled: true, isDefault: true }),
      makeStatus({
        id: STATUS_IDS.doing,
        name: '进行中',
        position: 2,
        enabled: true,
        isDefault: false,
        category: 'started',
      }),
      makeStatus({
        id: STATUS_IDS.done,
        name: '已完成',
        position: 3,
        enabled: true,
        isDefault: false,
        category: 'completed',
      }),
    ];
    let resolvePointerSave!: (value: { ok: true }) => void;
    let resolveKeyboardSave!: (value: { ok: true }) => void;
    const manageStatus = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (resolvePointerSave = resolve)))
      .mockImplementationOnce(() => new Promise((resolve) => (resolveKeyboardSave = resolve)));

    const { container } = render(
      <div>
        <input aria-label="外部输入框" />
        <Board
          board={buildBoard(statuses, [], false)}
          project={makeProject()}
          statuses={statuses}
          workflow={makeWorkflow(STATUS_IDS.todo)}
          admin
          swimlanes={false}
          ignoredFilter={false}
          toggleHref="/projects/1/board"
          changeStatus={vi.fn().mockResolvedValue({ ok: true })}
          manageStatus={manageStatus}
        />
      </div>,
    );

    stubBoardColumnRects(container);
    const externalInput = screen.getByLabelText('外部输入框');

    // 1. Pointer drag column '进行中' (left=220) to '待办' (left=0)
    const doingHandle = screen.getByRole('button', { name: '拖动排序 进行中列' });
    fireEvent.pointerDown(doingHandle, { isPrimary: true, button: 0, clientX: 228, clientY: 16 });
    fireEvent.pointerMove(document, { isPrimary: true, clientX: 215, clientY: 16 });
    fireEvent.pointerMove(document, { isPrimary: true, clientX: 40, clientY: 16 });
    fireEvent.pointerUp(document, { isPrimary: true, clientX: 40, clientY: 16 });
    await flushTick();

    expect(manageStatus).toHaveBeenCalledTimes(1);
    externalInput.focus();
    expect(document.activeElement).toBe(externalInput);

    await act(async () => {
      resolvePointerSave({ ok: true });
      await Promise.resolve();
    });
    await flushTick();
    expect(document.activeElement).toBe(externalInput);

    // 2. Keyboard drag where user actively moves focus to externalInput before save completes
    const doneHandle = screen.getByRole('button', { name: '拖动排序 已完成列' });
    doneHandle.focus();
    fireEvent.keyDown(doneHandle, { key: ' ', code: 'Space' });
    await flushTick();
    fireEvent.keyDown(document, { key: 'ArrowLeft', code: 'ArrowLeft' });
    await flushTick();
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await flushTick();

    expect(manageStatus).toHaveBeenCalledTimes(2);
    externalInput.focus();
    expect(document.activeElement).toBe(externalInput);

    await act(async () => {
      resolveKeyboardSave({ ok: true });
      await Promise.resolve();
    });
    await flushTick();
    expect(document.activeElement).toBe(externalInput);
  });
});
