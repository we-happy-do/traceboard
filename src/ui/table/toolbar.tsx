'use client';

import { Columns3, Download, MoreHorizontal, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useQueryStates } from 'nuqs';
import { useState, useTransition } from 'react';
import { useLocale } from '@/ui/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { CreateItemInlineInput, CreateItemInlineResult } from '@/actions/project';
import type { ProjectMember, ProjectRef } from '@/server/projects/access';
import type { SavedView } from '@/server/views/preferences';
import {
  customFieldColumnKey,
  parseCustomFieldKey,
  serializeViewConfigKey,
  type BuiltinColumnKey,
  type BuiltinGroupKey,
  type ColumnKey,
  type GroupKey,
  type ViewConfig,
} from '@/shared/view-config';
import type { ProjectItemTemplatesMap } from '@/shared/item-templates';
import type { QuickFilterKey } from '@/shared/quick-filters';
import type { CustomFieldDef, Status } from '@/shared/work-item-types';
import type { ProjectWorkflowConfig } from '@/shared/workflow-helpers';
import { FilterMenuPopover } from '@/ui/workspace/filter-menu-popover';
import { ActiveFilterBar } from '@/ui/workspace/active-filter-bar';
import { CreateItemDialog, type SelectedParentRef } from '@/ui/workspace/create-item-dialog';
import { syncHrefSearchQuery, useWorkspaceSearchSync } from '@/ui/workspace/use-workspace-search-sync';
import { WorkspacePopover } from '@/ui/workspace/popover';
import { SERVER_QUERY_OPTIONS, workspaceConfigPatch, workspaceQueryParsers } from '@/ui/workspace/query-parsers';
import { QuickFilterBar } from '@/ui/workspace/quick-filter-bar';
import { SortableList, SortableRow } from '@/ui/workspace/sortable-list';
import { wsBtn } from '@/ui/workspace/styles';
import { columnLabels as baseColumnLabels, getColumnLabels } from './config';
import {
  GroupCollapseToggle,
  ParentCollapseToggle,
  type GroupCollapseToggleProps,
  type ParentCollapseToggleProps,
} from './collapse-toggles';
import { SavedViews } from './saved-views';
import { GroupConfigPopover, SortConfigPopover } from './toolbar-config-popovers';

export type TableToolbarProps = {
  project: ProjectRef;
  path: string;
  scopeValue: string;
  config: ViewConfig;
  viewUnavailable?: boolean;
  search: string;
  quickFilters?: QuickFilterKey[];
  href: string;
  exportHref: string;
  archived: boolean;
  readOnly?: boolean;
  canCreate: boolean;
  views: SavedView[];
  selectedView?: SavedView;
  admin: boolean;
  statuses: Status[];
  workflow?: ProjectWorkflowConfig;
  members: ProjectMember[];
  customFields?: CustomFieldDef[];
  itemTemplates?: ProjectItemTemplatesMap;
  createView: (form: FormData) => Promise<void>;
  updateView: (form: FormData) => Promise<void>;
  removeView: (form: FormData) => Promise<void>;
  createItem: (raw: CreateItemInlineInput) => Promise<CreateItemInlineResult>;
  groupCollapse?: GroupCollapseToggleProps;
  parentCollapse?: ParentCollapseToggleProps;
  hasCustomColumnWidths?: boolean;
  onResetColumnWidths?: () => void;
  onSaveDefaultColumns?: (draft: { columns: ColumnKey[]; titlePinned: boolean }) => void;
  selectedParent?: SelectedParentRef | null;
  /** Whether contextual bulk actions replace the regular toolbar in place. */
  bulkSelectionActive?: boolean;
  /** Callback ref for the inline bulk-action slot rendered in place of toolbar controls. */
  bulkSlotRef?: (element: HTMLDivElement | null) => void;
};

type ColumnsDraft = {
  columns: ColumnKey[];
  titlePinned: boolean;
};

const builtinColumns = Object.keys(baseColumnLabels) as BuiltinColumnKey[];
const builtinGroupOptions: readonly BuiltinGroupKey[] = ['status', 'assignee', 'type', 'priority'];

