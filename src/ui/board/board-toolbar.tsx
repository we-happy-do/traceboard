'use client';

import { LayoutList, Rows3, Search, Workflow, X } from 'lucide-react';
import Link from 'next/link';
import { useQueryStates } from 'nuqs';
import type { CreateItemInlineInput, CreateItemInlineResult } from '@/actions/project';
import type { ProjectMember, ProjectRef } from '@/server/projects/access';
import type { ProjectItemTemplatesMap } from '@/shared/item-templates';
import type { Filters, ViewConfig } from '@/shared/view-config';
import type { QuickFilterKey } from '@/shared/quick-filters';
import type { CustomFieldDef, Status } from '@/shared/work-item-types';
import type { ProjectWorkflowConfig } from '@/shared/workflow-helpers';
import type { MessageKey } from '@/shared/i18n';
import { useLocale } from '@/ui/i18n/locale-context';
import { FilterMenuPopover } from '@/ui/workspace/filter-menu-popover';
import { ActiveFilterBar } from '@/ui/workspace/active-filter-bar';
import { CreateItemDialog } from '@/ui/workspace/create-item-dialog';
import { WorkspacePopover } from '@/ui/workspace/popover';
import { SERVER_QUERY_OPTIONS, workspaceConfigPatch, workspaceQueryParsers } from '@/ui/workspace/query-parsers';
import { QuickFilterBar } from '@/ui/workspace/quick-filter-bar';
import { syncHrefSearchQuery, useWorkspaceSearchSync } from '@/ui/workspace/use-workspace-search-sync';
import { cn } from '@/lib/utils';
import { wsBtn, wsToolbarIconBtn } from '@/ui/workspace/styles';
import { defaultCardFields, type CardFieldPrefs } from '@/shared/board-model';
import * as bs from './styles';

export type BoardToolbarProps = {
  href: string;
  config: ViewConfig;
  viewUnavailable?: boolean;
  search: string;
  quickFilters: QuickFilterKey[];
  members: ProjectMember[];
  customFields?: CustomFieldDef[];
  swimlanes: boolean;
  ignoredFilter: boolean;
  toggleHref: string;
  firstHref?: string;
  nextHref?: string;
  cardFields: CardFieldPrefs;
  onChangeCardFields: (next: CardFieldPrefs) => void;
  admin: boolean;
  onOpenStatusManager?: () => void;
  project: ProjectRef;
  statuses: Status[];
  workflow?: ProjectWorkflowConfig;
  canCreate?: boolean;
  createItem?: (raw: CreateItemInlineInput) => Promise<CreateItemInlineResult>;
  itemTemplates?: ProjectItemTemplatesMap;
};

type BuiltinCardFieldKey = Exclude<keyof CardFieldPrefs, 'customFields'>;
const cardFieldOptions: readonly { key: BuiltinCardFieldKey; label: MessageKey }[] = [
  { key: 'number', label: 'shl.bd.tb.fieldNumber' },
  { key: 'type', label: 'shl.bd.tb.fieldType' },
  { key: 'priority', label: 'shl.bd.tb.fieldPriority' },
  { key: 'assignee', label: 'shl.bd.tb.fieldAssignee' },
  { key: 'startDate', label: 'shl.bd.tb.fieldStartDate' },
  { key: 'dueDate', label: 'shl.bd.tb.fieldDueDate' },
  { key: 'estimateDays', label: 'shl.bd.tb.fieldEstimate' },
  { key: 'childProgress', label: 'shl.bd.tb.fieldChildProgress' },
];

