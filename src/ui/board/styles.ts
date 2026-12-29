import { cn } from '@/lib/utils';

export const toolbar = 'mb-3 flex max-w-full flex-wrap items-center justify-between gap-x-2.5 gap-y-2 p-0';
export const toolbarLeft = 'flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1.5';
export const toolbarRight = 'flex shrink-0 flex-wrap items-center gap-2';
export const toolbarNote = 'text-[13px] text-[var(--ws-text-secondary)]';
export const btnActive = 'border-primary bg-accent font-semibold text-primary';
export const btnSm = 'h-[26px] px-2 text-[12px]';
export const btnIcon = 'h-7 px-2';

export const popoverBody = 'flex min-w-[16rem] flex-col gap-2.5';
export const popoverFooter = 'flex items-center justify-end gap-1.5 border-t border-border pt-2';
export const fieldset = 'm-0 rounded-[var(--ws-radius-sm)] border border-border px-2 py-1.5';
export const legend = 'px-1 text-[12px] font-semibold text-[var(--ws-text-secondary)]';
export const checkList = 'mt-1 flex flex-col gap-[5px]';
export const checkLabel = 'inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-foreground';

export const lane = 'my-4';
export const laneHeading = 'mt-0 mb-2 text-[14px] font-semibold text-foreground';
export const columns = 'flex items-stretch gap-[0.7rem] overflow-x-auto pb-2';
export const column =
  'board-column flex min-h-[13rem] min-w-0 max-w-[22rem] flex-[1_0_16.5rem] flex-col rounded-[var(--ws-radius-md)] border border-border bg-background p-2.5 data-[over=true]:bg-accent data-[over=true]:outline-2 data-[over=true]:-outline-offset-2 data-[over=true]:outline-primary';
export const columnHeader = 'mx-0.5 mt-0 mb-2 flex items-center justify-between gap-1.5';
export const columnTitle = 'm-0 inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-foreground';
export const columnName = 'board-column-name truncate';
export const columnCount =
  'board-column-count inline-flex h-[18px] min-w-5 shrink-0 items-center justify-center rounded-full border border-border bg-card px-1.5 text-[12px] font-semibold text-muted-foreground tabular-nums';
export const colMenuTrigger =
  'inline-flex size-6 cursor-pointer items-center justify-center rounded-[var(--ws-radius-sm)] border border-transparent bg-transparent p-0 text-[14px] leading-none text-[var(--ws-text-secondary)] hover:border-border hover:bg-card hover:text-foreground aria-expanded:border-border aria-expanded:bg-card aria-expanded:text-foreground';
export const colDragHandle =
  'board-col-drag inline-flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-[var(--ws-radius-sm)] border border-transparent bg-transparent p-0 text-muted-foreground transition-colors hover:border-border hover:bg-card hover:text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-tint active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40';
export const columnDragging =
  'board-column-dragging border-dashed border-[var(--ws-border-strong)] bg-[var(--ws-surface-subtle)] opacity-45';
export const columnOverlay =
  'board-column-overlay pointer-events-none flex min-w-[14rem] max-w-[20rem] cursor-grabbing items-center justify-between gap-2 rounded-[var(--ws-radius-md)] border border-primary bg-card px-3 py-2.5 text-foreground shadow-md';
export const columnDropIndicator = 'pointer-events-none absolute inset-y-1 z-20 w-[3px] rounded-full bg-primary';
export const columnGhostBtn =
  'flex w-full cursor-pointer items-center justify-center rounded-[var(--ws-radius-md)] border border-transparent bg-transparent p-2.5 text-[13px] font-medium text-[var(--ws-text-secondary)] transition-[border-color,background-color,color] duration-150 ease-in-out hover:border-primary hover:bg-accent hover:text-primary';

export const card =
  'board-card my-0 flex flex-col gap-1.5 rounded-[var(--ws-radius-md)] border border-border bg-card px-3 py-2.5 text-foreground [overflow-wrap:anywhere] hover:border-[var(--ws-border-strong)] hover:bg-muted';
