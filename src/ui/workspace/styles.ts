import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const wsBtnVariants = cva(
  'ws-btn inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--ws-radius-sm)] border border-border bg-card px-3 text-[13px] font-medium whitespace-nowrap text-foreground no-underline hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-border disabled:hover:bg-card',
  {
    variants: {
      variant: {
        default: '',
        primary:
          'ws-btn-primary border-primary bg-primary text-primary-foreground hover:border-[var(--ws-primary-hover)] hover:bg-[var(--ws-primary-hover)] disabled:hover:border-primary disabled:hover:bg-primary',
        danger:
          'app-btn-danger border-danger-border bg-card text-destructive hover:border-danger-border hover:bg-danger-surface disabled:hover:border-danger-border disabled:hover:bg-card',
      },
      size: {
        md: '',
        sm: 'ws-btn-sm h-7 px-2.5 text-[12px]',
        xs: 'ws-btn-xs h-[26px] px-2 text-[12px]',
        inline: 'h-9',
        compact: 'h-auto min-h-7 px-2 py-1 text-[12px]',
        full: 'app-btn-full h-[38px] w-full text-[14px]',
      },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  },
);

export function wsBtn(options?: VariantProps<typeof wsBtnVariants>, className?: string): string {
  return cn(wsBtnVariants(options), className);
}

export function wsToolbarIconBtn(active = false, className?: string): string {
  return cn(
    'ws-toolbar-icon-btn inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--ws-radius-sm)] border p-0 text-[13px] font-medium whitespace-nowrap no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-55',
    active
      ? 'border-primary bg-[var(--ws-primary-soft)] text-primary hover:border-primary hover:bg-[var(--ws-primary-soft)]'
      : 'border-transparent bg-transparent text-foreground hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-subtle)] disabled:hover:border-transparent disabled:hover:bg-transparent',
    className,
  );
}

const appChipVariants = cva(
  'app-chip inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs leading-[1.4] font-medium whitespace-nowrap text-[var(--ws-text-secondary)]',
  {
    variants: {
      tone: {
        default: '',
        primary:
          'app-chip-primary border-[var(--ws-status-started-border)] bg-[var(--ws-status-started-bg)] text-[var(--ws-status-started-fg)]',
        success:
          'app-chip-success border-[var(--ws-status-completed-border)] bg-[var(--ws-status-completed-bg)] text-[var(--ws-status-completed-fg)]',
        warn: 'app-chip-warn border-warning-border bg-warning-surface text-warning',
        danger: 'app-chip-danger border-danger-border bg-danger-surface text-destructive',
        muted:
          'app-chip-muted border-[var(--ws-status-unstarted-border)] bg-[var(--ws-status-unstarted-bg)] text-[var(--ws-status-unstarted-fg)]',
      },
    },
    defaultVariants: { tone: 'default' },
  },
);

export function appChip(tone?: VariantProps<typeof appChipVariants>['tone'], className?: string): string {
  return cn(appChipVariants({ tone }), className);
}

const appStatusBannerVariants = cva(
  'app-status-banner flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[var(--ws-radius-md)] border border-border bg-[var(--ws-surface-subtle)] px-3.5 py-2.5 text-[13px] text-[var(--ws-text-secondary)]',
  {
    variants: {
      tone: {
        default: '',
        warn: 'app-status-banner-warn border-warning-border bg-warning-surface text-warning',
      },
    },
    defaultVariants: { tone: 'default' },
  },
);

export function appStatusBanner(
  tone?: VariantProps<typeof appStatusBannerVariants>['tone'],
  className?: string,
): string {
  return cn(appStatusBannerVariants({ tone }), className);
}

export const wsPage = 'ws-page';
export const wsMain = 'ws-main max-w-full px-5 pt-2.5 pb-4';
export const wsScrollX = 'ws-scroll-x max-w-full overflow-x-auto';
export const wsAlert =
  'ws-alert mt-0 mb-3 rounded-[var(--ws-radius-md)] border border-danger-border bg-danger-surface px-3 py-[9px] text-[13px] text-destructive';
export const wsProjectCode =
  'ws-project-code inline-flex items-center text-xs leading-normal font-normal tracking-[0.03em] whitespace-nowrap text-muted-foreground';
export const wsBadge =
  'ws-badge inline-flex items-center rounded-full px-[7px] py-px text-xs leading-normal font-medium whitespace-nowrap';
export const wsBadgeArchived = `${wsBadge} ws-badge-archived border border-warning-border bg-warning-surface text-warning`;
export const wsStatusPill =
  'ws-status-pill inline-flex items-center gap-[5px] rounded-full border border-transparent px-2 py-0.5 text-[12px] leading-[1.4] font-medium whitespace-nowrap';
export const wsStatusDot = 'ws-status-dot inline-block size-2 shrink-0 rounded-full';

export const appTopbar = 'app-topbar border-b border-border bg-card';
export const appTopbarInner = 'app-topbar-inner mx-auto flex min-h-[46px] w-full max-w-[1080px] items-center px-6 py-2';
export const appTopbarTitle =
  'app-topbar-title text-[13px] leading-[1.3] font-medium text-foreground [overflow-wrap:anywhere]';
export const appSubbar = 'app-subbar border-b border-border bg-card';
export const appSubbarInner =
  'app-subbar-inner mx-auto flex min-h-[52px] w-full max-w-[1120px] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-5 py-2';
export const appSubbarLeft = 'app-subbar-left flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-2';
export const appSubbarRight = 'app-subbar-right flex flex-wrap items-center gap-2';
export const appSubbarBack =
  'app-subbar-back inline-flex items-center gap-1 rounded-[var(--ws-radius-sm)] px-2 py-1 text-[13px] font-medium whitespace-nowrap text-[var(--ws-text-secondary)] no-underline hover:bg-muted hover:text-foreground';
export const appSubbarSep = 'app-subbar-sep text-[var(--ws-border-strong)] select-none';
export const appSubbarTitle = 'app-subbar-title m-0 text-[15px] font-semibold text-foreground [overflow-wrap:anywhere]';

export const appContainer = 'app-container mx-auto w-full max-w-[1080px] px-5 pt-6 pb-9';
export const appContainerWide = 'app-container-wide mx-auto w-full max-w-[1120px] px-5 pt-5 pb-9';

export const appAuthShell = 'ws-page app-auth-shell flex items-center justify-center bg-card px-5 py-8';
export const appAuthCard = 'app-auth-card w-full max-w-[360px]';
export const appAuthHeader = 'app-auth-header mb-6';
export const appAuthTitle =
  'app-auth-title m-0 text-2xl leading-[1.35] font-semibold tracking-[-0.01em] text-foreground';
export const appAuthSubtitle = 'app-auth-subtitle mt-1.5 mb-0 text-[13px] text-[var(--ws-text-secondary)]';
export const appAuthForm = 'app-auth-form flex flex-col gap-4';
export const appAuthNote =
  'app-auth-note mt-5 mb-0 border-t border-border pt-4 text-xs leading-[1.6] text-muted-foreground';
export const appAuthFooter = 'app-auth-footer mt-4 border-t border-border pt-4 [&_form]:m-0';

export const appCard = 'app-card min-w-0 overflow-hidden bg-card';
export const appCardFlush = 'app-card min-w-0 overflow-visible border-none rounded-none bg-transparent shadow-none';
export const appCardHeader =
  'app-card-header flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border py-3';
export const appCardHeaderFlush =
  'app-card-header flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border bg-transparent pt-0 pb-2';
export const appCardTitle = 'app-card-title m-0 text-[15px] leading-[1.35] font-semibold text-foreground';
export const appCardMeta = 'app-card-meta text-[12px] text-muted-foreground';
export const appCardBody = 'app-card-body py-4';
export const appCardBodyFlush = 'app-card-body pt-2 pb-0';
export const appCardFooter =
  'app-card-footer flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 border-t border-border py-3';

export const appField = 'app-field flex min-w-0 flex-col gap-1.5';
export const appLabel = 'app-label text-xs leading-[1.4] font-semibold text-[var(--ws-text-secondary)]';
export const appInputWrap = 'app-input-wrap relative flex w-full min-w-0 items-center';

const appControlBase =
  'w-full min-w-0 max-w-full rounded-[var(--ws-radius-sm)] border border-[var(--ws-border-strong)] bg-card font-[inherit] text-[14px] leading-[1.45] text-foreground transition-[border-color,background-color] duration-150 ease-in-out placeholder:text-muted-foreground hover:border-[var(--ws-slate-dot)] focus:border-primary focus:shadow-[var(--ws-focus-ring)] focus:outline-none disabled:cursor-not-allowed disabled:bg-[var(--ws-surface-subtle)] disabled:text-muted-foreground disabled:opacity-72';

export const appInput = `app-input ${appControlBase} h-9 px-[11px]`;
export const appInputWithAction = `${appInput} app-input-with-action pr-10`;
export const appSelect = `app-select ${appControlBase} h-9 pl-[11px] pr-8`;
export const appTextarea = `app-textarea ${appControlBase} min-h-[140px] resize-y px-[11px] py-2.5`;
export const appPasswordToggle =
  'app-password-toggle absolute top-1/2 right-[5px] inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[var(--ws-radius-sm)] border-0 bg-transparent p-0 text-muted-foreground hover:bg-muted hover:text-foreground';
export const appInlineForm =
  'app-inline-form flex min-w-0 flex-wrap items-end gap-2.5 [&>*]:min-w-0 [&>*]:max-w-full [&>.ws-btn]:h-9 [&>.mgmt-workflow-check]:min-h-9';

export const appTable =
  'app-table w-full border-collapse text-[13px] [&_:where(th,td)]:border-b [&_:where(th,td)]:border-border [&_:where(th,td)]:px-3.5 [&_:where(th,td)]:py-2.5 [&_:where(th,td)]:text-left [&_:where(th,td)]:align-middle [&_thead_th]:bg-[var(--ws-surface-subtle)] [&_thead_th]:text-[12px] [&_thead_th]:font-semibold [&_thead_th]:whitespace-nowrap [&_thead_th]:text-[var(--ws-text-secondary)] [&_tbody_tr:last-child_th]:border-b-0 [&_tbody_tr:last-child_td]:border-b-0 [&_tbody_tr:hover]:bg-[var(--ws-surface-subtle)]';

export const appSecretBox =
  'app-secret-box max-w-full rounded-[var(--ws-radius-md)] border border-[var(--ws-status-started-border)] bg-accent px-3.5 py-3 text-[13px] break-words text-foreground [overflow-wrap:anywhere]';
export const appSecretBoxHead = 'app-secret-box-head mb-1.5 flex flex-wrap items-center justify-between gap-2';
export const appSecretValue =
  'app-secret-value mt-1 mb-0 block rounded-[var(--ws-radius-sm)] border border-border bg-card px-2.5 py-2 font-mono text-[13px] leading-normal break-words text-foreground [overflow-wrap:anywhere]';

export const reportSegment =
  'report-segment inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-[var(--ws-radius-sm)] border border-border bg-muted p-[3px]';
export const reportSegmentBtn =
  'report-segment-btn inline-flex cursor-pointer items-center rounded-[4px] border-0 bg-transparent px-2.5 py-1 font-[inherit] text-[12px] font-medium whitespace-nowrap text-[var(--ws-text-secondary)] no-underline hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:font-semibold aria-[current=page]:text-primary aria-[current=page]:shadow-sm data-[active=true]:bg-card data-[active=true]:font-semibold data-[active=true]:text-primary data-[active=true]:shadow-sm';

export const kpiGridFrame = 'border-y border-border py-3';

export const chartExportBtn =
  'chart-export-btn inline-flex h-[30px] cursor-pointer items-center gap-[5px] rounded-[var(--ws-radius-sm)] border border-[var(--ws-border-strong)] bg-card px-2.5 font-[inherit] text-xs leading-none font-medium whitespace-nowrap text-[var(--ws-text-secondary)] transition-[background,border-color,color] duration-150 ease-in-out hover:border-muted-foreground hover:bg-muted hover:text-foreground';

export const wsHeader =
  'ws-header border-b border-border bg-card [&_.ws-popover-trigger]:h-[26px] [&_.ws-popover-trigger]:text-[13px] [&_.ws-popover-trigger:not(:hover,[aria-expanded=true])]:border-transparent';
export const wsHeaderInner = 'ws-header-inner max-w-full px-5 max-[1439px]:px-3';
export const wsHeaderTop = 'ws-header-top flex min-h-[42px] items-center gap-x-2.5 gap-y-1.5 pt-[5px]';
export const wsHeaderLeft =
  'ws-header-left flex min-w-0 items-center gap-x-2 gap-y-1.5 max-[1439px]:gap-1 [&_.ws-popover]:min-w-[72px] [&_.ws-popover]:max-w-[21vw]';
export const wsHeaderRight = 'ws-header-right ml-auto flex max-w-full shrink-0 items-center gap-1.5';
export const wsBreadcrumb = 'ws-breadcrumb inline-flex shrink-0 items-center gap-x-1.5 gap-y-1 max-[1439px]:gap-1';
export const wsBackLink =
  'ws-back-link rounded-[var(--ws-radius-sm)] px-1 py-0.5 text-[13px] whitespace-nowrap text-[var(--ws-text-secondary)] no-underline hover:bg-muted hover:text-foreground max-[1439px]:px-0.5';
export const wsHeaderSep = 'ws-header-sep text-[var(--ws-border-strong)] select-none';
export const wsProjectTitle =
  'ws-project-title m-0 inline-flex min-w-0 items-center gap-1.5 text-[14px] leading-[1.3] font-semibold text-foreground';
export const wsProjectName = 'ws-project-name truncate';
export const wsHeaderDates = 'ws-header-dates text-[12px] whitespace-nowrap text-muted-foreground tabular-nums';
export const wsSettingsLink =
  'ws-settings-link inline-flex h-8 items-center gap-[5px] rounded-[var(--ws-radius-sm)] border-b-2 border-b-transparent px-1.5 text-[13px] font-medium whitespace-nowrap text-[var(--ws-text-secondary)] no-underline hover:bg-muted hover:text-foreground';
export const wsTabs =
  'ws-tabs flex min-w-0 items-center gap-3.5 overflow-x-auto [scrollbar-width:none] max-[1439px]:gap-2.5';
export const wsTab =
  'ws-tab inline-flex h-8 items-center gap-[5px] border-b-2 border-b-transparent text-[13px] font-medium whitespace-nowrap text-[var(--ws-text-secondary)] no-underline transition-[background-color] duration-150 ease-in-out hover:text-primary aria-[current=page]:border-b-current aria-[current=page]:font-semibold aria-[current=page]:text-primary';

export const wsPopover = 'ws-popover relative inline-flex items-center';
export const wsPopoverTrigger =
  'ws-popover-trigger inline-flex h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-[var(--ws-radius-sm)] border border-border bg-card px-3 text-[13.5px] font-medium whitespace-nowrap text-foreground hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-subtle)] aria-expanded:border-primary aria-expanded:bg-accent aria-expanded:text-primary';
export const wsPopoverTriggerLabel = 'ws-popover-trigger-label truncate';
export const wsPopoverBadge =
  'ws-popover-badge inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-[5px] text-[11px] leading-none font-semibold text-primary-foreground';
export const wsPopoverCaret =
  'ws-popover-caret inline-flex items-center text-[11px] leading-none text-muted-foreground';

export const wsScopePopover = 'ws-scope-popover [--ws-popover-width:19rem]';
export const wsScopeForm = 'ws-scope-form flex flex-col gap-0.5';
export const wsScopeGroup = 'ws-scope-group mt-1 flex flex-col gap-0.5 border-t border-border pt-1';
export const wsScopeOption =
  'ws-scope-option flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--ws-radius-sm)] border-0 bg-transparent px-2.5 py-[7px] text-left text-[13px] text-foreground hover:bg-muted aria-[current=true]:bg-accent aria-[current=true]:font-semibold aria-[current=true]:text-primary';
export const wsScopeOptionName = 'ws-scope-option-name truncate';
export const wsScopeOptionMeta =
  'ws-scope-option-meta shrink-0 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums';
export const wsScopeHistoric = 'ws-scope-historic mt-1 border-t border-border pt-1';
export const wsScopeHistoricSummary =
  'ws-scope-historic-summary cursor-pointer rounded-[var(--ws-radius-sm)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ws-text-secondary)] select-none hover:bg-muted hover:text-foreground';
export const wsScopeHistoricList = 'ws-scope-historic-list mt-0.5 flex flex-col gap-0.5';

export const wsDialogBody = 'ws-dialog-body flex flex-col gap-3 px-[18px] py-4';
export const wsDialogClose = 'ws-dialog-close h-7 px-2';

export const wsQfBar = 'ws-qf-bar inline-flex max-w-full flex-wrap items-center gap-1.5';
export const wsQfPill =
  'ws-qf-pill inline-flex h-7 items-center rounded-[var(--ws-radius-sm)] border border-transparent bg-transparent px-[11px] text-xs leading-none font-medium whitespace-nowrap text-[var(--ws-text-secondary)] no-underline transition-[background-color,border-color,color] duration-120 ease-in-out hover:bg-border hover:text-foreground data-[active=true]:border-primary data-[active=true]:bg-accent data-[active=true]:font-semibold data-[active=true]:text-primary';
export const wsQfReset =
  'ws-qf-reset inline-flex h-7 items-center rounded-[var(--ws-radius-sm)] px-2 text-[12px] font-medium whitespace-nowrap text-muted-foreground no-underline hover:bg-muted hover:text-foreground';

export const wsStatusTypes =
  'ws-status-types m-0 flex min-w-0 flex-wrap gap-x-3 gap-y-1 border-0 p-0 text-[13px] [&_input]:accent-primary [&_label]:inline-flex [&_label]:items-center [&_label]:gap-1 [&_label]:whitespace-nowrap [&_legend]:mb-1 [&_legend]:text-[var(--ws-text-secondary)]';

export const wsRolloverDialog =
  'ws-rollover-dialog max-h-[calc(100vh-2rem)] w-[min(44rem,calc(100vw-1.5rem))] overflow-hidden open:flex open:flex-col';
export const wsRolloverForm = 'ws-rollover-form flex max-h-[calc(100vh-2rem)] min-h-0 flex-col';
export const wsRolloverBody = `${wsDialogBody} ws-rollover-body min-h-0 gap-3.5 overflow-y-auto`;
export const wsRolloverLoading = 'ws-rollover-loading m-0 py-5 text-center text-[13px] text-[var(--ws-text-secondary)]';
export const wsRolloverSummary = 'ws-rollover-summary grid grid-cols-3 gap-2.5';
export const wsRolloverStat =
  'ws-rollover-stat flex flex-col gap-0.5 rounded-[var(--ws-radius-md)] border border-border bg-[var(--ws-surface-subtle)] px-3 py-2.5';
export const wsRolloverStatLabel = 'ws-rollover-stat-label text-[12px] text-muted-foreground';
export const wsRolloverStatValue = 'ws-rollover-stat-value text-[18px] font-semibold text-foreground tabular-nums';
export const wsRolloverEmpty =
  'ws-rollover-empty rounded-[var(--ws-radius-md)] border border-[var(--ws-status-completed-border)] bg-[var(--ws-status-completed-bg)] px-4 py-3.5 text-[var(--ws-status-completed-fg)]';
export const wsRolloverEmptyTitle = 'ws-rollover-empty-title mt-0 mb-1 text-[14px] font-semibold';
export const wsRolloverEmptyDesc = 'ws-rollover-empty-desc m-0 text-[13px]';
export const wsRolloverSection = 'ws-rollover-section flex min-w-0 flex-col gap-2';
export const wsRolloverSectionHead = 'ws-rollover-section-head flex flex-wrap items-center justify-between gap-1.5';
export const wsRolloverSectionTitle = 'ws-rollover-section-title text-[13px] font-semibold text-foreground';
export const wsRolloverSectionMeta = 'ws-rollover-section-meta text-[12px] text-muted-foreground tabular-nums';
export const wsRolloverTableWrap =
  'ws-rollover-table-wrap max-h-60 max-w-full overflow-auto rounded-[var(--ws-radius-md)] border border-border';
export const wsRolloverTable =
  'ws-rollover-table w-full border-collapse text-[13px] [&_:where(th,td)]:border-b [&_:where(th,td)]:border-border [&_:where(th,td)]:px-2.5 [&_:where(th,td)]:py-2 [&_:where(th,td)]:text-left [&_:where(th,td)]:align-middle [&_:where(th,td)]:whitespace-nowrap [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-[1] [&_thead_th]:bg-[var(--ws-surface-subtle)] [&_thead_th]:text-[12px] [&_thead_th]:font-semibold [&_thead_th]:text-[var(--ws-text-secondary)] [&_tbody_tr:last-child_td]:border-b-0 [&_input[type=checkbox]]:accent-primary';
export const wsRolloverColCheck = 'ws-rollover-col-check w-[34px] text-center';
export const wsRolloverColTitle = 'ws-rollover-col-title min-w-48 whitespace-normal';
export const wsRolloverItemCode =
  'ws-rollover-item-code mr-1.5 inline-block text-[12px] text-muted-foreground tabular-nums';
export const wsRolloverItemTitle = 'ws-rollover-item-title font-medium text-foreground [overflow-wrap:anywhere]';
export const wsRolloverColDate = 'ws-rollover-col-date text-[var(--ws-text-secondary)] tabular-nums';
export const wsRolloverTargets =
  'ws-rollover-targets m-0 flex min-w-0 flex-col gap-2 rounded-[var(--ws-radius-md)] border border-border bg-[var(--ws-surface-subtle)] p-3 [&_legend]:px-1';
export const wsRolloverRadioRow =
  'ws-rollover-radio-row inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-foreground [&_input]:accent-primary';
export const wsRolloverSubpanel = 'ws-rollover-subpanel pl-[22px]';
export const wsRolloverNewGrid = 'ws-rollover-new-grid grid grid-cols-2 gap-2.5';
export const wsRolloverField =
  'ws-rollover-field flex min-w-0 flex-col gap-1 text-[12px] font-medium text-[var(--ws-text-secondary)]';
export const wsRolloverFieldWide = 'ws-rollover-field-wide col-span-full';
export const wsRolloverControl =
  'ws-rollover-control h-9 w-full rounded-[var(--ws-radius-sm)] border border-[var(--ws-border-strong)] bg-card px-2.5 text-[13px] text-foreground';
export const wsRolloverArchiveCheck =
  'ws-rollover-archive-check inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-foreground [&_input]:accent-primary';