function withQuery(href: string, changes: Record<string, string | null>): string {
  const [pathname, query = ''] = href.split('?');
  const next = new URLSearchParams(query);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) next.delete(key);
    else next.set(key, value);
  }
  const qs = next.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

const smallBtnClass = wsBtn(undefined, 'h-6.5 px-2 text-xs');
const smallPrimaryBtnClass = wsBtn({ variant: 'primary' }, 'h-6.5 px-2 text-xs');
const fieldsetClass = 'm-0 rounded-sm border border-border px-2 py-1.5';
const legendClass = 'px-1 text-xs font-semibold text-[var(--ws-text-secondary)]';
const checkLabelClass = 'inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-foreground';
const bulkOverlayClass =
  'col-start-1 row-start-1 z-10 flex w-full min-w-0 flex-wrap items-center justify-between gap-1.5 rounded-[var(--ws-radius-sm)] bg-[var(--ws-primary-soft)] px-2.5 py-1 @max-[900px]:gap-1 @max-[900px]:px-1.5 @max-[900px]:[&>div_svg]:hidden @max-[900px]:[&_.ws-btn]:px-1 @min-[1000px]:flex-nowrap @min-[1000px]:gap-2 @min-[1680px]:gap-2.5 @min-[1680px]:px-3.5';
const menuLinkClass =
  'flex items-center gap-1.5 rounded-sm px-2 py-1.5 text-[13px] text-foreground no-underline transition-colors hover:bg-muted';

