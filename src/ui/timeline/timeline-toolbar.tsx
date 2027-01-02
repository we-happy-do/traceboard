'use client';

import { Crosshair, ListTree, Search, Users, X } from 'lucide-react';
import { useQueryStates } from 'nuqs';
import { useTransition } from 'react';
import type { CreateItemInlineInput, CreateItemInlineResult } from '@/actions/project';
import { cn } from '@/lib/utils';
import type { ProjectMember, ProjectRef } from '@/server/projects/access';
import type { MessageKey } from '@/shared/i18n';
import type { ProjectItemTemplatesMap } from '@/shared/item-templates';
import type { QuickFilterKey } from '@/shared/quick-filters';
import type { TimelineGroupBy, TimelineScale } from '@/shared/timeline-model';
import { type Filters, type ViewConfig } from '@/shared/view-config';
import type { CustomFieldDef, Status } from '@/shared/work-item-types';
import type { ProjectWorkflowConfig } from '@/shared/workflow-helpers';
import { useLocale } from '@/ui/i18n/locale-context';
import { withQueryParams } from '@/ui/table/toolbar-filters';
import { FilterMenuPopover } from '@/ui/workspace/filter-menu-popover';
import { ActiveFilterBar } from '@/ui/workspace/active-filter-bar';
import { CreateItemDialog } from '@/ui/workspace/create-item-dialog';
import { SERVER_QUERY_OPTIONS, workspaceConfigPatch, workspaceQueryParsers } from '@/ui/workspace/query-parsers';
import { QuickFilterBar } from '@/ui/workspace/quick-filter-bar';
import { syncHrefSearchQuery, useWorkspaceSearchSync } from '@/ui/workspace/use-workspace-search-sync';
import { wsBtn, wsToolbarIconBtn } from '@/ui/workspace/styles';

type Props = {
  project: ProjectRef;
  href: string;
  config: ViewConfig;
  viewUnavailable?: boolean;
  search: string;
  quickFilters: QuickFilterKey[];
  scale: TimelineScale;
  group: TimelineGroupBy;
  showConnectors: boolean;
  hasTodayInViewport: boolean;
  members: ProjectMember[];
  statuses: Status[];
  customFields?: CustomFieldDef[];
  workflow?: ProjectWorkflowConfig;
  canCreate: boolean;
  createItem?: (raw: CreateItemInlineInput) => Promise<CreateItemInlineResult>;
  itemTemplates?: ProjectItemTemplatesMap;
  onScrollToday: () => void;
  onToggleConnectors: (next: boolean) => void;
};

const scaleOptions: readonly { value: TimelineScale; labelKey: MessageKey }[] = [
  { value: 'day', labelKey: 'ins.tl.scaleDay' },
  { value: 'week', labelKey: 'ins.tl.scaleWeek' },
];

const groupOptions: readonly { value: TimelineGroupBy; labelKey: MessageKey }[] = [
  { value: 'hierarchy', labelKey: 'ins.tl.groupHierarchy' },
  { value: 'assignee', labelKey: 'ins.tl.groupAssignee' },
];

/**
 * Toolbar for the project timeline tab: search, quick filters, filter popover, group/scale switchers, today scroll, and connector toggle.
 */
