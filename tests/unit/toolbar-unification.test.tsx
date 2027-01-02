// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultCardFields } from '@/shared/board-model';
import { defaultView } from '@/shared/view-config';
import { BoardToolbar } from '@/ui/board/board-toolbar';
import { GroupCollapseToggle, ParentCollapseToggle } from '@/ui/table/collapse-toggles';
import { TableToolbar } from '@/ui/table/toolbar';
import { TimelineToolbar } from '@/ui/timeline/timeline-toolbar';
import { FilterMenuPopover } from '@/ui/workspace/filter-menu-popover';
import { makeProject, makeStatus, renderWithLocale, UI_IDS } from '../support/ui-fixtures';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

afterEach(cleanup);

const baseStatuses = [makeStatus({ id: UI_IDS.statusTodo, name: '待办' })];

describe('三视图工具栏风格统一与图标去重', () => {
  it('看板页工具栏次级操作为 32px 无边框幽灵纯图标，且使用去重后的语义图标', () => {
    const r = renderWithLocale(
      'zh-CN',
      <NuqsTestingAdapter hasMemory>
        <BoardToolbar
          href="/projects/test?tab=board"
          config={defaultView}
          search=""
          quickFilters={[]}
          members={[]}
          swimlanes={false}
          ignoredFilter={false}
          toggleHref="/projects/test?tab=board&swimlanes=assignee"
          cardFields={defaultCardFields}
          onChangeCardFields={vi.fn()}
          admin
          onOpenStatusManager={vi.fn()}
          project={makeProject()}
          statuses={baseStatuses}
        />
      </NuqsTestingAdapter>,
    );

    const filterBtn = screen.getByRole('button', { name: '筛选' });
    expect(filterBtn).toHaveAttribute('data-icon-only', 'true');
    expect(filterBtn).toHaveAttribute('title', '筛选');
    expect(filterBtn).toHaveClass('h-8');
    expect(filterBtn.querySelector('span.sr-only')).toHaveTextContent('筛选');

    const swimlaneLink = screen.getByRole('link', { name: '按负责人分泳道' });
    expect(swimlaneLink).toHaveAttribute('title', '按负责人分泳道');
    expect(swimlaneLink).toHaveClass('h-8', 'w-8', 'border-transparent', 'bg-transparent');
    expect(swimlaneLink.querySelector('span.sr-only')).toHaveTextContent('按负责人分泳道');
    expect(swimlaneLink.querySelector('svg.lucide-rows-3')).not.toBeNull();
    expect(swimlaneLink.querySelector('svg.lucide-layers')).toBeNull();

    const cardFieldsBtn = screen.getByRole('button', { name: '卡片字段' });
    expect(cardFieldsBtn).toHaveAttribute('data-icon-only', 'true');
    expect(cardFieldsBtn).toHaveAttribute('title', '卡片字段');
    expect(cardFieldsBtn).toHaveClass('h-8', 'w-8', 'border-transparent', 'bg-transparent');
    expect(cardFieldsBtn.querySelector('span.sr-only')).toHaveTextContent('卡片字段');
    expect(cardFieldsBtn.querySelector('svg.lucide-layout-list')).not.toBeNull();
    expect(cardFieldsBtn.querySelector('svg.lucide-columns-3')).toBeNull();

    const manageStatusesBtn = screen.getByRole('button', { name: '管理状态' });
    expect(manageStatusesBtn).toHaveAttribute('title', '管理状态');
    expect(manageStatusesBtn).toHaveClass('h-8', 'w-8', 'border-transparent', 'bg-transparent');
    expect(manageStatusesBtn.querySelector('span.sr-only')).toHaveTextContent('管理状态');
    expect(manageStatusesBtn.querySelector('svg.lucide-workflow')).not.toBeNull();
    expect(manageStatusesBtn.querySelector('svg.lucide-settings')).toBeNull();

    r.unmount();

    renderWithLocale(
      'en',
      <NuqsTestingAdapter hasMemory>
        <BoardToolbar
          href="/projects/test?tab=board"
          config={{ ...defaultView, filters: { priorities: ['high'] } }}
          search=""
          quickFilters={[]}
          members={[]}
          swimlanes
          ignoredFilter={false}
          toggleHref="/projects/test?tab=board"
          cardFields={defaultCardFields}
          onChangeCardFields={vi.fn()}
          admin
          onOpenStatusManager={vi.fn()}
          project={makeProject()}
          statuses={baseStatuses}
        />
      </NuqsTestingAdapter>,
    );

    const activeSwimlane = screen.getByRole('link', { name: 'Hide swimlanes' });
    expect(activeSwimlane).toHaveAttribute('data-active', 'true');
    expect(activeSwimlane).toHaveAttribute('title', 'Hide swimlanes');
    expect(activeSwimlane).toHaveClass('h-8', 'w-8', 'border-primary', 'bg-[var(--ws-primary-soft)]', 'text-primary');

    const activeFilter = screen.getByRole('button', { name: /^Filter/ });
    expect(activeFilter).toHaveAttribute('data-icon-only', 'true');
    expect(activeFilter).toHaveAttribute('data-active', 'true');
    expect(activeFilter).toHaveClass(
      'h-8',
      'border-primary',
      'bg-[var(--ws-primary-soft)]',
      'text-primary',
      'hover:border-primary',
    );
    expect(activeFilter.querySelector('.ws-popover-badge')).toHaveTextContent('1');

    expect(screen.getByRole('button', { name: 'Card fields' })).toHaveAttribute('title', 'Card fields');
    expect(screen.getByRole('button', { name: 'Manage columns' })).toHaveAttribute('title', 'Manage columns');
  });

  it('时间线页工具栏筛选与今天为 32px 无边框幽灵纯图标，且保留层级分组 ListTree 图标与双语无障碍文案', () => {
    const r = renderWithLocale(
      'zh-CN',
      <NuqsTestingAdapter hasMemory>
        <TimelineToolbar
          project={makeProject()}
          href="/projects/test?tab=timeline"
          config={defaultView}
          search=""
          quickFilters={[]}
          scale="week"
          group="hierarchy"
          showConnectors
          hasTodayInViewport
          members={[]}
          statuses={baseStatuses}
          canCreate={false}
          onScrollToday={vi.fn()}
          onToggleConnectors={vi.fn()}
        />
      </NuqsTestingAdapter>,
    );

    const filterBtn = screen.getByRole('button', { name: '筛选' });
    expect(filterBtn).toHaveAttribute('data-icon-only', 'true');
    expect(filterBtn).toHaveAttribute('title', '筛选');
    expect(filterBtn).toHaveClass('h-8', 'w-8', 'border-transparent', 'bg-transparent');

    const todayBtn = screen.getByRole('button', { name: '今天' });
    expect(todayBtn).toHaveAttribute('title', '定位到今日线');
    expect(todayBtn).toHaveClass('h-8', 'w-8', 'border-transparent', 'bg-transparent');
    expect(todayBtn.querySelector('span.sr-only')).toHaveTextContent('今天');
    expect(todayBtn.querySelector('svg.lucide-crosshair')).not.toBeNull();
    expect(todayBtn).not.toBeDisabled();

    const hierarchyBtn = screen.getByRole('button', { name: '层级树' });
    expect(hierarchyBtn.querySelector('svg.lucide-list-tree')).not.toBeNull();

    r.unmount();

    renderWithLocale(
      'en',
      <NuqsTestingAdapter hasMemory>
        <TimelineToolbar
          project={makeProject()}
          href="/projects/test?tab=timeline"
          config={{ ...defaultView, filters: { types: ['task'] } }}
          search=""
          quickFilters={[]}
          scale="week"
          group="hierarchy"
          showConnectors
          hasTodayInViewport={false}
          members={[]}
          statuses={baseStatuses}
          canCreate={false}
          onScrollToday={vi.fn()}
          onToggleConnectors={vi.fn()}
        />
      </NuqsTestingAdapter>,
    );

    const activeTimelineFilter = screen.getByRole('button', { name: /^Filter/ });
    expect(activeTimelineFilter).toHaveAttribute('data-icon-only', 'true');
    expect(activeTimelineFilter).toHaveAttribute('data-active', 'true');
    expect(activeTimelineFilter).toHaveClass(
      'h-8',
      'border-primary',
      'bg-[var(--ws-primary-soft)]',
      'text-primary',
      'hover:border-primary',
    );
    expect(activeTimelineFilter.querySelector('.ws-popover-badge')).toHaveTextContent('1');

    const disabledToday = screen.getByRole('button', { name: 'Today' });
    expect(disabledToday).toBeDisabled();
    expect(disabledToday).toHaveAttribute('title', 'Today is outside the current timeline range');
    expect(disabledToday.querySelector('span.sr-only')).toHaveTextContent('Today');
  });

  it('表格页工具栏高度对齐 32px，视图图标改为 Bookmark，折叠按钮为幽灵纯图标且父子项改用 Chevrons', () => {
    renderWithLocale(
      'zh-CN',
      <NuqsTestingAdapter hasMemory>
        <TableToolbar
          project={makeProject()}
          path="/projects/test"
          scopeValue="all"
          config={defaultView}
          search=""
          href="/projects/test"
          exportHref="/api/export"
          archived={false}
          canCreate={false}
          views={[]}
          admin={false}
          statuses={baseStatuses}
          members={[]}
          createView={vi.fn()}
          updateView={vi.fn()}
          removeView={vi.fn()}
          createItem={vi.fn()}
          groupCollapse={{ anyExpanded: false, onToggle: vi.fn() }}
          parentCollapse={{ anyExpanded: false, onToggle: vi.fn() }}
        />
      </NuqsTestingAdapter>,
    );

    const viewsBtn = screen.getByRole('button', { name: '视图' });
    expect(viewsBtn).toHaveClass('h-8');
    expect(viewsBtn).not.toHaveAttribute('data-icon-only');
    expect(viewsBtn.querySelector('svg.lucide-bookmark')).not.toBeNull();
    expect(viewsBtn.querySelector('svg.lucide-columns-3')).toBeNull();

    const searchInput = screen.getByRole('searchbox', { name: '搜索标题或编号' });
    expect(searchInput).toHaveClass('h-8');
    expect(screen.getByRole('button', { name: '搜索' })).toHaveClass('h-8');

    const groupBtn = screen.getByRole('button', { name: '分组' });
    expect(groupBtn).toHaveAttribute('data-icon-only', 'true');
    expect(groupBtn).not.toHaveAttribute('data-active');
    expect(groupBtn.querySelector('svg.lucide-layers')).not.toBeNull();

    const sortBtn = screen.getByRole('button', { name: /^排序/ });
    expect(sortBtn).toHaveAttribute('data-icon-only', 'true');
    expect(sortBtn).toHaveAttribute('data-active', 'true');
    expect(sortBtn).toHaveClass('h-8', 'border-primary', 'bg-[var(--ws-primary-soft)]', 'text-primary');
    expect(sortBtn.querySelector('.ws-popover-badge')).toHaveTextContent('1');

    const expandGroups = screen.getByRole('button', { name: '展开全部分组' });
    expect(expandGroups).toHaveClass('h-8', 'w-8', 'border-transparent', 'bg-transparent');

    const expandParents = screen.getByRole('button', { name: '展开全部子工作项' });
    expect(expandParents).toHaveClass('h-8', 'w-8', 'border-transparent', 'bg-transparent');
    expect(expandParents.querySelector('svg.lucide-chevrons-up-down')).not.toBeNull();
    expect(expandParents.querySelector('svg.lucide-list-tree')).toBeNull();
  });

  it('ParentCollapseToggle 展开态使用 ChevronsDownUp 而非 ListCollapse，GroupCollapseToggle 保持 32px 幽灵态', () => {
    renderWithLocale(
      'zh-CN',
      <>
        <GroupCollapseToggle anyExpanded onToggle={vi.fn()} />
        <ParentCollapseToggle anyExpanded onToggle={vi.fn()} />
      </>,
    );

    const collapseGroups = screen.getByRole('button', { name: '收起全部分组' });
    expect(collapseGroups).toHaveClass('h-8', 'w-8', 'border-transparent', 'bg-transparent');

    const collapseParents = screen.getByRole('button', { name: '收起全部子工作项' });
    expect(collapseParents).toHaveClass('h-8', 'w-8', 'border-transparent', 'bg-transparent');
    expect(collapseParents.querySelector('svg.lucide-chevrons-down-up')).not.toBeNull();
    expect(collapseParents.querySelector('svg.lucide-list-collapse')).toBeNull();
  });

  it('FilterMenuPopover 内部「类型」字段使用 Shapes 图标而非 Layers', () => {
    renderWithLocale(
      'zh-CN',
      <FilterMenuPopover
        iconOnly
        label="筛选"
        filters={{}}
        statuses={baseStatuses}
        members={[]}
        customFields={[]}
        onUpdateFilters={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '筛选' }));
    const typeFieldBtn = screen.getByRole('button', { name: '类型' });
    expect(typeFieldBtn.querySelector('svg.lucide-shapes')).not.toBeNull();
    expect(typeFieldBtn.querySelector('svg.lucide-layers')).toBeNull();
  });

  it('globals.css 工具栏透明边框规则排除激活态 [data-active="true"]，避免覆盖带角标按钮的主色边框', () => {
    const css = fs.readFileSync(path.resolve(import.meta.dirname, '../../src/app/globals.css'), 'utf8');
    expect(css).toContain(
      ".ws-main [role='toolbar'] .ws-popover-trigger:not(:hover, [aria-expanded='true'], [data-active='true'])",
    );
  });
});