export function TableToolbar({
  project,
  path,
  scopeValue,
  config,
  viewUnavailable = false,
  search,
  quickFilters = [],
  href,
  exportHref,
  archived,
  readOnly = false,
  canCreate,
  views,
  selectedView,
  admin,
  statuses,
  workflow,
  members,
  customFields = [],
  itemTemplates,
  createView,
  updateView,
  removeView,
  createItem,
  groupCollapse,
  parentCollapse,
  hasCustomColumnWidths = false,
  onResetColumnWidths,
  onSaveDefaultColumns,
  selectedParent = null,
  bulkSelectionActive = false,
  bulkSlotRef,
}: TableToolbarProps) {
  const { t } = useLocale();
  const columnLabels = getColumnLabels(t);
  const [isQueryPending, startQueryTransition] = useTransition();
  const [workspaceQuery, setWorkspaceQuery] = useQueryStates(workspaceQueryParsers, {
    ...SERVER_QUERY_OPTIONS,
    startTransition: startQueryTransition,
  });
  const enabledCustomFields = customFields.filter((field) => field.enabled);
  const customFieldById = new Map(customFields.map((field) => [field.id, field]));
  const groupOptions: GroupKey[] = [
    ...builtinGroupOptions,
    ...enabledCustomFields
      .filter((field) => field.fieldType === 'single_select')
      .map((field) => customFieldColumnKey(field.id)),
  ];
  const allColumns: ColumnKey[] = [
    ...builtinColumns,
    ...enabledCustomFields.map((field) => customFieldColumnKey(field.id)),
  ];
  const getColumnLabel = (key: ColumnKey): string => {
    const fieldId = parseCustomFieldKey(key);
    if (fieldId) return customFieldById.get(fieldId)?.name ?? key;
    return columnLabels[key as BuiltinColumnKey];
  };
  const cloneColumns = (c: ViewConfig): ColumnsDraft => ({ columns: [...c.columns], titlePinned: c.titlePinned });
  const configKey = serializeViewConfigKey(config);
  const [prevConfigKey, setPrevConfigKey] = useState(configKey);
  const [columnsDraft, setColumnsDraft] = useState<ColumnsDraft>(() => cloneColumns(config));

  if (prevConfigKey !== configKey) {
    setPrevConfigKey(configKey);
    setColumnsDraft(cloneColumns(config));
  }

  const currentFilters =
    viewUnavailable && workspaceQuery.view ? config.filters : (workspaceQuery.config?.filters ?? config.filters);
  const { searchInput, handleSearchChange, handleCompositionStart, handleCompositionEnd, submitSearch, clearSearch } =
    useWorkspaceSearchSync({
      search,
      clientQuery: workspaceQuery.q,
      setWorkspaceQuery,
    });

  function applyConfig(nextConfig: ViewConfig) {
    void setWorkspaceQuery(workspaceConfigPatch(nextConfig, viewUnavailable), SERVER_QUERY_OPTIONS);
  }

  const effectiveHref = syncHrefSearchQuery(href, workspaceQuery.q);
  const activeHref = withQuery(effectiveHref, { archived: null, cursor: null });
  const archivedHref = withQuery(effectiveHref, { archived: '1', cursor: null });

  const createItemDialog = canCreate ? (
    <CreateItemDialog
      project={project}
      statuses={statuses}
      workflow={workflow}
      members={members}
      customFields={customFields}
      itemTemplates={itemTemplates}
      defaultParent={selectedParent}
      createAction={createItem}
    />
  ) : null;

  const collapseToggles = (
    <>
      {groupCollapse && <GroupCollapseToggle {...groupCollapse} />}
      {parentCollapse && <ParentCollapseToggle {...parentCollapse} />}
    </>
  );

  return (
    <>
      <div
        className="ws-toolbar @container relative grid min-h-11 w-full items-center transition-colors [&_.ws-popover-trigger:not([data-icon-only='true'])]:gap-1 [&_.ws-popover-trigger:not([data-icon-only='true'])]:px-2 @min-[1680px]:[&_.ws-popover-trigger:not([data-icon-only='true'])]:gap-1.5 @min-[1680px]:[&_.ws-popover-trigger:not([data-icon-only='true'])]:px-3"
        role="toolbar"
        aria-label={t('tbl.tb.toolbar')}
      >
        <div
          aria-hidden={bulkSelectionActive || undefined}
          inert={bulkSelectionActive || undefined}
          className={cn(
            'col-start-1 row-start-1 flex w-full min-w-0 flex-wrap items-center justify-between gap-1.5 @max-[900px]:gap-1 @min-[1680px]:gap-2.5',
            '@max-[1060px]:[&_.ws-popover-trigger:not([data-icon-only="true"])>svg]:hidden @max-[1060px]:[&_.ws-popover-caret]:hidden @max-[1060px]:[&_.ws-popover-trigger:not([data-icon-only="true"])]:px-1.5',
            '@max-[900px]:[&_.ws-qf-pill]:px-1 @max-[900px]:[&_.ws-qf-pill]:text-xs @max-[900px]:[&_.ws-qf-bar]:gap-0 @max-[900px]:[&_.ws-qf-reset]:px-0.5 @max-[900px]:[&>div]:gap-0.5 @max-[900px]:[&_.ws-popover-trigger:not([data-icon-only="true"])]:px-1 @max-[900px]:[&_.ws-popover-trigger:not([data-icon-only="true"])]:text-xs @max-[900px]:[&_.ws-btn-primary]:px-1.5 @max-[900px]:[&_.ws-btn-primary]:text-xs @max-[900px]:[&_.ws-btn-primary>svg]:hidden',
            bulkSelectionActive && 'pointer-events-none invisible select-none',
          )}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 @min-[1680px]:gap-2">
            <WorkspacePopover
              key={`${href}:${selectedView ? `${selectedView.id}:${selectedView.name}` : 'default-view'}`}
              label={t('tbl.tb.views')}
              icon={<Columns3 size={16} strokeWidth={1.75} aria-hidden="true" />}
              disabled={isQueryPending}
            >
              {(close) => (
                <SavedViews
                  path={path}
                  scope={scopeValue}
                  q={search}
                  views={views}
                  selected={selectedView}
                  columnLayout={{ columns: config.columns, titlePinned: config.titlePinned }}
                  admin={admin}
                  readOnly={readOnly}
                  create={createView}
                  update={updateView}
                  remove={removeView}
                  onDone={close}
                />
              )}
            </WorkspacePopover>

            <form role="search" onSubmit={submitSearch} className="inline-flex items-center gap-1">
              <span className="relative inline-flex max-w-full items-center">
                <Search
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 text-muted-foreground @max-[900px]:hidden"
                />
                <input
                  aria-label={t('tbl.tb.search.label')}
                  name="q"
                  type="search"
                  placeholder={t('workspace.searchPlaceholder')}
                  value={searchInput}
                  maxLength={240}
                  onChange={handleSearchChange}
                  onCompositionStart={handleCompositionStart}
                  onCompositionEnd={handleCompositionEnd}
                  className={`h-9 w-40 max-w-full rounded-[var(--ws-radius-sm)] border border-border bg-secondary pl-8 text-sm text-foreground placeholder:text-muted-foreground @max-[900px]:w-20 @max-[900px]:pl-1.5 @max-[900px]:text-xs @min-[1380px]:w-48 ${searchInput.length > 0 ? 'pr-7' : 'pr-2.5'}`}
                />
                {searchInput.length > 0 && (
                  <button
                    type="button"
                    aria-label={t('tbl.tb.search.clear')}
                    onClick={clearSearch}
                    className="absolute right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <X size={14} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </span>
              <button
                type="submit"
                className={wsBtn(
                  undefined,
                  'h-9 px-2.5 text-sm @max-[900px]:px-1 @max-[900px]:text-xs @min-[1680px]:px-3.5',
                )}
              >
                {t('tbl.tb.search.submit')}
              </button>
            </form>

            <QuickFilterBar active={quickFilters} href={effectiveHref} includeOpen={true} />
          </div>
          <div className="flex min-w-0 flex-auto flex-wrap items-center gap-1.5 @min-[1680px]:gap-2">
            <FilterMenuPopover
              iconOnly
              label={t('tbl.tb.filter')}
              filters={currentFilters}
              members={members}
              statuses={statuses}
              customFields={customFields}
              onUpdateFilters={(filters) => applyConfig({ ...config, filters })}
            />

            <GroupConfigPopover
              configKey={configKey}
              groupBy={config.groupBy}
              groupOptions={groupOptions}
              getColumnLabel={getColumnLabel}
              onApply={(nextGroupBy) => applyConfig({ ...config, groupBy: nextGroupBy })}
            />

            <SortConfigPopover
              configKey={configKey}
              sort={config.sort}
              builtinColumns={builtinColumns}
              columnLabels={columnLabels}
              onApply={(nextSort) => applyConfig({ ...config, sort: nextSort })}
            />

            <WorkspacePopover
              iconOnly
              label={t('tbl.tb.more')}
              icon={<MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />}
              align="right"
              onDismiss={() => setColumnsDraft(cloneColumns(config))}
            >
              {(close) => (
                <div className="flex min-w-[17rem] flex-col gap-2.5">
                  <fieldset className={fieldsetClass}>
                    <legend className={legendClass}>{t('tbl.tb.cols.legend')}</legend>
                    <div className="mt-1 flex flex-col gap-2">
                      <label className={checkLabelClass}>
                        <input
                          type="checkbox"
                          checked={columnsDraft.titlePinned}
                          onChange={(event) =>
                            setColumnsDraft((prev) => ({ ...prev, titlePinned: event.target.checked }))
                          }
                        />
                        {t('tbl.tb.cols.pin')}
                      </label>
                      <SortableList
                        as="ul"
                        className="m-0 flex list-none flex-col gap-1 p-0"
                        items={columnsDraft.columns}
                        getId={(key) => key}
                        onReorder={(orderedIds) =>
                          setColumnsDraft((prev) => ({
                            ...prev,
                            columns: orderedIds as ColumnKey[],
                          }))
                        }
                      >
                        {(orderedColumns) =>
                          orderedColumns.map((key) => (
                            <SortableRow
                              key={key}
                              id={key}
                              handleLabel={t('tbl.tb.cols.drag', { label: getColumnLabel(key) })}
                              className="flex items-center justify-between gap-1.5 rounded-sm py-0.5 text-[13px]"
                            >
                              <span className="flex-1 truncate">{getColumnLabel(key)}</span>
                              {key !== 'title' && (
                                <button
                                  type="button"
                                  className={smallBtnClass}
                                  onClick={() =>
                                    setColumnsDraft((prev) => ({
                                      ...prev,
                                      columns: prev.columns.filter((c) => c !== key),
                                    }))
                                  }
                                >
                                  {t('tbl.tb.cols.hide')}
                                </button>
                              )}
                            </SortableRow>
                          ))
                        }
                      </SortableList>
                      {allColumns.some((k) => !columnsDraft.columns.includes(k)) && (
                        <div className="flex flex-wrap gap-1">
                          {allColumns
                            .filter((k) => !columnsDraft.columns.includes(k))
                            .map((k) => (
                              <button
                                key={k}
                                type="button"
                                className={smallBtnClass}
                                onClick={() => setColumnsDraft((prev) => ({ ...prev, columns: [...prev.columns, k] }))}
                              >
                                {t('tbl.tb.cols.show', { label: getColumnLabel(k) })}
                              </button>
                            ))}
                        </div>
                      )}
                      <div className="flex items-center justify-end gap-1.5">
                        {onResetColumnWidths && (
                          <button
                            type="button"
                            className={`${smallBtnClass} mr-auto`}
                            disabled={!hasCustomColumnWidths}
                            onClick={() => {
                              onResetColumnWidths();
                              close();
                            }}
                          >
                            {t('tbl.tb.cols.resetWidths')}
                          </button>
                        )}
                        <button
                          type="button"
                          className={smallPrimaryBtnClass}
                          onClick={() => {
                            if (!selectedView) {
                              onSaveDefaultColumns?.({
                                columns: columnsDraft.columns,
                                titlePinned: columnsDraft.titlePinned,
                              });
                            }
                            applyConfig({
                              ...config,
                              columns: columnsDraft.columns,
                              titlePinned: columnsDraft.titlePinned,
                            });
                            close();
                          }}
                        >
                          {t('tbl.tb.apply')}
                        </button>
                      </div>
                    </div>
                  </fieldset>

                  <div className="flex flex-col gap-1 border-t border-border pt-2">
                    <a
                      href={exportHref}
                      onClick={() => {
                        setColumnsDraft(cloneColumns(config));
                        close();
                      }}
                      className={menuLinkClass}
                    >
                      <Download size={16} strokeWidth={1.75} aria-hidden="true" />
                      {t('tbl.tb.exportCsv')}
                    </a>
                    {!archived && (
                      <Link
                        href={archivedHref}
                        onClick={() => {
                          setColumnsDraft(cloneColumns(config));
                          close();
                        }}
                        className={menuLinkClass}
                      >
                        {t('tbl.tb.archived')}
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </WorkspacePopover>
            <div className="ml-auto flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-1.5 @max-[900px]:gap-1 @min-[1680px]:gap-2">
              {!bulkSelectionActive && collapseToggles}
              {bulkSelectionActive
                ? createItemDialog && <span aria-hidden="true" className="inline-block h-9 w-[6.5rem]" />
                : createItemDialog}
            </div>
          </div>
        </div>

        <div className={bulkSelectionActive ? bulkOverlayClass : 'hidden'}>
          {bulkSlotRef && <div ref={bulkSlotRef} className="flex min-w-0 flex-1 items-center" />}
          {bulkSelectionActive && collapseToggles}
          {bulkSelectionActive && Boolean(selectedParent) && createItemDialog && (
            <div className="flex shrink-0 items-center">{createItemDialog}</div>
          )}
        </div>
      </div>

      <ActiveFilterBar
        t={t}
        filters={currentFilters}
        statuses={statuses}
        members={members}
        customFields={customFields}
        onUpdateFilters={(nextFilters) => applyConfig({ ...config, filters: nextFilters })}
      />

      {archived && (
        <div
          role="region"
          aria-label={t('tbl.tb.archive.region')}
          className="ws-archive-banner mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-md border border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--ws-warn-fg)]"
        >
          <span>{project.archivedAt ? t('tbl.tb.archive.projectArchived') : t('tbl.tb.archive.readonly')}</span>
          <Link href={activeHref} className={wsBtn()}>
            {t('tbl.tb.archive.back')}
          </Link>
        </div>
      )}
    </>
  );
}
