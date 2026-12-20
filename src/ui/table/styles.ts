export const workTableSection =
  'work-table-section flex flex-col gap-2 [container-type:inline-size] data-[resizing-col]:cursor-col-resize data-[resizing-col]:select-none';

export const wsBulkBar =
  'ws-bulk-bar flex max-w-full flex-wrap items-center gap-x-2.5 gap-y-2 rounded-[var(--ws-radius-md)] border border-[var(--ws-status-started-border)] bg-accent px-3 py-2 text-[13px] text-foreground';
export const wsBulkCount = 'ws-bulk-count font-semibold whitespace-nowrap text-primary';
export const wsBulkMove = 'ws-bulk-move inline-flex max-w-full flex-wrap items-center gap-1.5';
export const wsBulkTarget =
  'ws-bulk-target inline-flex max-w-full items-center gap-1.5 text-[var(--ws-text-secondary)]';
export const wsBulkArchive =
  'ws-bulk-archive border-danger-border text-destructive hover:border-destructive hover:bg-danger-surface';
export const wsBulkClear = 'ws-bulk-clear ml-auto';

export const workNoticeLink = 'work-notice-link font-medium text-primary no-underline hover:underline';

export const workTableScroll = 'work-table-scroll overflow-x-auto border-y border-border bg-card';
export const workTable =
  'work-table flex w-max min-w-full flex-col bg-card text-[length:var(--ws-density-font-size,13px)] text-foreground';
export const workTableRow = 'work-table-row grid [grid-template-columns:var(--wt-grid-cols)] items-stretch';

export const workTableTh =
  'work-table-th relative flex h-9 min-w-0 items-center overflow-hidden border-r border-b border-border bg-[var(--ws-surface-subtle)] px-[var(--ws-density-cell-px,8px)] text-start text-[12.5px] font-semibold whitespace-nowrap text-[var(--ws-text-secondary)]';
export const workTableTd =
  'work-table-td flex h-[var(--ws-density-row-height,40px)] min-w-0 items-center overflow-hidden border-r border-b border-border bg-card px-[var(--ws-density-cell-px,8px)] py-[var(--ws-density-cell-py,5px)] text-start text-foreground data-[clickable-cell=true]:cursor-pointer';

export const workTableFillerHead = 'work-table-filler min-w-0 border-b border-border bg-[var(--ws-surface-subtle)]';
export const workTableFillerBody = 'work-table-filler min-w-0 border-b border-border bg-card';

export const workColCheck = 'work-col-check justify-center px-1';
export const workColAction = 'work-col-action justify-center px-1';
export const workColCenter = 'work-col-center justify-center px-1';

export const workTitleView = 'work-title-view relative flex w-full min-w-0 items-center justify-between gap-1.5';
export const workTitleChild = 'work-title-child pl-4';
export const workTitleMain = 'work-title-main flex min-w-0 flex-auto items-center gap-1.5';
export const workTreeToggle =
  'work-tree-toggle inline-flex size-[var(--ws-density-toggle-size,24px)] shrink-0 cursor-pointer items-center justify-center rounded-[var(--ws-radius-sm)] border border-transparent bg-transparent p-0 text-[var(--ws-text-secondary)] transition-[background-color,color,border-color] duration-120 ease-in-out hover:border-border hover:bg-[var(--ws-surface-subtle)] hover:text-foreground';
export const workTreeBranch =
  'work-tree-branch inline-flex size-4 shrink-0 items-center justify-center text-muted-foreground';
export const workParentChip =
  'work-parent-chip inline-flex shrink-0 items-center gap-[3px] rounded-[4px] border border-border bg-[var(--ws-surface-subtle)] px-1.5 py-px text-[11px] leading-[1.4] font-medium whitespace-nowrap text-[var(--ws-text-secondary)] tabular-nums';
export const workChildProgress =
  'work-child-progress inline-flex shrink-0 items-center rounded-full border border-border bg-[var(--ws-surface-subtle)] px-1.5 py-px text-[11px] leading-[1.4] font-medium whitespace-nowrap text-[var(--ws-text-secondary)] tabular-nums';