export const cardDragging =
  'board-card-dragging border-dashed border-[var(--ws-border-strong)] bg-[var(--ws-surface-subtle)] opacity-40 shadow-none';
export const cardOverlay =
  'board-card board-card-overlay pointer-events-none my-0 flex rotate-1 cursor-grabbing flex-col gap-1.5 rounded-[var(--ws-radius-md)] border border-primary bg-card px-3 py-2.5 text-foreground shadow-md [overflow-wrap:anywhere] motion-reduce:rotate-0 motion-reduce:transform-none';
export const cardMeta = 'board-card-meta flex min-h-5 items-center justify-between gap-1.5';
export const cardMetaRight = 'inline-flex shrink-0 items-center gap-1';
export const cardTop = 'relative flex flex-row-reverse items-start gap-1.5';
export const drag =
  'board-drag shrink-0 cursor-grab touch-none rounded-[4px] border border-transparent bg-transparent p-0.5 text-[13px] leading-[1.3] text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing';
export const cardLink =
  'board-card-link block min-w-0 text-[13.5px] leading-[1.4] font-semibold text-foreground no-underline hover:text-primary hover:underline';
export const cardNumber = 'board-card-number text-[12px] leading-[1.2] font-medium text-muted-foreground tabular-nums';
export const cardBadges = 'flex flex-wrap items-center gap-x-2.5 gap-y-1.5';
export const chip = 'text-[12px] leading-normal text-muted-foreground tabular-nums';
export const chipType = `${chip} inline-flex items-center gap-1 data-[item-type=defect]:font-semibold data-[item-type=defect]:text-destructive data-[item-type=requirement]:text-[var(--ws-violet-fg)]`;
export const chipPriority =
  'board-chip-priority inline-flex items-center gap-1 text-[12px] leading-[1.2] text-muted-foreground tabular-nums data-[priority=high]:text-[var(--ws-orange-fg)] data-[priority=low]:text-muted-foreground data-[priority=normal]:text-[var(--ws-slate-fg)] data-[priority=urgent]:font-semibold data-[priority=urgent]:text-destructive';
export const chipProgress = `${chip} whitespace-nowrap`;
export const chipEstimate = `board-chip-estimate ${chip} whitespace-nowrap`;
export const chipSchedule = `board-chip-schedule ${chip} max-w-full truncate whitespace-nowrap`;
export const chipCustom = `${chip} max-w-full truncate whitespace-nowrap`;
export const due = `board-card-due ${chip}`;
export const dueOverdue = 'board-card-due-overdue font-semibold text-destructive';
export const cardAssignee =
  'board-card-assignee m-0 flex items-center gap-1 text-[12px] text-[var(--ws-text-secondary)]';
export const cardStatus =
  'board-card-status flex flex-wrap items-center justify-between gap-1.5 text-[12px] text-[var(--ws-text-secondary)]';

export const statusField = 'flex min-w-0 flex-col gap-1';
export const statusLabelText = 'text-[12px] font-medium text-[var(--ws-text-secondary)]';
export const statusInput =
  'h-8 w-full min-w-0 rounded-[var(--ws-radius-sm)] border border-[var(--ws-border-strong)] bg-card px-2 text-[13px] text-foreground';
export const statusSelect =
  'h-8 rounded-[var(--ws-radius-sm)] border border-[var(--ws-border-strong)] bg-card px-2 text-[13px] text-foreground';
export const statusRow = 'flex flex-col gap-2 rounded-[var(--ws-radius-md)] border border-border bg-card px-3 py-2.5';
export const statusChip = 'inline-flex items-center rounded-full border px-[7px] py-px text-[11px] font-medium';
export const statusChipPrimary = `${statusChip} border-[var(--ws-status-started-border)] bg-accent text-primary`;
export const statusChipMuted = `${statusChip} border-border bg-muted text-muted-foreground`;

export function boardCardClass(dragging: boolean): string {
  return cn(card, dragging && cardDragging);
}