export function TimelineToolbar({
  project,
  href,
  config,
  viewUnavailable = false,
  search,
  quickFilters,
  scale,
  group,
  showConnectors,
  hasTodayInViewport,
  members,
  statuses,
  customFields = [],
  workflow,
  canCreate,
  createItem,
  itemTemplates,
  onScrollToday,
  onToggleConnectors,
}: Props) {
  const { t } = useLocale();
  const [, startTransition] = useTransition();
  const [workspaceQuery, setWorkspaceQuery] = useQueryStates(workspaceQueryParsers, {
    ...SERVER_QUERY_OPTIONS,
    startTransition,
  });

  const currentFilters =
    viewUnavailable && workspaceQuery.view ? config.filters : (workspaceQuery.config?.filters ?? config.filters);
  const { searchInput, handleSearchChange, handleCompositionStart, handleCompositionEnd, submitSearch, clearSearch } =
    useWorkspaceSearchSync({
      search,
      clientQuery: workspaceQuery.q,
      setWorkspaceQuery,
    });

  const activeScale = workspaceQuery.scale ?? scale;
  const activeGroup = workspaceQuery.group ?? group;
  const effectiveHref = withQueryParams(syncHrefSearchQuery(href, workspaceQuery.q), {
    tab: 'timeline',
    scale: activeScale === 'week' ? null : activeScale,
    group: activeGroup === 'hierarchy' ? null : activeGroup,
  });

  function applyFilters(nextFilters: Filters) {
    void setWorkspaceQuery(
      workspaceConfigPatch({ ...config, filters: nextFilters }, viewUnavailable),
      SERVER_QUERY_OPTIONS,
    );
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label={t('ins.tl.toolbarAria')}
        className="mb-3 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <form role="search" onSubmit={submitSearch} className="inline-flex max-w-full items-center gap-1">
            <span className="relative inline-flex max-w-full items-center">
              <Search
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 text-muted-foreground"
              />
              <input
                aria-label={t('ins.tl.searchPlaceholder')}
                name="q"
                type="search"
                placeholder={t('workspace.searchPlaceholder')}
                value={searchInput}
                maxLength={240}
                onChange={handleSearchChange}
                onCompositionStart={handleCompositionStart}
                onCompositionEnd={handleCompositionEnd}
                className="h-8 w-44 max-w-full rounded-sm border border-border bg-secondary pr-7 pl-7 text-[13px] text-foreground placeholder:text-muted-foreground sm:w-40"
              />
              {searchInput.length > 0 && (
                <button
                  type="button"
                  aria-label={t('ins.tl.clearSearch')}
                  onClick={clearSearch}
                  className="absolute right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X size={14} strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </span>
            <button type="submit" className={wsBtn()}>
              {t('ins.tl.search')}
            </button>
          </form>

          <QuickFilterBar active={quickFilters} href={effectiveHref} includeOpen />

          <FilterMenuPopover
            iconOnly
            label={t('ins.tl.filter')}
            filters={currentFilters}
            members={members}
            statuses={statuses}
            customFields={customFields}
            onUpdateFilters={applyFilters}
          />
        </div>
        <div className="flex min-w-0 flex-auto flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label={t('ins.tl.groupAria')}
            className="inline-flex h-8 items-center rounded-md border border-border bg-secondary p-0.5"
          >
            {groupOptions.map((option) => {
              const active = activeGroup === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void setWorkspaceQuery({ group: option.value }, SERVER_QUERY_OPTIONS)}
                  className={cn(
                    'inline-flex h-7 cursor-pointer items-center gap-1 rounded-[4px] px-2 text-xs whitespace-nowrap transition-colors',
                    active
                      ? 'bg-card font-semibold text-[var(--ws-primary)] shadow-xs'
                      : 'font-medium text-[var(--ws-text-secondary)] hover:text-foreground',
                  )}
                >
                  {option.value === 'hierarchy' ? (
                    <ListTree size={14} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Users size={14} strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{t(option.labelKey)}</span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label={t('ins.tl.scaleAria')}
            className="inline-flex h-8 items-center rounded-md border border-border bg-secondary p-0.5"
          >
            {scaleOptions.map((option) => {
              const active = activeScale === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void setWorkspaceQuery({ scale: option.value }, SERVER_QUERY_OPTIONS)}
                  className={cn(
                    'inline-flex h-7 cursor-pointer items-center justify-center rounded-[4px] px-2.5 text-xs whitespace-nowrap transition-colors',
                    active
                      ? 'bg-card font-semibold text-[var(--ws-primary)] shadow-xs'
                      : 'font-medium text-[var(--ws-text-secondary)] hover:text-foreground',
                  )}
                >
                  {t(option.labelKey)}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className={wsToolbarIconBtn()}
            disabled={!hasTodayInViewport}
            aria-label={t('ins.tl.today')}
            title={hasTodayInViewport ? t('ins.tl.scrollToday') : t('ins.tl.noTodayInRange')}
            data-icon-only="true"
            onClick={onScrollToday}
          >
            <Crosshair size={16} strokeWidth={1.75} aria-hidden="true" />
            <span className="sr-only">{t('ins.tl.today')}</span>
          </button>

          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm border border-transparent px-2.5 text-[13px] font-medium whitespace-nowrap text-foreground hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-subtle)]">
            <input
              type="checkbox"
              checked={showConnectors}
              onChange={(event) => onToggleConnectors(event.target.checked)}
              className="size-3.5 accent-[var(--ws-primary)]"
            />
            <span>{t('ins.tl.connectors')}</span>
          </label>
          {canCreate && createItem && (
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <CreateItemDialog
                project={project}
                statuses={statuses}
                workflow={workflow}
                members={members}
                customFields={customFields}
                itemTemplates={itemTemplates}
                createAction={createItem}
              />
            </div>
          )}
        </div>
      </div>
      <ActiveFilterBar
        t={t}
        filters={currentFilters}
        statuses={statuses}
        members={members}
        customFields={customFields}
        onUpdateFilters={applyFilters}
      />
    </>
  );
}