export function BoardToolbar({
  href,
  config,
  viewUnavailable = false,
  search,
  quickFilters,
  members,
  customFields = [],
  swimlanes,
  ignoredFilter,
  toggleHref,
  firstHref,
  nextHref,
  cardFields,
  onChangeCardFields,
  admin,
  onOpenStatusManager,
  project,
  statuses,
  workflow,
  canCreate = false,
  createItem,
  itemTemplates,
}: BoardToolbarProps) {
  const { t } = useLocale();
  const [workspaceQuery, setWorkspaceQuery] = useQueryStates(workspaceQueryParsers, SERVER_QUERY_OPTIONS);
  const currentFilters =
    viewUnavailable && workspaceQuery.view ? config.filters : (workspaceQuery.config?.filters ?? config.filters);
  const { searchInput, handleSearchChange, handleCompositionStart, handleCompositionEnd, submitSearch, clearSearch } =
    useWorkspaceSearchSync({
      search,
      clientQuery: workspaceQuery.q,
      setWorkspaceQuery,
    });

  function updateBoardFilters(nextFilters: Filters) {
    void setWorkspaceQuery(
      workspaceConfigPatch({ ...config, filters: nextFilters }, viewUnavailable),
      SERVER_QUERY_OPTIONS,
    );
  }

  const boardCustomFields = customFields.filter((f) => f.enabled && f.showInBoard);
  const effectiveHref = syncHrefSearchQuery(href, workspaceQuery.q);
  const swimlaneLabel = swimlanes ? t('board.swimlanesOn') : t('board.swimlanesOff');

  return (
    <>
      <div className={bs.toolbar} role="toolbar" aria-label={t('board.toolbarAria')}>
        <div className={bs.toolbarLeft}>
          <form role="search" onSubmit={submitSearch} className="inline-flex max-w-full items-center gap-1">
            <span className="relative inline-flex max-w-full items-center">
              <Search
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="pointer-events-none absolute left-[9px] text-muted-foreground"
              />
              <input
                aria-label={t('board.searchPlaceholder')}
                name="q"
                type="search"
                placeholder={t('board.searchPlaceholder')}
                value={searchInput}
                maxLength={240}
                onChange={handleSearchChange}
                onCompositionStart={handleCompositionStart}
                onCompositionEnd={handleCompositionEnd}
                className="h-8 w-48 max-w-full rounded-[var(--ws-radius-sm)] border border-border bg-[var(--ws-surface-subtle)] pr-7 pl-7 text-[13px] text-foreground"
              />
              {searchInput.length > 0 && (
                <button
                  type="button"
                  aria-label={t('board.clearSearchAria')}
                  onClick={clearSearch}
                  className="absolute right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X size={14} strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </span>
            <button type="submit" className={wsBtn()}>
              {t('board.searchBtn')}
            </button>
          </form>

          <QuickFilterBar active={quickFilters} href={effectiveHref} includeOpen={false} />

          <FilterMenuPopover
            iconOnly
            ignoreStatusIds
            label={t('board.filterBtn')}
            filters={currentFilters}
            members={members}
            statuses={statuses}
            customFields={customFields}
            onUpdateFilters={updateBoardFilters}
          />
        </div>
        <div className={cn(bs.toolbarLeft, 'flex-auto')}>
          <Link
            href={toggleHref}
            className={wsToolbarIconBtn(swimlanes)}
            aria-label={swimlaneLabel}
            title={swimlaneLabel}
            data-active={swimlanes ? 'true' : undefined}
            data-icon-only="true"
          >
            <Rows3 size={16} strokeWidth={1.75} aria-hidden="true" />
            <span className="sr-only">{swimlaneLabel}</span>
          </Link>

          <WorkspacePopover
            iconOnly
            label={t('board.cardFieldsBtn')}
            icon={<LayoutList size={16} strokeWidth={1.75} aria-hidden="true" />}
            ariaLabel={t('board.cardFieldsBtn')}
          >
            {() => (
              <div className={cn(bs.popoverBody, 'board-fields-popover min-w-[12rem]')}>
                <div className={bs.checkList}>
                  {cardFieldOptions.map((option) => (
                    <label key={option.key} className={bs.checkLabel}>
                      <input
                        type="checkbox"
                        checked={cardFields[option.key]}
                        onChange={(event) =>
                          onChangeCardFields({
                            ...cardFields,
                            [option.key]: event.target.checked,
                          })
                        }
                      />
                      {t(option.label)}
                    </label>
                  ))}
                  {boardCustomFields.map((field) => (
                    <label key={field.id} className={bs.checkLabel}>
                      <input
                        type="checkbox"
                        checked={cardFields.customFields[field.id] ?? true}
                        onChange={(event) =>
                          onChangeCardFields({
                            ...cardFields,
                            customFields: {
                              ...cardFields.customFields,
                              [field.id]: event.target.checked,
                            },
                          })
                        }
                      />
                      {field.name}
                    </label>
                  ))}
                </div>
                <div className={bs.popoverFooter}>
                  <button
                    type="button"
                    className={wsBtn(undefined, bs.btnSm)}
                    onClick={() => onChangeCardFields({ ...defaultCardFields, customFields: {} })}
                  >
                    {t('shl.bd.tb.resetDefault')}
                  </button>
                </div>
              </div>
            )}
          </WorkspacePopover>

          {firstHref && (
            <Link href={firstHref} className={wsBtn()}>
              {t('shl.bd.tb.backHome')}
            </Link>
          )}
          {nextHref && (
            <Link href={nextHref} className={wsBtn()} prefetch={false}>
              {t('shl.bd.tb.nextPage')}
            </Link>
          )}
          {(firstHref || nextHref) && <span className={bs.toolbarNote}>{t('shl.bd.tb.noteCounts')}</span>}
          {ignoredFilter && <span className={bs.toolbarNote}>{t('shl.bd.tb.noteStatusFilter')}</span>}
          {quickFilters.includes('open') && <span className={bs.toolbarNote}>{t('shl.bd.tb.noteOpenFilter')}</span>}
          {(admin || (canCreate && createItem)) && (
            <div className={cn(bs.toolbarRight, 'ml-auto')}>
              {admin && onOpenStatusManager && (
                <button
                  type="button"
                  className={wsToolbarIconBtn()}
                  aria-label={t('board.manageStatusesBtn')}
                  title={t('board.manageStatusesBtn')}
                  data-icon-only="true"
                  onClick={onOpenStatusManager}
                >
                  <Workflow size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span className="sr-only">{t('board.manageStatusesBtn')}</span>
                </button>
              )}
              {canCreate && createItem && (
                <CreateItemDialog
                  project={project}
                  statuses={statuses}
                  workflow={workflow}
                  members={members}
                  customFields={customFields}
                  itemTemplates={itemTemplates}
                  createAction={createItem}
                />
              )}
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
        ignoreStatusIds
        onUpdateFilters={updateBoardFilters}
      />
    </>
  );
}