export const workTitleLink =
  'work-title-link min-w-0 truncate font-medium text-foreground no-underline hover:text-primary hover:underline';
export const workTitleActions = 'work-title-actions absolute right-0 flex shrink-0 items-center gap-1';
export const workTitleEditBtn =
  'work-title-edit-btn inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[var(--ws-radius-sm)] border border-transparent bg-transparent p-0 text-[13px] leading-none text-muted-foreground opacity-0 transition-[background-color,border-color,color] duration-120 ease-in-out';

export const workTitleForm = 'work-title-form flex w-full items-center gap-1';
export const workTitleInput =
  'work-title-input h-7 min-w-40 flex-1 rounded-[var(--ws-radius-sm)] border border-primary bg-card px-2 text-[13px] text-foreground';

export const workCellNumber = 'work-cell-number text-[12px] whitespace-nowrap text-muted-foreground tabular-nums';
export const workCellDateText = 'work-cell-date-text text-[var(--ws-text-secondary)] tabular-nums';
export const workCellNumberInput =
  'work-cell-number-input h-7 w-[6.5rem] max-w-full rounded-[var(--ws-radius-sm)] border border-transparent bg-transparent px-1.5 text-[13px] text-foreground tabular-nums hover:border-[var(--ws-border-strong)] hover:bg-card focus-visible:border-[var(--ws-border-strong)] focus-visible:bg-card';
export const workCellEstimateInput = 'work-cell-estimate-input w-full min-w-0';
export const workCellEstimateText =
  'work-cell-estimate-text pl-1.5 whitespace-nowrap text-[var(--ws-text-secondary)] tabular-nums data-[rolled-up=true]:pl-0';
export const workCfReadonly = 'work-cf-readonly text-[13px] text-[var(--ws-text-secondary)]';
export const workCfChips = 'work-cf-chips inline-flex max-w-full flex-nowrap items-center gap-1 overflow-hidden';

export const workStatusBadge =
  'work-status-badge inline-flex items-center rounded-full border border-transparent px-[9px] py-0.5 text-xs leading-[1.4] font-medium whitespace-nowrap';

export const workRowAction =
  'work-row-action h-[26px] cursor-pointer rounded-[var(--ws-radius-sm)] border border-border bg-card px-2 text-[12px] whitespace-nowrap text-[var(--ws-text-secondary)] hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-subtle)] hover:text-foreground';
export const workRowActionIcon =
  'work-row-action-icon inline-flex w-[var(--ws-density-control-h,28px)] items-center justify-center p-0';

export const workGroup =
  'work-group my-2 data-[group-level=2]:my-1.5 data-[group-level=2]:ml-3.5 data-[group-level=2]:border-l-2 data-[group-level=2]:border-l-[var(--ws-border-strong)] data-[group-level=2]:pl-2.5 data-[group-level=3]:my-1.5 data-[group-level=3]:ml-3.5 data-[group-level=3]:border-l-2 data-[group-level=3]:border-l-border data-[group-level=3]:pl-2.5';
export const workGroupSummary =
  'mb-1.5 cursor-pointer rounded-[var(--ws-radius-sm)] border border-border bg-[var(--ws-surface-subtle)] px-3 py-[7px] text-[13px] font-semibold text-foreground hover:bg-muted';

export const workQuickCreate =
  'work-quick-create flex max-w-full items-center gap-2 rounded-[var(--ws-radius-sm)] border border-transparent px-2 py-1 hover:bg-[var(--ws-surface-subtle)] focus-within:border-primary focus-within:bg-card';
export const workQuickCreateInput =
  'work-quick-create-input h-7 min-w-0 flex-1 border-0 bg-transparent px-1 text-[13px] text-foreground placeholder:text-muted-foreground focus-visible:shadow-none';

export const workTableEmpty =
  'work-table-empty m-0 rounded-[var(--ws-radius-md)] border border-border bg-card px-4 py-7 text-center text-[13px] text-muted-foreground';
export const workTablePager = 'work-table-pager mt-2 mb-0 flex justify-end';
